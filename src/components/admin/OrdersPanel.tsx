"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Clock, Loader2, MapPin, Search, Star, StickyNote, Trash2 } from "lucide-react";
import { toast } from "@/lib/ui/toast";
import { supabase } from "@/lib/supabase";
import { formatCOP } from "@/lib/format";
import { Order } from "@/lib/types";
import { waLink } from "@/lib/site/site-settings";
import { buildCustomerMessage, buildReviewMessage, buildStatusMessage, hasShipping, phoneToWa } from "@/lib/cart/order-message";
import { WhatsAppIcon } from "@/app/icons";

// Pestaña "Pedidos": lista con filtros, fecha y hora de cada pedido, detalle, nota interna,
// cambio de estado y (solo el root) eliminar.

type Row = Order & { admin_note?: string | null; created_at?: string | null };
type Item = { name: string; qty: number; price: number; variant_name?: string | null };

const STATUSES = ["pendiente", "pagado", "enviado", "entregado", "cancelado"] as const;
type Status = (typeof STATUSES)[number];

const STATUS_LABEL: Record<Status, string> = {
  pendiente: "Pendiente",
  pagado: "Pagado",
  enviado: "Enviado",
  entregado: "Entregado",
  cancelado: "Cancelado",
};
const STATUS_STYLE: Record<Status, string> = {
  pendiente: "bg-amber-400/15 text-amber-200 border-amber-300/30",
  pagado: "bg-emerald-400/15 text-emerald-200 border-emerald-300/30",
  enviado: "bg-sky-400/15 text-sky-200 border-sky-300/30",
  entregado: "bg-gold-300/15 text-gold-200 border-gold-300/30",
  cancelado: "bg-rose-400/10 text-rose-200 border-rose-300/25",
};
// Siguiente paso natural de un pedido: un solo clic.
const NEXT: Partial<Record<Status, { to: Status; label: string }>> = {
  pendiente: { to: "pagado", label: "Marcar como pagado" },
  pagado: { to: "enviado", label: "Marcar como enviado" },
  enviado: { to: "entregado", label: "Marcar como entregado" },
};

const TZ = "America/Bogota";
const dayParts = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // YYYY-MM-DD en hora de Colombia

const when = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const part = (t: string) => dayParts.formatToParts(d).find((x) => x.type === t)?.value ?? "";
  return { day: `${part("day")} ${part("month").replace(".", "")} ${part("year")}`, time: timeFmt.format(d), date: d }; // "5 dic 2026" · "7:21 p. m."
};

const ago = (d: Date) => {
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "ahora mismo";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? "hora" : "horas"}`;
  const days = Math.round(h / 24);
  return `hace ${days} ${days === 1 ? "día" : "días"}`;
};

const PERIODS = [
  { id: "all", label: "Todo el tiempo", days: 0 },
  { id: "today", label: "Hoy", days: 1 },
  { id: "7", label: "Últimos 7 días", days: 7 },
  { id: "30", label: "Últimos 30 días", days: 30 },
] as const;

type Props = {
  orders: Order[];
  brand: string;
  readOnly: boolean;
  isRoot: boolean;
  onChanged: () => void;
};

export default function OrdersPanel({ orders, brand, readOnly, isRoot, onChanged }: Props) {
  const rows = orders as Row[];
  const [status, setStatus] = useState<Status | "all">("pendiente"); // lo urgente primero: al entrar se ven los pendientes
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null); // pedido con el detalle abierto
  const [busy, setBusy] = useState<string | null>(null); // pedido que se está modificando
  const [notes, setNotes] = useState<Record<string, string>>({}); // notas internas en edición

  // Reseñas por pedido: sirven para ocultar los botones de un pedido entregado que ya fue reseñado.
  const [revMap, setRevMap] = useState<Record<string, string[]>>({});
  const loadReviews = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("reviews").select("order_id,product_id").not("order_id", "is", null).limit(2000);
    if (error || !data) return;
    const m: Record<string, string[]> = {};
    (data as { order_id: string; product_id: string | null }[]).forEach((r) => {
      (m[r.order_id] ??= []).push(String(r.product_id ?? ""));
    });
    setRevMap(m);
  }, []);
  useEffect(() => {
    loadReviews();
    window.addEventListener("crj-orders-live", loadReviews);
    return () => window.removeEventListener("crj-orders-live", loadReviews);
  }, [loadReviews, rows.length]);
  /** Un pedido está reseñado cuando todas sus piezas tienen reseña. */
  const isReviewed = (o: Row, items: Item[]) => {
    const got = revMap[o.id];
    if (!got || got.length === 0) return false;
    const ids = items.map((i) => (i as Item & { id?: string }).id).filter(Boolean) as string[];
    return ids.length === 0 ? true : ids.every((id) => got.includes(id));
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    rows.forEach((o) => (c[o.status] = (c[o.status] ?? 0) + 1));
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    const p = PERIODS.find((x) => x.id === period)!;
    const today = dayKey(new Date());
    return rows
      .filter((o) => status === "all" || o.status === status)
      .filter((o) => {
        if (!p.days) return true;
        const w = when(o.created_at);
        if (!w) return false;
        if (p.id === "today") return dayKey(w.date) === today;
        return Date.now() - w.date.getTime() <= p.days * 86400000;
      })
      .filter((o) => {
        if (!term) return true;
        return (
          o.customer_name.toLowerCase().includes(term) ||
          String(o.order_number ?? "") === term.replace("#", "") ||
          (digits.length >= 4 && o.phone.replace(/\D/g, "").includes(digits)) ||
          (o.email ?? "").toLowerCase().includes(term)
        );
      })
      .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
  }, [rows, status, period, q]);

  const changeStatus = async (o: Row, next: Status) => {
    if (next === o.status) return;
    if (next === "cancelado") {
      const label = `#${o.order_number ?? ""} de ${o.customer_name}`.replace("# ", "");
      const stock = ["pagado", "enviado", "entregado"].includes(o.status) ? "\n\nEl stock de sus piezas se devolverá al inventario." : "";
      if (!confirm(`¿Cancelar el pedido ${label}?${stock}`)) return; // el selector del móvil vuelve solo al estado anterior
    }
    setBusy(o.id);
    const { error } = await supabase!.from("orders").update({ status: next }).eq("id", o.id);
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(`Pedido #${o.order_number ?? ""} → ${STATUS_LABEL[next].toLowerCase()} ✓`);
    onChanged();
  };

  const saveNote = async (o: Row) => {
    const text = (notes[o.id] ?? o.admin_note ?? "").trim();
    setBusy(o.id);
    const { error } = await supabase!.from("orders").update({ admin_note: text || null }).eq("id", o.id);
    setBusy(null);
    if (error) {
      return toast.error(
        /admin_note/i.test(error.message) ? "Falta ejecutar la migración 021 en Supabase (supabase/migrations/021_gestion_pedidos.sql)." : error.message
      );
    }
    setNotes((n) => {
      const { [o.id]: _gone, ...rest } = n;
      return rest;
    });
    toast.success("Nota guardada ✓");
    onChanged();
  };

  const remove = async (o: Row) => {
    const label = `#${o.order_number ?? ""} de ${o.customer_name}`.replace("# ", "");
    if (o.status !== "cancelado") return toast.error("Solo se pueden eliminar pedidos cancelados. Cancela el pedido primero.");
    if (!confirm(`¿Eliminar definitivamente el pedido ${label}? Esta acción no se puede deshacer.`)) return;
    setBusy(o.id);
    const { error } = await supabase!.rpc("delete_order", { p_id: o.id });
    setBusy(null);
    if (error) {
      const missing = error.code === "PGRST202" || error.code === "42883" || /delete_order|schema cache/i.test(error.message);
      return toast.error(missing ? "Falta ejecutar la migración 021 en Supabase (supabase/migrations/021_gestion_pedidos.sql)." : error.message);
    }
    toast.success("Pedido eliminado ✓");
    if (open === o.id) setOpen(null);
    onChanged();
  };

  const chip = (on: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-2 text-xs transition ${
      on ? "border-gold-300 bg-gold-300 text-ink-950" : "border-white/10 text-white/60 hover:border-white/25 hover:text-white"
    }`;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-serif text-2xl">
          Pedidos <span className="text-white/40">({visible.length === rows.length ? rows.length : `${visible.length} de ${rows.length}`})</span>
        </h2>
      </div>

      {/* Filtros: estado, periodo y búsqueda */}
      <div className="space-y-3 rounded-3xl border border-white/10 bg-ink-900 p-4 sm:p-5">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filtrar por estado">
          <button role="tab" aria-selected={status === "all"} onClick={() => setStatus("all")} className={chip(status === "all")}>
            Todos <span className="opacity-60">{counts.all}</span>
          </button>
          {STATUSES.map((s) => (
            <button key={s} role="tab" aria-selected={status === s} onClick={() => setStatus(s)} className={chip(status === s)}>
              {STATUS_LABEL[s]} <span className="opacity-60">{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input className="input !pl-11" placeholder="Buscar por número, nombre, teléfono o correo" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select className="input sm:!w-52" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} aria-label="Periodo">
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id} className="bg-ink-900">
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-3">
        {visible.map((o) => {
          const st = (STATUSES.includes(o.status as Status) ? o.status : "pendiente") as Status;
          const w = when(o.created_at);
          const isOpen = open === o.id;
          const next = NEXT[st];
          const items = (o.items ?? []) as unknown as Item[];
          const pieces = items.reduce((s, i) => s + i.qty, 0);
          const ship = hasShipping(o);
          const noteText = notes[o.id] ?? o.admin_note ?? "";
          const working = busy === o.id;
          const reviewed = st === "entregado" && isReviewed(o, items);
          const askReview = st === "entregado" && !reviewed;
          const waMessage =
            st === "pagado" || st === "enviado"
              ? buildStatusMessage({ status: st, number: o.order_number, brand, customer: o })
              : buildCustomerMessage({ number: o.order_number, brand, customer: o, items, total: o.total });
          return (
            <article key={o.id} className={`rounded-2xl border bg-ink-900 transition ${isOpen ? "border-gold-300/30" : "border-white/5"} ${st === "cancelado" ? "opacity-70" : ""}`}>
              {/* Encabezado: siempre visible */}
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : o.id)}
                aria-expanded={isOpen}
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left sm:p-5"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-serif text-xl">
                    {o.order_number ? <span className="mr-2 text-gold-300">#{o.order_number}</span> : null}
                    {o.customer_name}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/45">
                    {w ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {w.day} · {w.time}
                        <span className="text-white/30">({ago(w.date)})</span>
                      </span>
                    ) : null}
                    <span>
                      {pieces} {pieces === 1 ? "pieza" : "piezas"}
                    </span>
                  </p>
                </div>
                {readOnly && <span className={`rounded-full border px-3 py-1 text-[11px] uppercase tracking-widest ${STATUS_STYLE[st]}`}>{STATUS_LABEL[st]}</span>}
                <span className="gold-text font-serif text-xl">{formatCOP(o.total)}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${isOpen ? "rotate-180" : ""}`} />
              </button>

              {/* Acciones rápidas, siempre visibles: selector en móvil, todos los botones en pantallas grandes. */}
              <div className="flex flex-wrap items-center gap-2 border-t border-white/5 px-4 py-3 sm:px-5">
                {!readOnly && (
                  <>
                    <select
                      value={st}
                      onChange={(e) => changeStatus(o, e.target.value as Status)}
                      disabled={working}
                      aria-label="Cambiar estado"
                      className={`min-w-0 flex-1 rounded-full border px-4 py-2.5 text-xs uppercase tracking-widest outline-none sm:hidden ${STATUS_STYLE[st]}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s} className="bg-ink-900 normal-case tracking-normal text-white">
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                    <div className="hidden flex-wrap items-center gap-2 sm:flex" role="group" aria-label="Cambiar estado">
                      {working && <Loader2 className="h-4 w-4 animate-spin text-gold-300" />}
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => changeStatus(o, s)}
                          disabled={working || s === st}
                          aria-pressed={s === st}
                          className={`rounded-full border px-3.5 py-2 text-[11px] uppercase tracking-widest transition ${
                            s === st ? `${STATUS_STYLE[s]} cursor-default` : "border-white/10 text-white/50 hover:border-gold-300/50 hover:text-gold-200 disabled:opacity-50"
                          }`}
                        >
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {/* Entregado y ya reseñado: no queda nada que pedir, los botones se ocultan. */}
                {!reviewed && st !== "cancelado" && (
                  <div className="ml-auto flex items-center gap-2">
                    {!askReview && (
                      <a
                        href={waLink(phoneToWa(o.phone), waMessage)}
                        target="_blank"
                        rel="noreferrer"
                        title={st === "pagado" ? "Avisar al cliente que su pago está confirmado" : st === "enviado" ? "Avisar al cliente que su pedido va en camino" : "Escribir al cliente por WhatsApp"}
                        aria-label="WhatsApp"
                        className="inline-flex items-center gap-2 rounded-full border border-gold-400/30 p-2.5 text-xs uppercase tracking-widest text-gold-200 transition hover:border-gold-300 sm:px-4"
                      >
                        <WhatsAppIcon className="h-4 w-4" /> <span className="hidden sm:inline">{st === "pendiente" ? "Coordinar pedido" : "Avisar al cliente"}</span>
                      </a>
                    )}
                    {askReview && o.order_number ? (
                      <a
                        href={waLink(
                          phoneToWa(o.phone),
                          buildReviewMessage({ number: o.order_number, brand, customer: o, link: `${window.location.origin}/?resena=${o.order_number}#testimonios` })
                        )}
                        target="_blank"
                        rel="noreferrer"
                        title="Agradecer la compra e invitar a dejar una reseña"
                        aria-label="Pedir reseña"
                        className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 p-2.5 text-xs uppercase tracking-widest text-gold-200 transition hover:border-gold-300 sm:px-4"
                      >
                        <Star className="h-4 w-4" /> <span className="hidden sm:inline">Agradecer y pedir reseña</span>
                      </a>
                    ) : null}
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="space-y-5 border-t border-white/5 p-4 sm:p-5">
                  <div className="grid gap-5 md:grid-cols-2">
                    {/* Piezas */}
                    <div>
                      <p className="eyebrow mb-2 !text-[10px]">Piezas</p>
                      <ul className="space-y-2">
                        {items.map((i, k) => (
                          <li key={k} className="flex items-start justify-between gap-3 text-sm">
                            <span className="min-w-0 text-white/80">
                              <span className="text-white/50">{i.qty}×</span> {i.name}
                            </span>
                            <span className="shrink-0 text-white/50">{formatCOP(i.qty * i.price)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 flex justify-between border-t border-white/10 pt-3 text-sm">
                        <span className="text-white/50">Total</span>
                        <span className="gold-text font-serif text-lg">{formatCOP(o.total)}</span>
                      </p>
                    </div>

                    {/* Cliente y entrega */}
                    <div className="space-y-3 text-sm">
                      <div>
                        <p className="eyebrow mb-2 !text-[10px]">Cliente</p>
                        <p className="text-white/80">{o.customer_name}</p>
                        <p className="text-white/55">{o.phone}</p>
                        {o.email ? <p className="break-all text-white/55">{o.email}</p> : null}
                      </div>
                      <div>
                        <p className="eyebrow mb-2 !text-[10px]">Entrega</p>
                        {ship ? (
                          <p className="flex items-start gap-1.5 text-white/70">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-300/70" />
                            {o.address}, {o.city}
                          </p>
                        ) : (
                          <p className="text-white/55">En persona o a coordinar con el cliente (sin datos de envío).</p>
                        )}
                      </div>
                      {o.notes ? (
                        <div>
                          <p className="eyebrow mb-2 !text-[10px]">Notas del cliente</p>
                          <p className="italic text-white/60">“{o.notes}”</p>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Nota interna */}
                  <div>
                    <p className="eyebrow mb-2 flex items-center gap-1.5 !text-[10px]">
                      <StickyNote className="h-3 w-3" /> Nota interna <span className="normal-case tracking-normal text-white/30">(solo la ve el equipo)</span>
                    </p>
                    {readOnly ? (
                      <p className="text-sm text-white/60">{o.admin_note || "Sin notas."}</p>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <textarea
                          rows={2}
                          maxLength={1000}
                          className="input min-w-0 flex-1 resize-none"
                          placeholder="Ej: pagó por Nequi, enviar con Servientrega…"
                          value={noteText}
                          onChange={(e) => setNotes((n) => ({ ...n, [o.id]: e.target.value }))}
                        />
                        {noteText.trim() !== (o.admin_note ?? "").trim() && (
                          <button onClick={() => saveNote(o)} disabled={working} className="btn-ghost !px-5 !py-2.5 sm:self-start">
                            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Guardar nota
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isRoot && !readOnly && o.status === "cancelado" && (
                    <div className="flex justify-end border-t border-white/5 pt-4">
                      <button
                        onClick={() => remove(o)}
                        disabled={working}
                        title="Eliminar pedido (solo root)"
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-xs uppercase tracking-widest text-white/40 transition hover:border-rose-300/40 hover:text-rose-gold disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" /> Eliminar pedido
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {visible.length === 0 && (
          <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-white/40">
            {rows.length === 0 ? "Aún no hay pedidos." : status === "pendiente" && !q.trim() && period === "all" ? "No hay pedidos pendientes. 🎉 Elige otro estado para ver el resto." : "Ningún pedido coincide con los filtros."}
          </p>
        )}
      </div>
    </section>
  );
}
