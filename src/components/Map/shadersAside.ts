import type { Map as MapLibre } from 'maplibre-gl';

type Cache = MapLibre['painter']['programCache'];
type Program = ReturnType<Cache['getProgram']>;

/** The longest the picture waits for the GPU's word before the programs are finished anyway, waiting for them as the renderer does. */
const WAIT_MAX_MS = 5000;
/** About two frames. */
const LOOK_EVERY_MS = 30;

/**
 * The map's shader programs linked beside the page and not under it. The renderer asks each one
 * whether it linked in the line after asking for it, and the page stands still until the GPU
 * answers: nine programs, 592 ms on a laptop's GPU in a browser just opened, and a tap in it
 * waited. Here all of them are asked for in the first frame and nobody waits: the
 * renderer is told there is no program yet, which it takes as one to skip (`failedToCreate`), and
 * once the GPU says all are linked each is finished on the very program it linked. The picture
 * comes whole and not layer by layer. Asked on a timer: a frame drawn for each question filled the
 * GPU's queue behind the linking, and the page stood still for that instead. A browser that cannot
 * say when a program is linked keeps the renderer's own way, and so does a painter made anew after a
 * context lost. Answers whether any is still being linked, when the map is not drawn yet.
 */
export function linkShadersAside(map: MapLibre): () => boolean {
  const { programCache: cache, context } = map.painter;
  const gl = context.gl as WebGL2RenderingContext;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (!parallel) return () => false;
  const waiting = new Map<Program, Parameters<Cache['getProgram']>[0]>();
  let since = 0;
  let asking = false;

  const ask = gl.getProgramParameter.bind(gl);
  gl.getProgramParameter = (program, name) => (asking && (name === gl.LINK_STATUS || name === gl.ATTACHED_SHADERS) ? 0 : ask(program, name));

  const get = cache.getProgram.bind(cache);
  cache.getProgram = (variant) => {
    asking = true;
    try {
      const program = get(variant);
      if (program.failedToCreate && !waiting.has(program) && !gl.isContextLost()) {
        if (!waiting.size) {
          since = performance.now();
          window.setTimeout(look, LOOK_EVERY_MS);
        }
        waiting.set(program, variant);
      }
      return program;
    } finally {
      asking = false;
    }
  };

  /** The renderer's own constructor run again over a program already linked: its attributes and uniforms are read, and nothing is compiled. */
  const finish = (program: Program, variant: Parameters<Cache['getProgram']>[0]) => {
    const linked = program.program;
    const spent = gl.getAttachedShaders(linked) ?? [];
    const own = { createProgram: () => linked, compileShader: () => {}, attachShader: () => {}, linkProgram: () => {} };
    Object.assign(gl, own);
    try {
      const Fresh = cache.constructor as new (c: typeof context) => Cache;
      Object.assign(program, new Fresh(context).getProgram(variant), { failedToCreate: false });
    } finally {
      for (const name of Object.keys(own)) delete (gl as unknown as Record<string, unknown>)[name];
    }
    for (const shader of spent) gl.deleteShader(shader);
  };

  const look = () => {
    if (!gl.isContextLost()) {
      const late = performance.now() - since > WAIT_MAX_MS;
      if (!late && ![...waiting.keys()].every((p) => ask(p.program, parallel.COMPLETION_STATUS_KHR))) return void window.setTimeout(look, LOOK_EVERY_MS);
      for (const [program, variant] of waiting) finish(program, variant);
      map.triggerRepaint();
    }
    waiting.clear();
  };
  return () => waiting.size > 0;
}
