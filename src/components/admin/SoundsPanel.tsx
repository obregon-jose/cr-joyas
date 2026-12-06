"use client";

import { useEffect, useState } from "react";
import { BellRing, Check, Loader2, PackageCheck, Play, Volume2, VolumeX } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "@/lib/ui/toast";
import { SOUNDS, playSound } from "@/lib/alerts/sounds";
import {
  DEFAULT_SOUND_SETTINGS,
  SOUNDS_CHANGED_EVENT,
  SoundSettings,
  TEAM_MUTE_KEY,
  fetchSoundSettings,
  teamMuted,
} from "@/lib/alerts/sound-settings";

type Target = "team" | "customer";

const TARGETS: { id: Target; title: string; sub: string; icon: typeof BellRing }[] = [
  { id: "team", title: "Cuando llega un pedido nuevo", sub: "Lo oye el equipo (root, administradores y visitante) con el sitio abierto.", icon: BellRing },
  { id: "customer", title: "Cuando cambia el pedido de un cliente", sub: "Lo oye el cliente en su dispositivo al confirmarse el pago, enviarse o entregarse.", icon: PackageCheck },
];

export default function SoundsPanel({ readOnly = false }: { readOnly?: boolean }) {
  const [s, setS] = useState<SoundSettings>(DEFAULT_SOUND_SETTINGS);
  const [saved, setSaved] = useState<SoundSettings>(DEFAULT_SOUND_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    fetchSoundSettings().then((r) => {
      setS(r);
      setSaved(r);
      setLoading(false);
    });
    setMuted(teamMuted());
  }, []);

  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  const save = async () => {
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.from("alert_settings").upsert({ id: 1, ...s, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) {
      toast.error(
        /relation|does not exist|schema cache/i.test(error.message)
          ? "Falta ejecutar la migración 024 en Supabase."
          : `No se pudo guardar: ${error.message}`
      );
      return;
    }
    setSaved(s);
    window.dispatchEvent(new Event(SOUNDS_CHANGED_EVENT));
    toast.success("Sonidos guardados ✓");
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem(TEAM_MUTE_KEY, next ? "1" : "0");
    } catch {
      /* sin almacenamiento */
    }
  };

  if (loading) return <p className="text-white/40">Cargando…</p>;

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl">Sonidos de alerta</h2>
          <p className="mt-1 text-sm text-white/50">Elige qué se escucha en cada caso. Toca «Probar» para oírlo antes de guardar.</p>
        </div>
        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs uppercase tracking-widest transition ${
            muted ? "border-rose-300/40 text-rose-200" : "border-white/15 text-white/60 hover:border-gold-300 hover:text-gold-200"
          }`}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          {muted ? "Alertas silenciadas en este dispositivo" : "Silenciar mis alertas en este dispositivo"}
        </button>
      </div>

      {TARGETS.map((t) => {
        const soundKey = t.id === "team" ? "team_sound" : "customer_sound";
        const volKey = t.id === "team" ? "team_volume" : "customer_volume";
        const Icon = t.icon;
        return (
          <div key={t.id} className="rounded-2xl border border-white/5 bg-ink-900 p-4 sm:p-6">
            <div className="mb-4 flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-300">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-serif text-xl">{t.title}</h3>
                <p className="text-sm text-white/45">{t.sub}</p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={t.title}>
              {SOUNDS.map((snd) => {
                const on = s[soundKey] === snd.id;
                return (
                  <div
                    key={snd.id}
                    className={`flex items-center gap-2 rounded-xl border p-3 transition ${on ? "border-gold-300/60 bg-gold-400/10" : "border-white/10 hover:border-white/25"}`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={readOnly}
                      onClick={() => {
                        setS({ ...s, [soundKey]: snd.id });
                        playSound(snd.id, s[volKey]);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
                    >
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? "border-gold-300 bg-gold-300 text-ink-950" : "border-white/25"}`}>
                        {on && <Check className="h-3 w-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm text-white">{snd.label}</span>
                        <span className="block truncate text-xs text-white/40">{snd.hint}</span>
                      </span>
                    </button>
                    {snd.id !== "ninguno" && (
                      <button
                        type="button"
                        onClick={() => playSound(snd.id, s[volKey])}
                        aria-label={`Probar ${snd.label}`}
                        className="shrink-0 rounded-full border border-white/15 p-2 text-white/60 transition hover:border-gold-300 hover:text-gold-200"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <label className="mt-5 flex items-center gap-4 text-sm text-white/60">
              <span className="w-16 shrink-0">Volumen</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={readOnly}
                value={s[volKey]}
                onChange={(e) => setS({ ...s, [volKey]: Number(e.target.value) })}
                onPointerUp={() => playSound(s[soundKey], s[volKey])}
                className="h-1 min-w-0 flex-1 cursor-pointer accent-[#d4af37]"
              />
              <span className="w-10 shrink-0 text-right tabular-nums text-white/45">{s[volKey]}%</span>
            </label>
          </div>
        );
      })}

      {!readOnly && (
        <div className="sticky bottom-4 flex justify-end">
          <button onClick={save} disabled={!dirty || saving} className="btn-gold shadow-[0_10px_40px_rgba(0,0,0,0.5)] disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {dirty ? "Guardar sonidos" : "Guardado"}
          </button>
        </div>
      )}
    </section>
  );
}