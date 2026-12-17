"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, Pencil, Trash2, X } from "lucide-react";
import { toast } from "@/lib/ui/toast";
import { supabase } from "@/lib/supabase";
import { formatCOP } from "@/lib/format";
import { Category, Order, Product } from "@/lib/types";
import UsersPanel from "@/components/admin/UsersPanel";
import CategoriesPanel from "@/components/admin/CategoriesPanel";
import ImageManager from "@/components/admin/ImageManager";
import SettingsPanel from "@/components/admin/SettingsPanel";
import ReviewsPanel from "@/components/admin/ReviewsPanel";
import SoundsPanel from "@/components/admin/SoundsPanel";
import DevicesPanel from "@/components/admin/DevicesPanel";
import AdminSidebar, { AdminTab } from "@/components/admin/AdminSidebar";
import OrdersPanel from "@/components/admin/OrdersPanel";
import VariantsEditor, { VariantForm, toRow, toVariantForms, validateVariants } from "@/components/admin/VariantsEditor";
import { normalizeProduct, withVariantsFallback } from "@/lib/catalog/variants";
import SummaryPanel from "@/components/admin/SummaryPanel";
import PromotionsPanel from "@/components/admin/PromotionsPanel";
import FaqPanel from "@/components/admin/FaqPanel";
import { finalPrice, fromDateInput, promoStatus, toDateInput } from "@/lib/catalog/promo";
import { useSiteSettings } from "@/lib/site/site-settings";
import { getImages } from "@/lib/catalog/images";
import { deleteImages } from "@/lib/media/delete-images";
import MaterialPicker from "@/components/admin/MaterialPicker";
import { joinMaterial, loadProductSettings, saveProductSettings, sameName, splitMaterial, useProductSettings } from "@/lib/catalog/product-settings";

const DEFAULT_CATEGORIES = ["Anillos", "Collares", "Aretes", "Pulseras"];

const blank = {
  name: "",
  description: "",
  price: "",
  category: "Anillos",
  material: "",
  images: [] as string[],
  stock: "1",
  unlimited: false,
  variantLabel: "Color",
  variants: [] as VariantForm[],
  featured: false,
  active: true,
  discount: "",
  promoStart: "",
  promoEnd: "",
};

type Form = typeof blank;

export default function AdminPage() {
  const site = useSiteSettings();
  const [token, setToken] = useState<string | null>(null);
  const [userName, setUserName] = useState(""); // nombre de la cuenta (migración 026)
  const [checking, setChecking] = useState(true);
  const expiredRef = useRef(false); // la sesión se cerró porque el token dejó de ser válido
  const leaving = useRef(false); // cerrando sesión: se va al inicio, no al login
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [legacyMode, setLegacyMode] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalImages, setOriginalImages] = useState<string[]>([]); // imágenes que el producto ya tenía al empezar a editar
  const [savedVariants, setSavedVariants] = useState<{ id: string; images: string[] }[]>([]); // opciones guardadas al empezar a editar
  const [saving, setSaving] = useState(false);
  const [typedMaterials, setTypedMaterials] = useState<string[]>([]); // materiales escritos a mano en este producto: se guardan en Ajustes al guardar
  const { settings: ps } = useProductSettings();
  const [isRoot, setIsRoot] = useState(false);
  const [role, setRole] = useState<string | null>(null); // root | admin | viewer (migración 018); null = aún no se sabe o no existe
  const readOnly = role === "viewer"; // el visitante solo mira
  const [tab, setTab] = useState<AdminTab>("summary");
  useEffect(() => {
    if (tab === "panel") loadProductSettings(true); // trae materiales/paletas recién guardados en Ajustes
  }, [tab]);
  const [catRows, setCatRows] = useState<Category[]>([]);

  // Categorías activas de la tabla (migración 004); si aún no existe, las de siempre.
  const categoryNames = useMemo(
    () =>
      catRows.length
        ? catRows.filter((c) => c.active).map((c) => c.name)
        : Array.from(new Set([...DEFAULT_CATEGORIES, ...products.map((p) => p.category)])),
    [catRows, products]
  );

  // Si el producto en edición tiene una categoría que ya no está en la lista, se conserva como opción.
  const categories = useMemo(
    () => (form.category && !categoryNames.includes(form.category) ? [...categoryNames, form.category] : categoryNames),
    [categoryNames, form.category]
  );

  // Un producto nuevo no puede quedar con una categoría que ya no existe.
  useEffect(() => {
    if (!editingId && categoryNames.length && !categoryNames.includes(form.category)) {
      setForm((f) => ({ ...f, category: categoryNames[0] }));
    }
  }, [editingId, categoryNames, form.category]);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [p, o, c] = await Promise.all([
      withVariantsFallback((cols) => supabase!.from("products").select(cols).order("created_at", { ascending: false })),
      supabase.from("orders").select("*").order("created_at", { ascending: false }),
      supabase.from("categories").select("*").order("position", { ascending: true }),
    ]);
    setProducts(((p.data as unknown[] | null) ?? []).map((x) => normalizeProduct(x, { keepInactive: true })));
    setOrders((o.data as Order[]) ?? []);
    setCatRows(c.error ? [] : ((c.data as Category[]) ?? []));
    // Si alguna consulta falló por token vencido, se verifica la sesión de inmediato.
    if ([p.error, o.error, c.error].some((e) => e && /jwt|expired/i.test(e.message ?? ""))) window.dispatchEvent(new Event("crj-auth-check"));
  }, []);

  useEffect(() => {
    if (!supabase) {
      setChecking(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setToken(data.session?.access_token ?? null);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setToken(s?.access_token ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Verifica que el usuario sea administrador (migración 001).
  useEffect(() => {
    if (!token || !supabase) {
      setIsAdmin(null);
      return;
    }
    supabase.rpc("is_admin").then(({ data, error }) => {
      if (error) {
        // La migración aún no se ejecutó: se permite el acceso anterior y se avisa.
        setLegacyMode(true);
        setIsAdmin(true);
      } else {
        setLegacyMode(false);
        setIsAdmin(Boolean(data));
      }
    });
  }, [token]);

  useEffect(() => {
    if (token && isAdmin) load();
  }, [token, isAdmin, load]);

  // Pedido nuevo en tiempo real (lo avisa LiveAlerts): se recarga la lista sin que el equipo haga nada.
  useEffect(() => {
    if (!token || !isAdmin) return;
    const onLive = () => load();
    window.addEventListener("crj-orders-live", onLive);
    return () => window.removeEventListener("crj-orders-live", onLive);
  }, [token, isAdmin, load]);

  // Enlace de la alerta: /admin?tab=orders abre directo la pestaña de pedidos.
  useEffect(() => {
    if (!token || !isAdmin) return;
    if (new URLSearchParams(window.location.search).get("tab") === "orders") setTab("orders");
  }, [token, isAdmin]);

  // ¿Es root? (migración 002). Si la función no existe aún, simplemente no se muestra la pestaña.
  useEffect(() => {
    if (!token || !isAdmin || !supabase) {
      setIsRoot(false);
      setTab("summary");
      return;
    }
    supabase.rpc("is_root").then(({ data, error }) => setIsRoot(!error && Boolean(data)));
    supabase.rpc("my_role").then(({ data, error }) => setRole(!error && typeof data === "string" ? data : null));
    supabase.rpc("my_name").then(({ data, error }) => {
      setUserName(!error && typeof data === "string" ? data : "");
    });
  }, [token, isAdmin]);

  // El visitante solo ve estas pestañas.
  useEffect(() => {
    if (readOnly && !["summary", "panel", "orders", "reviews", "sounds"].includes(tab)) setTab("summary");
  }, [readOnly, tab]);

  // Token inválido (vencido, revocado o sesión cerrada en otro lado): se cierra la sesión sola y se va al login.
  // getUser() pregunta al servidor, así que detecta también una sesión revocada que el navegador aún cree válida.
  useEffect(() => {
    if (!token || !supabase) return;
    let stopped = false;
    const check = async () => {
      if (stopped || leaving.current) return;
      const { data, error } = await supabase!.auth.getUser();
      if (stopped || leaving.current) return;
      const status = (error as { status?: number } | null)?.status;
      const invalid = (!error && !data.user) || (!!error && (status === 401 || status === 403 || /jwt|expired|invalid|session|not found/i.test(error.message)));
      if (!invalid) return; // sin internet u otro fallo pasajero: no se cierra nada
      expiredRef.current = true;
      await supabase!.auth.signOut({ scope: "local" }).catch(() => {});
      setToken(null); // por si el evento de cierre no llegó: el efecto de abajo manda al login
    };
    const onVisible = () => document.visibilityState === "visible" && check();
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    window.addEventListener("crj-auth-check", check); // lo dispara load() si una consulta falla por token vencido
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      window.removeEventListener("crj-auth-check", check);
    };
  }, [token]);

  // Sin sesión: al login (que devuelve aquí al entrar).
  useEffect(() => {
    if (checking || token || !supabase || leaving.current) return;
    const here = window.location.pathname + window.location.search;
    if (expiredRef.current) toast.error("Tu sesión expiró. Inicia sesión de nuevo.");
    window.location.replace(`/login?next=${encodeURIComponent(here)}${expiredRef.current ? "&expired=1" : ""}`);
  }, [checking, token]);

  // Cerrar sesión y volver al inicio del sitio.
  const signOutAndGoHome = async () => {
    leaving.current = true;
    try {
      await supabase?.auth.signOut({ scope: "local" }); // solo este dispositivo: el valor por defecto cierra la cuenta en todos
    } finally {
      window.location.assign("/");
    }
  };

  if (!supabase) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="max-w-md text-white/60">
          Configura <code className="text-gold-300">NEXT_PUBLIC_SUPABASE_URL</code> y{" "}
          <code className="text-gold-300">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> en <code>.env.local</code> para usar el panel.
        </p>
      </div>
    );
  }

  if (checking || !token || isAdmin === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gold-300" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
        <p className="max-w-md text-white/70">
          Tu usuario no tiene permisos de administrador. Si es tu cuenta, agrégala a la tabla{" "}
          <code className="text-gold-300">admins</code> (instrucciones al final de la migración 001).
        </p>
        <button onClick={signOutAndGoHome} className="btn-ghost">Cerrar sesión</button>
      </div>
    );
  }

  const referencedImages = (f: Form) => new Set([...f.images, ...f.variants.flatMap((v) => v.images)]);
  const photoPool = [...referencedImages(form)];

  /** Quita una foto del producto y de todos los colores; se borra del servidor ya solo si nunca se guardó. */
  const discardPhoto = (url: string) => {
    setForm((f) => ({ ...f, images: f.images.filter((u) => u !== url), variants: f.variants.map((v) => ({ ...v, images: v.images.filter((u) => u !== url) })) }));
    const wasSaved = originalImages.includes(url) || savedVariants.some((v) => v.images.includes(url));
    if (!wasSaved) deleteImages([url], token);
  };

  const startEdit = (p: Product) => {
    setEditingId(p.id);
    setTypedMaterials([]);
    setOriginalImages(getImages(p));
    setSavedVariants((p.variants ?? []).map((v) => ({ id: v.id, images: v.images ?? [] })));
    setForm({
      name: p.name,
      description: p.description ?? "",
      price: String(p.price),
      category: p.category,
      material: p.material ?? "",
      images: getImages(p),
      stock: String(p.stock),
      unlimited: p.unlimited_stock === true,
      variantLabel: p.variant_label || "Color",
      variants: toVariantForms(p.variants),
      featured: p.featured,
      active: p.active !== false,
      discount: p.discount_percent ? String(p.discount_percent) : "",
      promoStart: toDateInput(p.promo_start),
      promoEnd: toDateInput(p.promo_end),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    // Las imágenes recién subidas que no se llegaron a guardar se borran de ImgBB.
    const savedAll = new Set([...originalImages, ...savedVariants.flatMap((v) => v.images)]);
    deleteImages([...referencedImages(form)].filter((u) => !savedAll.has(u)), token);
    setTypedMaterials([]);
    setOriginalImages([]);
    setSavedVariants([]);
    setEditingId(null);
    setForm(blank);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.images.length === 0) return toast.error("Sube al menos una imagen");
    const pct = form.discount.trim() === "" ? null : Number(form.discount);
    if (pct !== null && (!Number.isInteger(pct) || pct < 1 || pct > 90)) return toast.error("El descuento debe ser un número entero entre 1 y 90");
    if (pct !== null && form.promoStart && form.promoEnd && form.promoStart > form.promoEnd) return toast.error("La fecha final de la promoción no puede ser anterior a la inicial");
    const variantError = validateVariants(form.variants);
    if (variantError) return toast.error(variantError);
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      description: form.description,
      price: Number(form.price),
      category: form.category,
      material: form.material,
      image_url: form.images[0], // portada
      images: form.images,
      stock: form.unlimited ? 0 : Number(form.stock),
      unlimited_stock: form.unlimited,
      // Solo se envía si hay opciones o un nombre distinto: así guardar productos sencillos no exige la migración 019.
      ...(form.variants.length > 0 || form.variantLabel.trim() !== "Color" ? { variant_label: form.variantLabel.trim() || "Color" } : {}),
      featured: form.featured,
      active: form.active,
      discount_percent: pct,
      promo_start: pct === null ? null : fromDateInput(form.promoStart, "start"),
      promo_end: pct === null ? null : fromDateInput(form.promoEnd, "end"),
    };
    let productId = editingId;
    let error: { message: string } | null = null;
    if (editingId) {
      ({ error } = await supabase!.from("products").update(payload).eq("id", editingId));
    } else {
      const res = await supabase!.from("products").insert(payload).select("id").single();
      error = res.error;
      productId = (res.data as { id: string } | null)?.id ?? null;
    }

    // Opciones (colores, tallas...): se borran las quitadas, se actualizan las existentes y se crean las nuevas.
    if (!error && productId && (form.variants.length > 0 || savedVariants.length > 0)) {
      const keep = new Set(form.variants.filter((v) => v.id).map((v) => v.id as string));
      const removedIds = savedVariants.map((v) => v.id).filter((id) => !keep.has(id));
      if (removedIds.length) ({ error } = await supabase!.from("product_variants").delete().in("id", removedIds));
      const existing = form.variants.map((v, i) => ({ v, i })).filter((x) => x.v.id);
      const created = form.variants.map((v, i) => ({ v, i })).filter((x) => !x.v.id);
      if (!error && existing.length) {
        ({ error } = await supabase!.from("product_variants").upsert(existing.map(({ v, i }) => ({ id: v.id, ...toRow(v, productId!, i) }))));
      }
      if (!error && created.length) {
        ({ error } = await supabase!.from("product_variants").insert(created.map(({ v, i }) => toRow(v, productId!, i))));
      }
    }
    setSaving(false);
    if (error) {
      const missingColumn = /(active|images|discount_percent|promo_|variant)/i.test(error.message) && /(column|relation|table|schema)/i.test(error.message);
      return toast.error(missingColumn ? "Falta ejecutar una migración en Supabase (001 columna active, 005 columna images, 011 promociones, 019 opciones)." : error.message);
    }
    // Las imágenes que se quitaron del producto se borran de ImgBB para no llenar el servidor.
    // Una foto puede estar en la galería y en varios colores: solo se borra si ya no la usa nadie.
    const refs = referencedImages(form);
    deleteImages([...originalImages, ...savedVariants.flatMap((v) => v.images)].filter((u, i, a) => a.indexOf(u) === i && !refs.has(u)), token);
    // Materiales escritos a mano que aún no existían en Ajustes: se guardan para próximos productos.
    const fresh = splitMaterial(form.material).filter((m) => typedMaterials.some((t) => sameName(t, m)) && !ps.materials.some((x) => sameName(x, m)));
    if (fresh.length) saveProductSettings({ ...ps, materials: [...ps.materials, ...fresh] });
    setTypedMaterials([]);
    setOriginalImages([]);
    setSavedVariants([]);
    toast.success(editingId ? "Cambios guardados ✓" : "Producto creado ✓");
    setEditingId(null);
    setForm(blank);
    load();
  };

  const toggleActive = async (p: Product) => {
    const { error } = await supabase!.from("products").update({ active: p.active === false }).eq("id", p.id);
    if (error) return toast.error(error.message);
    load();
  };

  const del = async (id: string) => {
    if (!confirm("¿Eliminar este producto definitivamente? Si solo quieres ocultarlo, usa el ojo (pausar).")) return;
    const removed = products.find((p) => p.id === id);
    const { error: delErr } = await supabase!.from("products").delete().eq("id", id);
    if (delErr) return toast.error(delErr.message);
    if (removed) deleteImages([...getImages(removed), ...(removed.variants ?? []).flatMap((v) => v.images ?? [])], token); // el producto ya no existe: sus fotos tampoco
    if (editingId === id) {
      setOriginalImages([]);
      setSavedVariants([]);
      setEditingId(null);
      setForm(blank);
    }
    load();
  };

  const pendingOrders = orders.filter((o) => o.status === "pendiente").length;

  return (
    <div className="lg:flex lg:min-h-screen">
      <AdminSidebar
        brand={site.brand_name}
        tab={tab}
        onTab={setTab}
        pendingOrders={pendingOrders}
        isRoot={isRoot}
        readOnly={readOnly}
        role={role}
        userName={userName}
        onSignOut={signOutAndGoHome}
      />

      <div className="min-w-0 flex-1">
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-8 sm:px-6 lg:py-12">

      {readOnly && (
        <p className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white/70">
          Tu cuenta es de <b>solo lectura</b>: puedes ver el resumen, los productos, los pedidos y las reseñas, pero no modificarlos.
        </p>
      )}

      {legacyMode && (
        <p className="rounded-2xl border border-gold-400/40 bg-gold-400/10 p-4 text-sm text-gold-100">
          Aviso: falta ejecutar <code>supabase/migrations/001_seguridad_y_activo.sql</code> en Supabase. Mientras no lo hagas, el panel
          funciona en modo anterior y no podrás pausar productos.
        </p>
      )}

      {tab === "summary" && <SummaryPanel orders={orders} products={products} onGo={() => setTab("panel")} />}

      {tab === "panel" && (
      <>
      <section className={`grid gap-10 ${readOnly ? "" : "lg:grid-cols-[420px_1fr]"}`}>
        {!readOnly && (
        <form onSubmit={save} className="h-fit space-y-3 rounded-3xl border border-white/10 bg-ink-900 p-6 lg:sticky lg:top-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl">{editingId ? "Editar producto" : "Nuevo producto"}</h2>
            {editingId && (
              <button type="button" onClick={cancelEdit} className="flex items-center gap-1 text-xs text-white/50 hover:text-white">
                <X className="h-3.5 w-3.5" /> Cancelar
              </button>
            )}
          </div>
          <input className="input" placeholder="Nombre" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <textarea className="input" rows={3} placeholder="Descripción" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className={`grid gap-3 ${form.variants.length > 0 ? "" : "grid-cols-2"}`}>
            <input className="input" type="number" min={0} placeholder="Precio COP" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
            {form.variants.length === 0 && (
              <input className="input disabled:opacity-40" type="number" min={0} placeholder="Stock (unidades)" value={form.unlimited ? "" : form.stock} disabled={form.unlimited} onChange={(e) => setForm({ ...form, stock: e.target.value })} required={!form.unlimited} />
            )}
          </div>
          {form.variants.length === 0 && (
            <label className="flex cursor-pointer items-center gap-3 text-sm text-white/70">
              <input type="checkbox" checked={form.unlimited} onChange={(e) => setForm({ ...form, unlimited: e.target.checked })} className="h-4 w-4 accent-gold-300" />
              Stock ilimitado (por encargo o siempre disponible; no se descuenta al vender)
            </label>
          )}
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {categories.map((c) => <option key={c} className="bg-ink-900">{c}</option>)}
          </select>
          <MaterialPicker
            options={ps.materials}
            value={splitMaterial(form.material)}
            onChange={(v) => setForm((f) => ({ ...f, material: joinMaterial(v) }))}
            onCreate={(m) => setTypedMaterials((t) => (t.some((x) => sameName(x, m)) ? t : [...t, m]))}
          />
          <ImageManager
            images={form.images}
            onChange={(images) => setForm((f) => ({ ...f, images }))}
            token={token}
            onDiscard={discardPhoto}
          />
          <VariantsEditor
            label={form.variantLabel}
            onLabel={(variantLabel) => setForm((f) => ({ ...f, variantLabel }))}
            variants={form.variants}
            onChange={(variants) => setForm((f) => ({ ...f, variants }))}
            palettes={ps.palettes}
            pool={photoPool}
            onDeletePhoto={discardPhoto}
          />
          <div className="space-y-2 rounded-2xl border border-white/10 p-3">
            <p className="text-sm text-white/60">Promoción <span className="text-white/35">(opcional)</span></p>
            <div className="grid grid-cols-3 gap-2">
              <input className="input" type="number" min={1} max={90} step={1} placeholder="% desc." value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} aria-label="Porcentaje de descuento" />
              <input className="input" type="date" value={form.promoStart} onChange={(e) => setForm({ ...form, promoStart: e.target.value })} aria-label="Desde" title="Desde (opcional)" />
              <input className="input" type="date" min={form.promoStart || undefined} value={form.promoEnd} onChange={(e) => setForm({ ...form, promoEnd: e.target.value })} aria-label="Hasta" title="Hasta (opcional)" />
            </div>
            {Number(form.discount) >= 1 && Number(form.discount) <= 90 && Number(form.price) > 0 && (
              <p className="text-xs text-white/45">
                Precio con descuento: <span className="text-gold-300">{formatCOP(finalPrice({ price: Number(form.price), discount_percent: Number(form.discount), promo_start: null, promo_end: null }))}</span>
                {form.promoStart || form.promoEnd ? "" : " · sin fechas: queda activa hasta que la quites"}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/70">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} /> Destacado
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Visible en la tienda
            </label>
          </div>
          <button disabled={saving} className="btn-gold w-full disabled:opacity-50">
            {saving ? "Guardando..." : editingId ? "Guardar cambios" : "Crear producto"}
          </button>
        </form>
        )}

        <div className="space-y-3">
          <h2 className="font-serif text-2xl">Productos ({products.length})</h2>
          {products.map((p) => {
            const paused = p.active === false;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-4 rounded-2xl border bg-ink-900 p-3 transition ${
                  editingId === p.id ? "border-gold-300" : "border-white/5"
                } ${paused ? "opacity-60" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image_url} alt={p.name} className="h-16 w-16 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-lg">
                    {p.name}
                    {paused && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 align-middle font-sans text-[10px] uppercase tracking-widest">Pausado</span>}
                  </p>
                  <p className="text-xs text-white/40">
                    {p.category} · {p.variants && p.variants.length > 0 ? `${p.variants.length} ${p.variants.length === 1 ? "opción" : "opciones"}` : p.unlimited_stock ? "stock ilimitado" : `stock ${p.stock}`} · {formatCOP(p.price)}
                    {promoStatus(p) && (
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ${promoStatus(p) === "activa" ? "bg-emerald-400/15 text-emerald-300" : "bg-white/10 text-white/50"}`}>
                        -{p.discount_percent}% · {promoStatus(p)}
                      </span>
                    )}
                  </p>
                </div>
                {!readOnly && (
                  <>
                <button onClick={() => startEdit(p)} aria-label="Editar" title="Editar" className="rounded-full p-2 text-white/50 hover:text-gold-300">
                  <Pencil className="h-4 w-4" />
                </button>
                <button onClick={() => toggleActive(p)} aria-label={paused ? "Mostrar en la tienda" : "Pausar"} title={paused ? "Mostrar en la tienda" : "Pausar (ocultar)"} className="rounded-full p-2 text-white/50 hover:text-gold-300">
                  {paused ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                <button onClick={() => del(p.id)} aria-label="Eliminar" title="Eliminar" className="rounded-full p-2 text-white/40 hover:text-rose-gold">
                  <Trash2 className="h-4 w-4" />
                </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>
      </>
      )}

      {tab === "orders" && <OrdersPanel orders={orders} brand={site.brand_name} readOnly={readOnly} isRoot={isRoot} onChanged={load} />}

      {tab === "promos" && <PromotionsPanel products={products} categories={categoryNames} onChanged={load} />}

      {tab === "categories" && <CategoriesPanel onChanged={load} token={token} />}

      {tab === "reviews" && <ReviewsPanel token={token} readOnly={readOnly} />}

      {tab === "sounds" && (
        <div className="space-y-14">
          <DevicesPanel isRoot={isRoot} token={token} />
          <SoundsPanel readOnly={readOnly} />
        </div>
      )}

      {tab === "faq" && <FaqPanel />}

      {tab === "settings" && <SettingsPanel token={token} />}

      {tab === "users" && isRoot && <UsersPanel />}
    </div>
      </div>
    </div>
  );
}