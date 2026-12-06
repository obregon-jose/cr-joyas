"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BellRing, PackageCheck, Star, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getDeviceId } from "@/lib/device";
import { formatCOP } from "@/lib/format";
import { playSound } from "@/lib/alerts/sounds";
import { DEFAULT_SOUND_SETTINGS, SOUNDS_CHANGED_EVENT, SoundSettings, fetchSoundSettings, teamMuted } from "@/lib/alerts/sound-settings";

/** Evento que escucha el panel admin para recargar sus pedidos al llegar uno nuevo. */
export const ORDERS_LIVE_EVENT = "crj-orders-live";

const K_SEEN = "crj-orders-seen"; // admin: fecha del último pedido ya avisado
const K_DONE = "crj-order-alerts-done"; // cliente: avisos ya atendidos ("número:estado")
const CONFIRMED = ["pagado", "enviado", "entregado"];
const POLL_MS = 30000;

type Alert = {
  id: string;
  kind: "admin" | "customer";
  title: string;
  text: string;
  href?: string;
  cta?: string; // sin botón si no hay acción
  done?: string; // clave para no repetir el aviso al cliente
  ms?: number; // si existe, el aviso se cierra solo pasado ese tiempo
};

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento: el aviso simplemente puede repetirse */
  }
};

export default function LiveAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const known = useRef(new Set<string>());
  const baseTitle = useRef("");

  // Se lee durante el primer render: Testimonials limpia ?resena= de la dirección en sus efectos.
  const arrivedRef = useRef<string | null>(null);
  if (arrivedRef.current === null) {
    arrivedRef.current = typeof window === "undefined" ? null : (new URLSearchParams(window.location.search).get("resena") ?? "");
  }
  // Sonidos elegidos en el panel (Alertas). Se leen al cargar y cada vez que se guardan.
  const soundsRef = useRef<SoundSettings>(DEFAULT_SOUND_SETTINGS);
  useEffect(() => {
    const load = () => fetchSoundSettings().then((s) => (soundsRef.current = s));
    load();
    window.addEventListener(SOUNDS_CHANGED_EVENT, load);
    return () => window.removeEventListener(SOUNDS_CHANGED_EVENT, load);
  }, []);

  const closeRef = useRef<(a: Alert) => void>(() => {});

  const push = useCallback((a: Alert, sound: boolean) => {
    if (known.current.has(a.id)) return;
    known.current.add(a.id);
    setAlerts((l) => [...l, a].slice(-4));
    if (a.ms) window.setTimeout(() => closeRef.current(a), a.ms);
    if (sound) {
      const cfg = soundsRef.current;
      if (a.kind === "admin") {
        if (!teamMuted()) playSound(cfg.team_sound, cfg.team_volume);
      } else playSound(cfg.customer_sound, cfg.customer_volume);
    }
  }, []);

  const close = useCallback((a: Alert) => {
    if (a.done) {
      const done = new Set((read(K_DONE) ?? "").split(",").filter(Boolean));
      done.add(a.done);
      write(K_DONE, Array.from(done).slice(-60).join(","));
    }
    setAlerts((l) => l.filter((x) => x.id !== a.id));
  }, []);

  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  // En móvil la tarjeta sale arriba; en pantallas grandes, abajo a la derecha.
  const [mobile, setMobile] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // ───────────────────────── Equipo (root / admin / visitante) ─────────────────────────
  useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    let cancelled = false;
    let channel: ReturnType<typeof sb.channel> | null = null;

    const announce = (rows: { id: string; order_number: number | null; customer_name: string; total: number; created_at: string }[]) => {
      if (!rows.length) return;
      const newest = rows.reduce((m, r) => (r.created_at > m ? r.created_at : m), read(K_SEEN) ?? "");
      write(K_SEEN, newest);
      window.dispatchEvent(new CustomEvent(ORDERS_LIVE_EVENT));
      if (rows.length > 3) {
        push(
          { id: `many-${newest}`, kind: "admin", title: `${rows.length} pedidos nuevos`, text: "Entraron varios pedidos mientras no mirabas.", href: "/admin?tab=orders", cta: "Ver pedidos" },
          true
        );
        return;
      }
      rows.forEach((r, i) =>
        push(
          {
            id: `ord-${r.id}`,
            kind: "admin",
            title: `Nuevo pedido${r.order_number ? ` #${r.order_number}` : ""}`,
            text: `${r.customer_name} · ${formatCOP(Number(r.total))}`,
            href: "/admin?tab=orders",
            cta: "Ver pedido",
          },
          i === 0
        )
      );
    };

    // Pedidos que llegaron mientras la pestaña estaba cerrada, dormida o sin conexión.
    const catchUp = async () => {
      const since = read(K_SEEN);
      if (!since) {
        write(K_SEEN, new Date().toISOString());
        return;
      }
      const { data } = await sb
        .from("orders")
        .select("id,order_number,customer_name,total,created_at")
        .gt("created_at", since)
        .order("created_at", { ascending: true })
        .limit(20);
      if (!cancelled && data) announce(data as never);
    };

    const stop = () => {
      if (channel) sb.removeChannel(channel);
      channel = null;
    };

    const start = async (token: string | null) => {
      stop();
      if (!token) return;
      const { data, error } = await sb.rpc("is_admin");
      if (cancelled || error || !data) return;
      channel = sb
        .channel("orders-live")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (p) => {
          announce([p.new as never]);
        })
        // Cambios de estado (p. ej. el cliente reseñó y el pedido pasó a "entregado"): solo se refresca la lista.
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, () => {
          window.dispatchEvent(new CustomEvent(ORDERS_LIVE_EVENT));
        })
        .subscribe((s) => {
          if (s === "SUBSCRIBED") catchUp();
        });
    };

    sb.auth.getSession().then(({ data }) => start(data.session?.access_token ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => start(s?.access_token ?? null));
    const onVisible = () => document.visibilityState === "visible" && channel && catchUp();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [push]);

  // ───────────────────────── Cliente (reconocido por su dispositivo) ─────────────────────────
  useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    const device = getDeviceId();
    if (!device) return;
    let stopped = false;

    // Si el cliente llega desde el enlace de reseña (?resena=N), ese aviso ya está atendido.
    const arrived = arrivedRef.current;
    if (arrived) {
      const done = new Set((read(K_DONE) ?? "").split(",").filter(Boolean));
      CONFIRMED.forEach((s) => done.add(`${arrived}:${s}`));
      write(K_DONE, Array.from(done).slice(-60).join(","));
    }

    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await sb.rpc("my_device_orders", { p_device: device });
      if (stopped || error || !Array.isArray(data)) return;
      const done = new Set((read(K_DONE) ?? "").split(",").filter(Boolean));
      // Si ya reseñó (o el pedido ya no está en un estado de aviso), no se avisa nada.
      const rows = (data as { order_number: number; status: string; reviewed?: boolean }[]).filter(
        (o) => CONFIRMED.includes(o.status) && !o.reviewed && !done.has(`${o.order_number}:${o.status}`)
      );
      const valid = new Set(rows.map((o) => `cus-${o.order_number}:${o.status}`));
      setAlerts((l) => l.filter((x) => x.kind !== "customer" || valid.has(x.id)));
      rows.slice(0, 2).forEach((o) => {
        const key = `cus-${o.order_number}:${o.status}`;
        const base = { id: key, kind: "customer" as const, done: `${o.order_number}:${o.status}` };
        // Pago confirmado: aviso breve. Enviado: informativo. Entregado: invita a reseñar.
        const a: Alert =
          o.status === "entregado"
            ? { ...base, title: `Tu pedido #${o.order_number} fue entregado`, text: "Esperamos que lo disfrutes. ¿Nos cuentas qué te pareció?", href: `/?resena=${o.order_number}#testimonios`, cta: "Dejar reseña" }
            : o.status === "enviado"
              ? { ...base, title: `Tu pedido #${o.order_number} va en camino`, text: "Al recibir tu pedido, puedes contarnos qué te pareció." }
              : { ...base, title: "¡Tu pago fue confirmado!", text: `Pedido #${o.order_number}. Ya estamos preparando tu pieza.`, ms: 8000 };
        setAlerts((l) => l.filter((x) => !x.id.startsWith(`cus-${o.order_number}:`)));
        known.current.delete(key);
        push(a, true);
      });
    };

    check();
    const t = window.setInterval(check, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    window.addEventListener("crj-review-done", check);
    return () => {
      window.removeEventListener("crj-review-done", check);
      stopped = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
    };
  }, [push]);

  // Título de la pestaña: avisa aunque el equipo esté en otra ventana.
  useEffect(() => {
    if (!baseTitle.current) baseTitle.current = document.title;
    const n = alerts.filter((a) => a.kind === "admin").length;
    document.title = n ? `(${n}) Pedido nuevo · ${baseTitle.current}` : baseTitle.current;
  }, [alerts]);

  return (
    <div aria-live="assertive" className="pointer-events-none fixed inset-x-4 top-4 z-[210] mx-auto flex max-w-sm flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:mx-0">
      <AnimatePresence initial={false}>
        {alerts.map((a) => (
          <motion.div
            key={a.id}
            layout
            role="alert"
            initial={{ opacity: 0, y: mobile ? -24 : 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: mobile ? 0 : 40, y: mobile ? -16 : 0 }}
            transition={{ duration: 0.28 }}
            className="pointer-events-auto relative overflow-hidden rounded-2xl border border-gold-400/50 bg-ink-900/95 p-4 pr-10 shadow-[0_14px_50px_rgba(0,0,0,0.6)] backdrop-blur"
          >
            <span className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-gold-200 to-gold-500" />
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-300">
                {a.kind === "admin" ? <BellRing className="h-[18px] w-[18px]" /> : <PackageCheck className="h-[18px] w-[18px]" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-lg leading-tight text-white">{a.title}</p>
                <p className="mt-1 break-words text-sm text-white/60">{a.text}</p>
                {a.href && a.cta && (
                <a
                  href={a.href}
                  onClick={() => close(a)}
                  className="btn-gold mt-3 inline-flex items-center gap-2 !px-4 !py-2 text-xs"
                >
                  {a.kind === "customer" && <Star className="h-3.5 w-3.5" />} {a.cta}
                </a>
                )}
              </div>
            </div>
            <button onClick={() => close(a)} aria-label="Cerrar aviso" className="absolute right-3 top-3 rounded-full p-1 text-white/35 transition hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}