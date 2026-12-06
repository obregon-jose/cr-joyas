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

/** Reproduce un sonido a un volumen de 0 a 100. Si el navegador aún no permite audio, no hace nada. */
export function playSound(id: string, volume: number) {
  const def = SOUNDS.find((s) => s.id === id);
  if (!def || def.notes.length === 0 || volume <= 0) return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const t0 = ctx.currentTime;
    const peak = 0.3 * Math.min(100, volume) / 100;
    let end = 0;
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
      end = Math.max(end, n.at + n.d);
    });
    window.setTimeout(() => ctx.close(), (end + 0.5) * 1000);
  } catch {
    /* sin audio disponible */
  }
}