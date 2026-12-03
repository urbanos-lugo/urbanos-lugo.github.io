/**
 * In-app feedback delivery (`POST /api/feedback`). Web standards only — runs unchanged
 * on Cloudflare Workers (`worker/index.ts`) and Express (`server.ts`).
 *
 * Delivers user reports and suggestions to a private GitHub inbox repository via a
 * fine-grained PAT scoped strictly to `Issues: Read and write` on that repository. Never
 * returns the private repository or issue URL to the caller.
 */
import { REPO_URL } from '../project';
import { poleCode } from '../data/transitData';
import type { BusStop } from '../types';
import { findStop } from '../utils/places';

export const MIN_FEEDBACK_LENGTH = 5;
export const MAX_FEEDBACK_LENGTH = 1000;
export const MAX_FEEDBACK_BODY_BYTES = 4096;

export const MAX_FEEDBACK_PER_IP = 3;
export const IP_WINDOW_MS = 10 * 60_000;
export const MAX_FEEDBACK_PER_HOUR = 30;
export const GLOBAL_WINDOW_MS = 60 * 60_000;

export type FeedbackKind = 'problem' | 'suggestion';
export type FeedbackLang = 'gl' | 'es' | 'en';

export interface FeedbackConfig {
  token?: string;
  repo?: string;
}

const USER_AGENT = `UrbanosLugoBot/1.0 (+${REPO_URL}; unofficial timetable reader)`;
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

interface Bucket {
  count: number;
  resetAt: number;
}

const ipBuckets = new Map<string, Bucket>();
let globalBucket: Bucket = { count: 0, resetAt: 0 };

/** Clears in-memory feedback rate limits; intended for the test suite. */
export function resetFeedbackRateLimit(): void {
  ipBuckets.clear();
  globalBucket = { count: 0, resetAt: 0 };
}

function allowFeedback(ip: string, now: number): boolean {
  for (const [key, bucket] of ipBuckets) {
    if (bucket.resetAt <= now) ipBuckets.delete(key);
  }
  if (globalBucket.resetAt <= now) {
    globalBucket = { count: 0, resetAt: now + GLOBAL_WINDOW_MS };
  }
  if (globalBucket.count >= MAX_FEEDBACK_PER_HOUR) return false;

  const existing = ipBuckets.get(ip);
  const ipBucket = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + IP_WINDOW_MS };
  if (ipBucket.count >= MAX_FEEDBACK_PER_IP) return false;

  ipBucket.count += 1;
  ipBuckets.set(ip, ipBucket);
  globalBucket.count += 1;
  return true;
}

/** Normalizes line endings, strips control characters other than newline/tab, and trims. */
export function sanitizeFeedbackMessage(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
}

/** Picks a backtick fence strictly longer than any backtick run in `text` so user input stays fenced. */
function safeTextFence(text: string): string {
  let longest = 2;
  for (const run of text.matchAll(/`+/g)) {
    if (run[0].length > longest) longest = run[0].length;
  }
  return '`'.repeat(longest + 1);
}

/** Builds a clean GitHub Issue title and fenced Markdown body for a feedback submission. */
export function formatFeedbackIssue(
  kind: FeedbackKind,
  message: string,
  stop?: BusStop,
  lang?: FeedbackLang,
): { title: string; body: string } {
  const tag = kind === 'suggestion' ? '[Suxestión]' : '[Problema]';
  const collapsed = message.replace(/\s+/g, ' ').trim();
  const snippet = collapsed.length > 72 ? `${collapsed.slice(0, 71).trimEnd()}…` : collapsed;
  const title = stop ? `${tag} ${stop.name} — ${snippet}` : `${tag} ${snippet}`;

  const lines = [
    `- **Tipo:** ${kind === 'suggestion' ? 'Suxestión' : 'Problema'}`,
    `- **Idioma:** ${lang ?? 'non indicado'}`,
  ];
  if (stop) {
    lines.push(
      `- **Parada:** ${stop.name}`,
      `- **id:** \`${stop.id}\``,
      `- **Código:** \`${poleCode(stop) ?? '—'}\``,
      `- **Coordenadas:** ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`,
    );
  }
  const fence = safeTextFence(message);
  const body = `${lines.join('\n')}\n\n${fence}text\n${message}\n${fence}`;
  return { title, body };
}

/** Validates, rate-limits, and forwards feedback to the private GitHub inbox repository. */
export async function submitFeedback(
  raw: unknown,
  config: FeedbackConfig,
  ip = 'unknown',
  now = Date.now(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { status: 400, body: { error: 'Invalid payload' } };
  }
  const payload = raw as Record<string, unknown>;

  // Honeypot field: hidden from human riders; automated bots often fill it.
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return { status: 200, body: { ok: true } };
  }

  const kind = payload.kind;
  if (kind !== 'problem' && kind !== 'suggestion') {
    return { status: 400, body: { error: 'Invalid feedback kind' } };
  }

  if (typeof payload.message !== 'string') {
    return { status: 400, body: { error: 'Message is required' } };
  }
  const message = sanitizeFeedbackMessage(payload.message);
  if (message.length < MIN_FEEDBACK_LENGTH || message.length > MAX_FEEDBACK_LENGTH) {
    return { status: 400, body: { error: `Message must be ${MIN_FEEDBACK_LENGTH}-${MAX_FEEDBACK_LENGTH} characters` } };
  }

  let lang: FeedbackLang | undefined;
  if (payload.lang !== undefined) {
    if (payload.lang !== 'gl' && payload.lang !== 'es' && payload.lang !== 'en') {
      return { status: 400, body: { error: 'Invalid language' } };
    }
    lang = payload.lang;
  }

  const token = config.token?.trim() ?? '';
  const repo = config.repo?.trim() ?? '';
  if (!token || !REPO_PATTERN.test(repo)) {
    return { status: 503, body: { error: 'Feedback is not configured' } };
  }

  if (!allowFeedback(ip || 'unknown', now)) {
    return { status: 429, body: { error: 'Too many requests' } };
  }

  const stop = typeof payload.stopId === 'string' && payload.stopId.trim() ? findStop(payload.stopId.trim()) : undefined;
  const issue = formatFeedbackIssue(kind, message, stop, lang);

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: issue.title,
        body: issue.body,
        labels: [kind === 'suggestion' ? 'suxerencia' : 'problema'],
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { status: 502, body: { error: 'Could not deliver feedback' } };
    }
    return { status: 201, body: { ok: true } };
  } catch {
    return { status: 502, body: { error: 'Could not deliver feedback' } };
  }
}
