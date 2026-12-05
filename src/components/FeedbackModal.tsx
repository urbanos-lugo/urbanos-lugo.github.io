import { useEffect, useState, type FormEvent } from 'react';
import { MessageSquare } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { useLang, useT } from '../i18n';
import { CONTACT_EMAIL } from '../project';
import { poleCode } from '../data/transitData';
import { apiUrl } from '../services/apiUrl';
import { MAX_FEEDBACK_LENGTH, MIN_FEEDBACK_LENGTH, type FeedbackKind } from '../services/feedback';
import type { BusStop } from '../types';
import { CloseButton, Notice, Segmented } from './ui/controls';
import { DialogTitle } from './ui/DialogTitle';
import { PoleCode } from './ui/PoleCode';

interface FeedbackModalProps {
  isOpen: boolean;
  stop?: BusStop;
  onClose: () => void;
  onSubmitted: () => void;
}

export function FeedbackModal({ isOpen, stop, onClose, onSubmitted }: FeedbackModalProps) {
  const t = useT();
  const lang = useLang();
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showMailto, setShowMailto] = useState(false);
  const dialogRef = useDialog(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    setKind('problem');
    setMessage('');
    setWebsite('');
    setSending(false);
    setSent(false);
    setErrorMsg('');
    setShowMailto(false);
  }, [isOpen, stop?.id]);

  if (!isOpen) return null;

  const trimmed = message.trim();
  const mailtoSubject = stop
    ? `[${kind === 'suggestion' ? t.feedback.suggestion : t.feedback.problem}] ${stop.name}`
    : `[${kind === 'suggestion' ? t.feedback.suggestion : t.feedback.problem}] Urbanos de Lugo`;
  const mailtoLines = [trimmed];
  if (stop) {
    mailtoLines.push('', `- ${stop.name}`, `- id: ${stop.id}`, `- ${t.map.stopCode}: ${poleCode(stop) ?? '—'}`, `- ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`);
  }
  const mailtoHref = `mailto:${CONTACT_EMAIL}?${new URLSearchParams({ subject: mailtoSubject, body: mailtoLines.join('\n') }).toString()}`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (trimmed.length < MIN_FEEDBACK_LENGTH) {
      setErrorMsg(t.feedback.tooShort(MIN_FEEDBACK_LENGTH));
      setShowMailto(false);
      return;
    }
    setSending(true);
    setErrorMsg('');
    setShowMailto(false);
    try {
      const res = await fetch(apiUrl('feedback'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, message: trimmed, stopId: stop?.id, lang, website }),
        signal: AbortSignal.timeout?.(12_000),
      });
      if (res.ok) {
        setSent(true);
        onSubmitted();
        return;
      }
      if (res.status === 429) {
        setErrorMsg(t.feedback.errorRateLimit);
      } else {
        setErrorMsg(t.feedback.errorGeneric);
        setShowMailto(true);
      }
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setErrorMsg(offline ? t.feedback.errorOffline : t.feedback.errorGeneric);
      setShowMailto(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t.feedback.title} className="anim-fade-full fixed inset-0 z-dialog overflow-y-auto bg-scrim flex items-center justify-center py-4 px-cap-4">
      <div className="anim-scale-in bg-bg rounded-card max-w-dialog w-full py-6 px-cap-6 shadow-overlay border border-edge relative">
        <CloseButton label={t.feedback.close} onClick={onClose} className="absolute top-3.5 right-3.5" />

        <DialogTitle icon={MessageSquare} tone="accent" title={t.feedback.title} subtitle={t.feedback.subtitle} className="mb-4 pr-11" />

        {sent ? (
          <>
            <Notice role="status" className="mb-4">
              <p className="font-semibold text-ink">{t.feedback.sentTitle}</p>
              <p className="mt-1">{t.feedback.sentBody}</p>
            </Notice>
            <button type="button" onClick={onClose} className="btn btn-primary w-full">
              {t.feedback.done}
            </button>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <Segmented
              label={t.feedback.kindLabel}
              options={[
                { id: 'problem', label: t.feedback.problem },
                { id: 'suggestion', label: t.feedback.suggestion },
              ]}
              value={kind}
              onChange={setKind}
              className="mb-3"
            />

            <Notice className="mb-3">{t.feedback.serviceNote}</Notice>

            {stop && (
              <div className="inset-panel mb-3 flex flex-wrap items-center gap-2 text-label text-ink-2">
                <span>{t.feedback.stopContext(stop.name)}</span>
                <PoleCode code={poleCode(stop)} />
              </div>
            )}

            {/* The field inside its words, as TimeField does: a label of its own was a 16 px target touching the field (2.5.8). */}
            <label className="block">
              <span className="caps-label block">{t.feedback.messageLabel}</span>
              <textarea
                id="feedback-message"
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                maxLength={MAX_FEEDBACK_LENGTH}
                placeholder={t.feedback.messagePlaceholder}
                aria-invalid={errorMsg ? true : undefined}
                aria-describedby={errorMsg ? 'feedback-error' : undefined}
                className="field field-area mt-1.5"
              />
            </label>
            <div className="mt-1 flex justify-end text-label text-ink-3 tnum">
              {t.feedback.charCount(trimmed.length, MAX_FEEDBACK_LENGTH)}
            </div>

            {/* Honeypot for automated bots; skipped by keyboard and assistive tech. */}
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="sr-only"
            />

            {errorMsg && (
              <div className="mt-2">
                <p id="feedback-error" role="alert" className="field-error">
                  {errorMsg}
                </p>
                {showMailto && (
                  <a href={mailtoHref} className="link mt-1">
                    {t.feedback.mailtoFallback}
                  </a>
                )}
              </div>
            )}

            <button type="submit" disabled={sending} className="btn btn-primary mt-3 w-full">
              {sending ? t.feedback.sending : t.feedback.send}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
