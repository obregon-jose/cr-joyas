"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "@/lib/ui/toast";
import {
  MATERIALS_LIMIT,
  MATERIAL_MAX,
  NAME_MAX,
  PALETTES_LIMIT,
  PALETTE_COLORS_LIMIT,
  Palette,
  cleanMaterials,
  cleanPalettes,
  newPaletteId,
  saveProductSettings,
  sameName,
  useProductSettings,
} from "@/lib/catalog/product-settings";

// Secciones "Materiales" y "Paletas de colores" de Configuración (se guardan con su propio botón).
// Esto va dentro del formulario de Configuración: ninguna tecla Enter debe enviarlo.
const noSubmit = (e: React.KeyboardEvent) => e.key === "Enter" && e.preventDefault();

export default function ProductSettingsSection() {
  const { settings, loading } = useProductSettings();
  const [materials, setMaterials] = useState<string[]>([]);
  const [palettes, setPalettes] = useState<Palette[]>([]);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (loading || ready) return;
    setMaterials(settings.materials);
    setPalettes(settings.palettes);
    setReady(true);
  }, [loading, ready, settings]);

  const dirty = ready && JSON.stringify({ m: materials, p: palettes }) !== JSON.stringify({ m: settings.materials, p: settings.palettes });

  const addMaterial = (raw: string) => {
    const next = cleanMaterials([...materials, raw]);
    setMaterials(next);
    setText("");
  };

  const patchPalette = (id: string, p: Partial<Palette>) => setPalettes((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const save = async () => {
    // Una paleta sin nombre o con un color sin nombre no se puede guardar.
    for (const p of palettes) {
      if (!p.name.trim()) return toast.error("Escribe el nombre de todas las paletas.");
      if (p.colors.some((c) => !c.name.trim())) return toast.error(`Hay un color sin nombre en la paleta "${p.name}".`);
    }
    setSaving(true);
    const err = await saveProductSettings({ materials, palettes: cleanPalettes(palettes) });
    setSaving(false);
    if (err) return toast.error(err);
    setMaterials(cleanMaterials(materials));
    setPalettes(cleanPalettes(palettes));
    toast.success("Materiales y paletas guardados ✓");
  };

  if (loading || !ready) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-gold-300" />
      </div>
    );
  }

  return (
    <>
      <section className="space-y-4 rounded-3xl border border-white/10 bg-ink-900 p-6">
        <div>
          <h3 className="eyebrow">Materiales</h3>
          <p className="mt-2 text-xs text-white/35">
            La lista que aparece al crear un producto. También se agregan solos cuando escribes uno nuevo en un producto. Quitar uno de aquí no cambia los productos que ya lo usan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {materials.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 py-1.5 pl-3 pr-1.5 text-sm text-white/80">
              {m}
              <button type="button" onClick={() => setMaterials(materials.filter((x) => !sameName(x, m)))} aria-label={`Quitar ${m}`} className="rounded-full p-1 text-white/40 hover:text-rose-gold">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          {materials.length === 0 && <span className="text-sm text-white/40">Sin materiales.</span>}
        </div>
        <input
          className="input"
          value={text}
          maxLength={MATERIAL_MAX}
          disabled={materials.length >= MATERIALS_LIMIT}
          placeholder="Escribe un material nuevo y presiona Enter"
          aria-label="Material nuevo"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addMaterial(text);
            }
          }}
          onBlur={() => text.trim() && addMaterial(text)}
        />
      </section>

      <section className="space-y-4 rounded-3xl border border-white/10 bg-ink-900 p-6">
        <div>
          <h3 className="eyebrow">Paletas de colores</h3>
          <p className="mt-2 text-xs text-white/35">
            Grupos de colores listos para usar. Al elegir una paleta en un producto, todos sus colores se agregan como opciones del producto. Máximo {PALETTES_LIMIT} paletas.
          </p>
        </div>

        <ul className="space-y-4">
          {palettes.map((p) => (
            <li key={p.id} className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2">
                <input className="input !py-2.5" value={p.name} maxLength={NAME_MAX} placeholder="Nombre de la paleta (ej. Para mujer)" aria-label="Nombre de la paleta" onChange={(e) => patchPalette(p.id, { name: e.target.value })} onKeyDown={noSubmit} />
                <button
                  type="button"
                  onClick={() => confirm(`¿Eliminar la paleta "${p.name || "sin nombre"}"? Los productos que ya usan sus colores no cambian.`) && setPalettes(palettes.filter((x) => x.id !== p.id))}
                  aria-label="Eliminar paleta"
                  className="rounded-full p-2 text-white/40 hover:text-rose-gold"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <ul className="space-y-2">
                {p.colors.map((c, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Color"
                      value={/^#[0-9a-fA-F]{6}$/.test(c.hex) ? c.hex : "#cccccc"}
                      onChange={(e) => patchPalette(p.id, { colors: p.colors.map((x, k) => (k === i ? { ...x, hex: e.target.value } : x)) })}
                      className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5"
                    />
                    <input
                      className="input !py-2.5"
                      value={c.name}
                      maxLength={NAME_MAX}
                      placeholder="Nombre del color"
                      aria-label="Nombre del color"
                      onChange={(e) => patchPalette(p.id, { colors: p.colors.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })}
                      onKeyDown={noSubmit}
                    />
                    <button type="button" onClick={() => patchPalette(p.id, { colors: p.colors.filter((_, k) => k !== i) })} aria-label="Quitar color" className="rounded-full p-2 text-white/40 hover:text-rose-gold">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
                {p.colors.length === 0 && <li className="text-sm text-white/40">Sin colores.</li>}
              </ul>
              <button
                type="button"
                disabled={p.colors.length >= PALETTE_COLORS_LIMIT}
                onClick={() => patchPalette(p.id, { colors: [...p.colors, { name: "", hex: "#d4af37" }] })}
                className="btn-ghost !px-4 !py-2 !text-xs disabled:opacity-40"
              >
                <Plus className="h-4 w-4" /> Agregar color
              </button>
            </li>
          ))}
          {palettes.length === 0 && <li className="text-sm text-white/40">Sin paletas.</li>}
        </ul>

        <button
          type="button"
          disabled={palettes.length >= PALETTES_LIMIT}
          onClick={() => setPalettes([...palettes, { id: newPaletteId(), name: "", colors: [] }])}
          className="btn-ghost !px-5 !py-2.5 disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Nueva paleta
        </button>
      </section>

      <button type="button" onClick={save} disabled={saving || !dirty} className="btn-ghost w-full !justify-center disabled:opacity-50">
        {saving ? "Guardando materiales y paletas..." : dirty ? "Guardar materiales y paletas" : "Materiales y paletas guardados"}
      </button>
    </>
  );
}