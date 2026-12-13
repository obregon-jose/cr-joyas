"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, ImagePlus, Plus, Star, Trash2, X } from "lucide-react";
import { toast } from "@/lib/ui/toast";
import { Palette, sameName } from "@/lib/catalog/product-settings";
import { Variant } from "@/lib/types";

// Editor de opciones del producto (colores, tallas...) dentro del formulario de producto (migración 019).
// Los colores se agregan desde una paleta; las fotos se suben una sola vez al producto y aquí se arrastran al color.

export type VariantForm = {
  key: string; // identifica la tarjeta en pantalla
  id?: string; // existe solo si la opción ya estaba guardada
  name: string;
  color: string; // "#RRGGBB" o vacío
  images: string[];
  stock: string;
  unlimited: boolean;
  price: string; // vacío = usa el precio del producto
  active: boolean;
};

let seq = 0;
export const newVariantForm = (): VariantForm => ({
  key: `n${Date.now()}-${seq++}`,
  name: "",
  color: "",
  images: [],
  stock: "1",
  unlimited: false,
  price: "",
  active: true,
});

export const toVariantForms = (list: Variant[] | undefined): VariantForm[] =>
  (list ?? []).map((v) => ({
    key: v.id,
    id: v.id,
    name: v.name,
    color: v.color ?? "",
    images: v.images ?? [],
    stock: String(v.stock),
    unlimited: v.unlimited_stock === true,
    price: v.price == null ? "" : String(v.price),
    active: v.active !== false,
  }));

/** Devuelve un mensaje de error en español, o null si todo está bien. */
export function validateVariants(list: VariantForm[]): string | null {
  const seen = new Set<string>();
  for (const [i, v] of list.entries()) {
    const n = v.name.trim();
    if (!n) return `Escribe el nombre de la opción ${i + 1}.`;
    if (n.length > 60) return `El nombre de la opción "${n.slice(0, 20)}…" es muy largo (máximo 60).`;
    if (seen.has(n.toLowerCase())) return `Hay dos opciones llamadas "${n}".`;
    seen.add(n.toLowerCase());
    if (v.price.trim() !== "" && !(Number(v.price) >= 0)) return `El precio de "${n}" no es válido.`;
    if (!v.unlimited && !(Number.isInteger(Number(v.stock)) && Number(v.stock) >= 0)) return `El stock de "${n}" debe ser un número entero.`;
  }
  return null;
}

/** Filas listas para guardar en product_variants. */
export const toRow = (v: VariantForm, productId: string, position: number) => ({
  product_id: productId,
  name: v.name.trim(),
  color: /^#[0-9a-fA-F]{6}$/.test(v.color) ? v.color : null,
  images: v.images,
  stock: v.unlimited ? 0 : Number(v.stock),
  unlimited_stock: v.unlimited,
  price: v.price.trim() === "" ? null : Number(v.price),
  position,
  active: v.active,
});

type Props = {
  label: string;
  onLabel: (l: string) => void;
  variants: VariantForm[];
  onChange: (v: VariantForm[]) => void;
  palettes: Palette[]; // paletas de Configuración
  pool: string[]; // todas las fotos del producto (se arrastran a un color)
  onDeletePhoto: (url: string) => void; // borra la foto del producto por completo
};

const DRAG_TYPE = "application/x-crj-photo";

export default function VariantsEditor({ label, onLabel, variants, onChange, palettes, pool, onDeletePhoto }: Props) {
  const [over, setOver] = useState<string | null>(null); // tarjeta sobre la que se arrastra
  const [picking, setPicking] = useState<string | null>(null); // tarjeta con el selector de fotos abierto (táctil)

  const patch = (key: string, p: Partial<VariantForm>) => onChange(variants.map((v) => (v.key === key ? { ...v, ...p } : v)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= variants.length) return;
    const next = [...variants];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const remove = (v: VariantForm) => {
    if (!confirm(`¿Quitar la opción "${v.name || "sin nombre"}"? Se borrará al guardar el producto.`)) return;
    onChange(variants.filter((x) => x.key !== v.key));
  };

  /** Agrega todos los colores de la paleta que el producto todavía no tiene. */
  const applyPalette = (p: Palette) => {
    const fresh = p.colors.filter((c) => !variants.some((v) => sameName(v.name, c.name)));
    if (fresh.length === 0) return toast.info(`El producto ya tiene todos los colores de "${p.name}".`);
    onChange([...variants, ...fresh.map((c) => ({ ...newVariantForm(), name: c.name, color: c.hex }))]);
    toast.success(`${fresh.length === 1 ? "Se agregó 1 color" : `Se agregaron ${fresh.length} colores`} de "${p.name}"`);
  };

  const assign = (key: string, url: string) => {
    const v = variants.find((x) => x.key === key);
    if (!v || v.images.includes(url)) return;
    patch(key, { images: [...v.images, url] });
  };
  const unassign = (key: string, url: string) => {
    const v = variants.find((x) => x.key === key);
    if (v) patch(key, { images: v.images.filter((u) => u !== url) });
  };
  const makeMain = (key: string, url: string) => {
    const v = variants.find((x) => x.key === key);
    if (v) patch(key, { images: [url, ...v.images.filter((u) => u !== url)] });
  };

  const usedBy = (url: string) => variants.filter((v) => v.images.includes(url)).length;

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-white/60">
          Opciones <span className="text-white/35">(colores, tallas… opcional)</span>
        </p>
        <button
          type="button"
          onClick={() => onChange([...variants, newVariantForm()])}
          className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs uppercase tracking-widest text-white/70 transition hover:border-gold-300 hover:text-gold-200"
        >
          <Plus className="h-3.5 w-3.5" /> Un color
        </button>
      </div>

      {/* Paletas: un toque agrega todos sus colores */}
      {palettes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-white/45">Agregar una paleta de colores</p>
          <div className="flex flex-wrap gap-1.5">
            {palettes.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPalette(p)}
                disabled={p.colors.length === 0}
                title={p.colors.map((c) => c.name).join(", ")}
                className="inline-flex items-center gap-2 rounded-full border border-white/15 py-1.5 pl-2.5 pr-3 text-xs text-white/75 transition hover:border-gold-300 hover:text-gold-200 disabled:opacity-40"
              >
                <span className="flex -space-x-1">
                  {p.colors.slice(0, 5).map((c) => (
                    <span key={c.name} className="h-3.5 w-3.5 rounded-full border border-ink-900" style={{ background: c.hex }} />
                  ))}
                </span>
                {p.name} <span className="text-white/35">· {p.colors.length}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {variants.length === 0 ? (
        <p className="text-xs text-white/40">
          Sin opciones: el producto usa su propio stock y sus fotos. Elige una paleta o agrega un color si la pieza viene en varios colores o tallas.
        </p>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="text-xs text-white/50">Cómo se llama la opción</span>
            <input className="input" list="variant-labels" value={label} maxLength={20} onChange={(e) => onLabel(e.target.value)} placeholder="Color" />
            <datalist id="variant-labels">
              <option value="Color" />
              <option value="Talla" />
              <option value="Acabado" />
              <option value="Tamaño" />
            </datalist>
          </label>
          <p className="text-xs text-white/40">Con opciones, el stock del producto se ignora: manda el de cada opción.</p>

          {/* Fotos del producto: se arrastran hasta el color */}
          {pool.length > 0 ? (
            <div className="space-y-1.5 rounded-xl border border-gold-400/20 bg-gold-400/[0.04] p-2.5">
              <p className="text-xs text-white/55">
                Fotos del producto: <span className="text-gold-200">arrástralas hasta el color</span> que corresponde (o usa «Elegir fotos» en cada color).
              </p>
              <div className="flex flex-wrap gap-1.5">
                {pool.map((url) => (
                  <div
                    key={url}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TYPE, url);
                      e.dataTransfer.setData("text/plain", url);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    title="Arrástrala a un color"
                    className="group relative h-14 w-14 cursor-grab overflow-hidden rounded-lg border border-white/15 active:cursor-grabbing"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
                    {usedBy(url) > 0 && (
                      <span className="absolute bottom-0.5 left-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-gold-300 px-1 text-[9px] font-medium text-ink-950">{usedBy(url)}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => confirm("¿Borrar esta foto del producto? Se quita también de todos los colores.") && onDeletePhoto(url)}
                      aria-label="Borrar foto"
                      className="absolute right-0.5 top-0.5 rounded-full bg-ink-950/80 p-0.5 text-white/70 opacity-0 transition hover:text-rose-gold group-hover:opacity-100 focus:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-white/35">El número dorado indica en cuántos colores se usa la foto.</p>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/15 p-2.5 text-xs text-white/45">Sube las fotos del producto (arriba) y luego arrástralas al color que corresponde.</p>
          )}

          <ul className="space-y-3">
            {variants.map((v, i) => (
              <li
                key={v.key}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes(DRAG_TYPE)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    if (over !== v.key) setOver(v.key);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === v.key ? null : o));
                }}
                onDrop={(e) => {
                  const url = e.dataTransfer.getData(DRAG_TYPE);
                  setOver(null);
                  if (url) {
                    e.preventDefault();
                    assign(v.key, url);
                  }
                }}
                className={`space-y-2.5 rounded-xl border bg-white/[0.03] p-3 transition ${over === v.key ? "border-gold-300 bg-gold-400/10" : "border-white/10"} ${v.active ? "" : "opacity-60"}`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Color de muestra"
                    title="Color de muestra (opcional)"
                    value={/^#[0-9a-fA-F]{6}$/.test(v.color) ? v.color : "#cccccc"}
                    onChange={(e) => patch(v.key, { color: e.target.value })}
                    className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5"
                  />
                  <input className="input" placeholder={`Nombre (ej. ${label === "Talla" ? "Talla 7" : "Oro rosa"})`} value={v.name} maxLength={60} onChange={(e) => patch(v.key, { name: e.target.value })} />
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir" className="rounded-full p-2 text-white/50 hover:text-gold-300 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === variants.length - 1} aria-label="Bajar" className="rounded-full p-2 text-white/50 hover:text-gold-300 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => remove(v)} aria-label="Quitar opción" className="rounded-full p-2 text-white/40 hover:text-rose-gold"><Trash2 className="h-4 w-4" /></button>
                </div>
                {v.color && (
                  <button type="button" onClick={() => patch(v.key, { color: "" })} className="text-xs text-white/40 hover:text-white/70">
                    Quitar color de muestra (se mostrará solo el nombre)
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input className="input disabled:opacity-40" type="number" min={0} placeholder="Stock" value={v.unlimited ? "" : v.stock} disabled={v.unlimited} onChange={(e) => patch(v.key, { stock: e.target.value })} aria-label={`Stock de ${v.name || "la opción"}`} />
                  <input className="input" type="number" min={0} placeholder="Precio propio (opcional)" value={v.price} onChange={(e) => patch(v.key, { price: e.target.value })} aria-label={`Precio de ${v.name || "la opción"}`} />
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/65">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={v.unlimited} onChange={(e) => patch(v.key, { unlimited: e.target.checked })} className="accent-gold-300" /> Stock ilimitado
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={v.active} onChange={(e) => patch(v.key, { active: e.target.checked })} className="accent-gold-300" /> Visible en la tienda
                  </label>
                </div>

                {/* Zona de fotos de este color */}
                <div className={`rounded-lg border border-dashed p-2 ${over === v.key ? "border-gold-300" : "border-white/15"}`}>
                  {v.images.length === 0 ? (
                    <p className="flex items-center gap-2 text-xs text-white/40">
                      <GripVertical className="h-3.5 w-3.5" /> Suelta aquí las fotos de este color. Sin fotos propias se muestran las del producto.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {v.images.map((url, k) => (
                        <div key={url} className="group relative h-14 w-14 overflow-hidden rounded-lg border border-white/15">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt="" className="h-full w-full object-cover" />
                          {k === 0 && <span className="absolute left-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-gold-300 text-ink-950" title="Foto principal de este color"><Star className="h-2.5 w-2.5" /></span>}
                          <div className="absolute inset-x-0 bottom-0 flex justify-between bg-ink-950/75 opacity-0 transition group-hover:opacity-100">
                            {k > 0 ? (
                              <button type="button" onClick={() => makeMain(v.key, url)} aria-label="Hacer principal" title="Hacer principal" className="p-0.5 text-white/80 hover:text-gold-300"><Star className="h-3 w-3" /></button>
                            ) : (
                              <span />
                            )}
                            <button type="button" onClick={() => unassign(v.key, url)} aria-label="Quitar de este color" title="Quitar de este color" className="p-0.5 text-white/80 hover:text-rose-gold"><X className="h-3 w-3" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {pool.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPicking(picking === v.key ? null : v.key)}
                      className="inline-flex items-center gap-1.5 text-xs text-gold-300 hover:text-gold-200"
                    >
                      <ImagePlus className="h-3.5 w-3.5" /> {picking === v.key ? "Cerrar" : "Elegir fotos"}
                    </button>
                    {picking === v.key && (
                      <div className="flex flex-wrap gap-1.5 rounded-lg bg-black/20 p-2">
                        {pool.map((url) => {
                          const on = v.images.includes(url);
                          return (
                            <button
                              key={url}
                              type="button"
                              onClick={() => (on ? unassign(v.key, url) : assign(v.key, url))}
                              aria-pressed={on}
                              aria-label={on ? "Quitar de este color" : "Asignar a este color"}
                              className={`relative h-14 w-14 overflow-hidden rounded-lg border-2 transition ${on ? "border-gold-300" : "border-transparent opacity-80 hover:opacity-100"}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={url} alt="" className="h-full w-full object-cover" />
                              {on && (
                                <span className="absolute inset-0 grid place-items-center bg-gold-400/30">
                                  <Check className="h-5 w-5 text-white drop-shadow" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}