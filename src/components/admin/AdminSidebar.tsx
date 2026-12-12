"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BellRing, Gem, HelpCircle, Layers, LayoutDashboard, LogOut, Menu, Settings, ShoppingBag, Star, Tag, User, Users, X } from "lucide-react";

export type AdminTab = "summary" | "panel" | "orders" | "promos" | "categories" | "reviews" | "sounds" | "faq" | "settings" | "users";

type Item = { id: AdminTab; label: string; icon: typeof Gem; badge?: number };

const ROLE_LABEL: Record<string, string> = { root: "Root", admin: "Administrador", viewer: "Visitante" };

type Props = {
  brand: string;
  tab: AdminTab;
  onTab: (t: AdminTab) => void;
  pendingOrders: number;
  isRoot: boolean;
  readOnly: boolean;
  role: string | null;
  userName: string; // nombre de la cuenta ("" si aún no tiene)
  onSignOut: () => void;
};

/** Menú lateral del panel: marca arriba, secciones, y abajo Alertas, Configuración, usuario y cierre de sesión. */
export default function AdminSidebar({ brand, tab, onTab, pendingOrders, isRoot, readOnly, role, userName, onSignOut }: Props) {
  const [open, setOpen] = useState(false); // menú desplegable en móvil

  const main: Item[] = [
    { id: "summary", label: "Resumen", icon: LayoutDashboard },
    { id: "orders", label: "Pedidos", icon: ShoppingBag, badge: pendingOrders },
    { id: "panel", label: "Catálogo", icon: Gem },
    { id: "promos", label: "Promociones", icon: Tag },
    { id: "categories", label: "Categorías", icon: Layers },
    { id: "reviews", label: "Reseñas", icon: Star },
    { id: "faq", label: "Preguntas", icon: HelpCircle },
    ...(isRoot ? [{ id: "users" as AdminTab, label: "Usuarios", icon: Users }] : []),
  ];
  const bottom: Item[] = [
    { id: "sounds", label: "Alertas", icon: BellRing },
    { id: "settings", label: "Configuración", icon: Settings },
  ];
  const allowed = (i: Item) => !readOnly || ["summary", "panel", "orders", "reviews", "sounds"].includes(i.id);
  const current = [...main, ...bottom].find((i) => i.id === tab);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (t: AdminTab) => {
    onTab(t);
    setOpen(false);
    window.scrollTo({ top: 0 });
  };

  const NavButton = ({ item }: { item: Item }) => {
    const on = tab === item.id;
    const Icon = item.icon;
    return (
      <button
        onClick={() => go(item.id)}
        aria-current={on ? "page" : undefined}
        className={`group relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition ${
          on ? "bg-gold-300/10 text-gold-200" : "text-white/60 hover:bg-white/[0.04] hover:text-white"
        }`}
      >
        {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-gold-300" />}
        <Icon className={`h-[18px] w-[18px] shrink-0 ${on ? "text-gold-300" : "text-white/40 group-hover:text-gold-300"}`} />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {item.badge ? <span className="rounded-full bg-gold-300 px-2 py-0.5 text-[11px] font-medium text-ink-950">{item.badge}</span> : null}
      </button>
    );
  };

  const content = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-6">
        <p className="gold-text truncate font-serif text-2xl leading-tight">{brand}</p>
        <p className="eyebrow mt-1 !text-[10px]">Administración</p>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Secciones del panel">
        {main.filter(allowed).map((i) => (
          <NavButton key={i.id} item={i} />
        ))}
      </nav>

      <div className="space-y-1 border-t border-white/5 px-3 pt-3">
        {bottom.filter(allowed).map((i) => (
          <NavButton key={i.id} item={i} />
        ))}
      </div>

      <div className="m-3 mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-300/15 font-serif text-lg uppercase text-gold-200">
            {userName ? userName.charAt(0) : <User className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className={`truncate text-sm ${userName ? "text-white" : "text-white/50"}`} title={userName}>
              {userName || "Sin nombre"}
            </p>
            <p className="text-[11px] uppercase tracking-widest text-white/40">{ROLE_LABEL[role ?? "admin"] ?? "Administrador"}</p>
          </div>
        </div>
        <button onClick={onSignOut} className="btn-ghost mt-3 w-full !justify-center !px-4 !py-2.5 !text-xs">
          <LogOut className="h-4 w-4" /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Escritorio: panel fijo a la izquierda */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/5 bg-ink-900/60 lg:block">{content}</aside>

      {/* Móvil: barra superior + menú que se desliza */}
      <div className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/5 bg-ink-950/90 px-4 py-3 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Abrir menú" className="rounded-full border border-white/10 p-2.5 text-white/70">
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="gold-text truncate font-serif text-xl leading-none">{brand}</p>
          <p className="mt-1 truncate text-[10px] uppercase tracking-widest text-white/40">{current?.label ?? "Panel"}</p>
        </div>
        <span className="w-[42px]" />
      </div>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[100] lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/70"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", duration: 0.25 }}
              className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-white/10 bg-ink-900 shadow-2xl"
            >
              <button onClick={() => setOpen(false)} aria-label="Cerrar menú" className="absolute right-3 top-3 rounded-full p-2 text-white/50 hover:text-white">
                <X className="h-5 w-5" />
              </button>
              {content}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}