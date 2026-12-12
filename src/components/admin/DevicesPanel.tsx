"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Check, Loader2, Monitor, Send, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "@/lib/ui/toast";
import { getDeviceId } from "@/lib/device";
import { currentSubscription, enablePush, pushSupport, registerDevice } from "@/lib/push/push-client";

type Device = {
  id: string;
  user_id: string;
  user_name: string | null;
  role: string | null;
  label: string;
  device_id: string;
  has_endpoint: boolean;
  enabled: boolean;
  created_at: string;
  last_seen: string;
};

const ROLE: Record<string, string> = { root: "Root", admin: "Administrador", viewer: "Visitante" };

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 2) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
};

/** Notificaciones push: activar este dispositivo y, para el root, decidir qué dispositivos reciben alertas. */
export default function DevicesPanel({ isRoot, token }: { isRoot: boolean; token: string | null }) {
  const [support, setSupport] = useState<ReturnType<typeof pushSupport>>("ok");
  const [perm, setPerm] = useState<NotificationPermission | "n/a">("n/a");
  const [mine, setMine] = useState<{ enabled: boolean; has_endpoint: boolean } | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const myDeviceId = typeof window === "undefined" ? "" : getDeviceId();

  const load = useCallback(async () => {
    if (!supabase) return;
    setSupport(pushSupport());
    setPerm(typeof Notification === "undefined" ? "n/a" : Notification.permission);
    const { data } = await supabase.rpc("my_push_device", { p_device: getDeviceId() });
    const row = Array.isArray(data) ? data[0] : null;
    // Si el navegador ya no tiene suscripción, el dispositivo no recibe nada aunque figure como registrado.
    const sub = await currentSubscription();
    setMine(row ? { enabled: Boolean(row.enabled), has_endpoint: Boolean(row.has_endpoint) && Boolean(sub) } : null);
    if (isRoot) {
      const r = await supabase.rpc("list_push_devices");
      if (!r.error && Array.isArray(r.data)) setDevices(r.data as Device[]);
    }
  }, [isRoot]);

  useEffect(() => {
    load();
  }, [load]);

  const activate = async () => {
    setActivating(true);
    const r = await enablePush();
    setActivating(false);
    if (!r.ok) {
      toast.error(
        r.reason === "denied"
          ? "El navegador bloqueó las notificaciones. Actívalas en la configuración del sitio y vuelve a intentar."
          : r.reason === "no-key"
            ? "Falta configurar las llaves de notificaciones en el servidor."
            : r.reason === "unsupported"
              ? "Este navegador no permite notificaciones."
              : "No se pudo activar. Inténtalo de nuevo."
      );
    } else {
      toast.success(r.enabled ? "Notificaciones activadas en este dispositivo ✓" : "Activadas, pero el root tiene silenciado este dispositivo.");
    }
    load();
  };

  const toggle = async (d: Device) => {
    if (!supabase) return;
    setBusy(d.id);
    const { error } = await supabase.rpc("set_push_device_enabled", { p_id: d.id, p_enabled: !d.enabled });
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(!d.enabled ? "Este dispositivo volverá a recibir alertas ✓" : "Dispositivo silenciado");
    load();
  };

  const remove = async (d: Device) => {
    if (!supabase || !window.confirm(`¿Quitar el dispositivo «${d.label || "sin nombre"}»? Dejará de recibir alertas hasta que vuelva a iniciar sesión.`)) return;
    setBusy(d.id);
    const { error } = await supabase.rpc("remove_push_device", { p_id: d.id });
    setBusy(null);
    if (error) return toast.error(error.message);
    load();
  };

  const test = async (d: Device) => {
    setBusy(d.id);
    try {
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({ id: d.id }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) toast.success("Prueba enviada. Debe llegar en unos segundos.");
      else toast.error(j.error ?? "No se pudo enviar la prueba");
    } catch {
      toast.error("Sin conexión con el servidor");
    }
    setBusy(null);
    load();
  };

  // Estado de este dispositivo
  const active = mine?.has_endpoint && perm === "granted";
  const authorized = Boolean(mine?.enabled);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl">Notificaciones en segundo plano</h2>
        <p className="mt-1 text-sm text-white/50">
          Avisan de los pedidos nuevos aunque el sitio esté cerrado o la sesión no esté iniciada. Cada dispositivo debe activarlas una vez. El root puede silenciar los dispositivos que no deban sonar.
        </p>
      </div>

      {/* Este dispositivo */}
      <div className="rounded-2xl border border-white/5 bg-ink-900 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-300">
              <BellRing className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-serif text-xl">Este dispositivo</h3>
              {support === "unsupported" && typeof window !== "undefined" && !window.isSecureContext ? (
                <p className="text-sm text-rose-gold">
                  Estás entrando por una dirección sin https ({window.location.host}). Los navegadores solo permiten notificaciones en sitios con https o en localhost. Abre el sitio publicado (https) desde este dispositivo.
                </p>
              ) : support === "unsupported" ? (
                <p className="text-sm text-white/50">
                  Este navegador no admite notificaciones. En iPhone/iPad funcionan al añadir el sitio a la pantalla de inicio (iOS 16.4 o superior).
                </p>
              ) : support === "no-key" ? (
                <p className="text-sm text-rose-gold">Falta la llave pública de notificaciones (NEXT_PUBLIC_VAPID_PUBLIC_KEY).</p>
              ) : perm === "denied" ? (
                <p className="text-sm text-rose-gold">Las notificaciones están bloqueadas en este navegador. Actívalas en la configuración del sitio.</p>
              ) : active ? (
                <p className="flex flex-wrap items-center gap-2 text-sm text-white/60">
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Check className="h-4 w-4" /> Notificaciones activadas
                  </span>
                  ·
                  <span className={authorized ? "text-emerald-300" : "text-amber-200"}>
                    {authorized ? "Recibirá los pedidos nuevos" : "Silenciado por el root: no recibirá pedidos nuevos"}
                  </span>
                </p>
              ) : (
                <p className="text-sm text-white/50">Aún no recibe notificaciones. Actívalas para enterarte de los pedidos con el sitio cerrado.</p>
              )}
            </div>
          </div>
          {support === "ok" && perm !== "denied" && !active && (
            <button onClick={activate} disabled={activating} className="btn-gold !px-5 !py-2.5 !text-xs disabled:opacity-60">
              {activating ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Activar en este dispositivo
            </button>
          )}
        </div>
        {active && !authorized && !isRoot && (
          <p className="mt-3 rounded-xl border border-amber-300/20 bg-amber-400/5 p-3 text-xs text-amber-100/80">
            El root silenció este dispositivo. Pídele que lo vuelva a activar si quieres recibir los pedidos nuevos.
          </p>
        )}
        {!mine && support === "ok" && <p className="mt-3 text-xs text-white/40">Este dispositivo se registra solo al iniciar sesión.</p>}
      </div>

      {/* Todos los dispositivos (root) */}
      {isRoot && (
        <div className="rounded-2xl border border-white/5 bg-ink-900 p-4 sm:p-6">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-300">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-serif text-xl">Dispositivos del equipo</h3>
              <p className="text-sm text-white/45">Todos reciben los pedidos nuevos. Apaga el interruptor de los que no quieras que suenen.</p>
            </div>
          </div>

          {devices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/40">
              Aún no hay dispositivos. Aparecen aquí cuando una cuenta inicia sesión.
            </p>
          ) : (
            <ul className="space-y-2">
              {devices.map((d) => {
                const isMine = d.device_id === myDeviceId;
                const Icon = /Android|iPhone/.test(d.label) ? Smartphone : Monitor;
                return (
                  <li key={d.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${d.enabled ? "border-gold-300/30 bg-gold-400/[0.04]" : "border-white/10"}`}>
                    <Icon className="h-5 w-5 shrink-0 text-white/40" />
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate text-sm text-white">
                        {d.user_name || "Sin nombre"}
                        <span className="ml-2 text-[11px] uppercase tracking-widest text-white/40">{ROLE[d.role ?? ""] ?? "—"}</span>
                        {isMine && <span className="ml-2 rounded-full bg-gold-300/15 px-2 py-0.5 text-[10px] uppercase tracking-widest text-gold-200">Este</span>}
                      </p>
                      <p className="truncate text-xs text-white/40">
                        {d.label || "Dispositivo"} · {d.has_endpoint ? "con notificaciones" : "sin notificaciones activadas"} · visto {ago(d.last_seen)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.has_endpoint && (
                        <button
                          onClick={() => test(d)}
                          disabled={busy === d.id}
                          title="Enviar una notificación de prueba"
                          aria-label="Enviar prueba"
                          className="rounded-full border border-white/15 p-2 text-white/60 transition hover:border-gold-300 hover:text-gold-200 disabled:opacity-40"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => toggle(d)}
                        disabled={busy === d.id}
                        role="switch"
                        aria-checked={d.enabled}
                        aria-label={d.enabled ? "Silenciar este dispositivo" : "Volver a activar este dispositivo"}
                        className={`relative h-6 w-11 rounded-full transition disabled:opacity-50 ${d.enabled ? "bg-gold-300" : "bg-white/15"}`}
                      >
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink-950 transition-all ${d.enabled ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                      <button
                        onClick={() => remove(d)}
                        disabled={busy === d.id}
                        aria-label="Quitar dispositivo"
                        className="rounded-full border border-white/10 p-2 text-white/40 transition hover:border-rose-300/40 hover:text-rose-gold disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}