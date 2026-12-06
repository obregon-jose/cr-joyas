/** Catálogo de sonidos de alerta. Se sintetizan con Web Audio: no hay archivos que cargar. */

type Note = { f: number; at: number; d: number; to?: number; type?: OscillatorType; g?: number };

export type SoundDef = { id: string; label: string; hint: string; notes: Note[] };

const seq = (freqs: number[], step: number, d: number, type: OscillatorType, g = 1): Note[] =>
  freqs.map((f, k) => ({ f, at: k * step, d, type, g }));

export const SOUNDS: SoundDef[] = [
  { id: "alarma", label: "Alarma", hint: "Tonos alternados fuertes. Imposible no oírla.", notes: seq([880, 1319, 880, 1319, 880, 1319], 0.17, 0.15, "square", 0.75) },
  { id: "sirena", label: "Sirena", hint: "Dos barridos de tono, como una sirena corta.", notes: [
    { f: 600, to: 1100, at: 0, d: 0.4, type: "sawtooth", g: 0.55 },
    { f: 600, to: 1100, at: 0.45, d: 0.4, type: "sawtooth", g: 0.55 },
  ] },
  { id: "caja", label: "Caja registradora", hint: "El clásico «ka-ching» de venta.", notes: [
    { f: 1319, at: 0, d: 0.09, type: "triangle", g: 1 },
    { f: 2093, at: 0.08, d: 0.7, type: "triangle", g: 1 },
    { f: 1568, at: 0.08, d: 0.5, type: "sine", g: 0.6 },
  ] },
  { id: "timbre", label: "Timbre", hint: "Tres toques de timbre de puerta.", notes: seq([988, 988, 988], 0.22, 0.2, "sine", 1) },
  { id: "campana", label: "Campana", hint: "Dos campanadas con eco.", notes: [
    { f: 1047, at: 0, d: 1.1, type: "triangle", g: 0.9 },
    { f: 2093, at: 0, d: 0.5, type: "sine", g: 0.35 },
    { f: 784, at: 0.4, d: 1.3, type: "triangle", g: 0.9 },
    { f: 1568, at: 0.4, d: 0.6, type: "sine", g: 0.35 },
  ] },
  { id: "campanita", label: "Campanita", hint: "Dos notas suaves ascendentes.", notes: [
    { f: 659, at: 0, d: 0.35, type: "sine" },
    { f: 988, at: 0.16, d: 0.6, type: "sine" },
  ] },
  { id: "arpa", label: "Arpa", hint: "Cuatro notas subiendo, muy agradable.", notes: seq([523, 659, 784, 1047], 0.12, 0.5, "sine", 0.9) },
  { id: "gota", label: "Gota", hint: "Una gota de agua, discreta.", notes: [{ f: 1300, to: 520, at: 0, d: 0.28, type: "sine", g: 1 }] },
  { id: "brillo", label: "Brillo", hint: "Destellos agudos, como joyas.", notes: seq([1568, 1976, 2349], 0.09, 0.35, "triangle", 0.6) },
  { id: "ninguno", label: "Sin sonido", hint: "Solo aparece la tarjeta.", notes: [] },
];

export const DEFAULT_TEAM = "alarma";
export const DEFAULT_CUSTOMER = "campanita";

export function soundById(id: string | null | undefined): SoundDef {
  return SOUNDS.find((s) => s.id === id) ?? SOUNDS[0];
}

// Los navegadores bloquean el audio hasta que la persona toca la página. Se usa UN solo contexto,
// que se "desbloquea" con el primer toque, clic o tecla; así los avisos posteriores sí suenan.
let shared: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (shared) return shared;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    shared = new AC();
  } catch {
    shared = null;
  }
  return shared;
}

/** Llamar una vez al cargar el sitio: prepara el audio para el primer gesto de la persona. */
export function armAudioUnlock() {
  if (typeof window === "undefined") return () => {};
  const events = ["pointerdown", "touchend", "keydown", "click"] as const;
  const unlock = () => {
    const ctx = getCtx();
    if (!ctx) return;
    const done = () => {
      if (ctx.state === "running") events.forEach((e) => window.removeEventListener(e, unlock, true));
    };
    try {
      // Un instante de silencio: en iPhone/Safari es lo que termina de habilitar el audio.
      const b = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      /* ignorado */
    }
    ctx.resume().then(done, () => {});
  };
  events.forEach((e) => window.addEventListener(e, unlock, true));
  return () => events.forEach((e) => window.removeEventListener(e, unlock, true));
}

/** Reproduce un sonido a un volumen de 0 a 100. Si el navegador aún no permite audio, no hace nada. */
export function playSound(id: string, volume: number) {
  const def = SOUNDS.find((s) => s.id === id);
  if (!def || def.notes.length === 0 || volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime;
    const peak = (0.45 * Math.min(100, volume)) / 100;
    def.notes.forEach((n) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = n.type ?? "sine";
      o.frequency.setValueAtTime(n.f, t0 + n.at);
      if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.d);
      const top = Math.max(0.0002, peak * (n.g ?? 1));
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(top, t0 + n.at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.d);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + n.at);
      o.stop(t0 + n.at + n.d + 0.05);
    });
  };

  if (ctx.state === "running") {
    run();
    return;
  }
  // Contexto dormido: se intenta despertarlo; si el navegador no lo permite en 0,3 s, se omite
  // (así un sonido viejo no suena de golpe cuando la persona toque la pantalla).
  let late = false;
  const t = window.setTimeout(() => (late = true), 300);
  ctx
    .resume()
    .then(() => {
      window.clearTimeout(t);
      if (!late) run();
    })
    .catch(() => window.clearTimeout(t));
}