"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Ajustes de producto: materiales y paletas de colores. Viven en site_settings.product_settings (migración 029).

export type PaletteColor = { name: string; hex: string };
export type Palette = { id: string; name: string; colors: PaletteColor[] };
export type ProductSettings = { materials: string[]; palettes: Palette[] };

export const MATERIAL_MAX = 40;
export const MATERIALS_LIMIT = 100;
export const PALETTES_LIMIT = 20;
export const PALETTE_COLORS_LIMIT = 40;
export const NAME_MAX = 40;

const c = (name: string, hex: string): PaletteColor => ({ name, hex });
const GOLD = c("Dorado", "#D4AF37");
const SILVER = c("Plateado", "#C0C0C0");
const ROSE = c("Oro rosa", "#E8B4A0");
const CHAMP = c("Champagne", "#F7E7CE");

export const DEFAULT_PRODUCT_SETTINGS: ProductSettings = {
  materials: ["Oro 18k", "Oro blanco 18k", "Oro rosa 18k", "Plata 925", "Diamante", "Esmeralda", "Zafiro", "Perla"],
  palettes: [
    {
      id: "todos",
      name: "Todos los colores",
      colors: [GOLD, SILVER, ROSE, c("Oro blanco", "#E5E4E2"), CHAMP, c("Negro", "#111111"), c("Blanco", "#F8F8F8"), c("Rojo", "#C0262D"), c("Azul", "#2455A4"), c("Verde esmeralda", "#1F8A5B"), c("Rosado", "#F2A7C3"), c("Morado", "#7B4BA8")],
    },
    { id: "mujer", name: "Para mujer", colors: [ROSE, GOLD, SILVER, c("Rosado", "#F2A7C3"), CHAMP, c("Blanco", "#F8F8F8")] },
    { id: "hombre", name: "Para hombre", colors: [c("Negro", "#111111"), SILVER, GOLD, c("Azul", "#2455A4"), c("Gris", "#6B6F76")] },
  ],
};

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
export const sameName = (a: string, b: string) => norm(a).toLowerCase() === norm(b).toLowerCase();

/** Limpia una lista de materiales: sin vacíos ni repetidos (sin importar mayúsculas) y con límites. */
export function cleanMaterials(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== "string") continue;
    const v = norm(x).slice(0, MATERIAL_MAX);
    if (v && !out.some((o) => sameName(o, v))) out.push(v);
  }
  return out.slice(0, MATERIALS_LIMIT);
}

let seq = 0;
export const newPaletteId = () => `p${Date.now().toString(36)}${seq++}`;

export function cleanPalettes(list: unknown): Palette[] {
  if (!Array.isArray(list)) return [];
  const out: Palette[] = [];
  for (const x of list) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const name = typeof r.name === "string" ? norm(r.name).slice(0, NAME_MAX) : "";
    if (!name) continue;
    const colors: PaletteColor[] = [];
    for (const k of Array.isArray(r.colors) ? r.colors : []) {
      if (!k || typeof k !== "object") continue;
      const kr = k as Record<string, unknown>;
      const cn = typeof kr.name === "string" ? norm(kr.name).slice(0, NAME_MAX) : "";
      const hex = typeof kr.hex === "string" && /^#[0-9a-fA-F]{6}$/.test(kr.hex) ? kr.hex : "#cccccc";
      if (cn && !colors.some((o) => sameName(o.name, cn))) colors.push({ name: cn, hex });
    }
    out.push({ id: typeof r.id === "string" && r.id ? r.id : newPaletteId(), name, colors: colors.slice(0, PALETTE_COLORS_LIMIT) });
  }
  return out.slice(0, PALETTES_LIMIT);
}

/** Lo guardado manda (aunque quede vacío); lo que nunca se guardó usa los valores iniciales. */
function merge(stored: unknown): ProductSettings {
  const raw = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  return {
    materials: Array.isArray(raw.materials) ? cleanMaterials(raw.materials) : DEFAULT_PRODUCT_SETTINGS.materials,
    palettes: Array.isArray(raw.palettes) ? cleanPalettes(raw.palettes) : DEFAULT_PRODUCT_SETTINGS.palettes,
  };
}

let cache: ProductSettings | null = null;
let inflight: Promise<ProductSettings> | null = null;
const listeners = new Set<(s: ProductSettings) => void>();

export async function loadProductSettings(force = false): Promise<ProductSettings> {
  if (!force && cache) return cache;
  if (!force && inflight) return inflight;
  inflight = (async () => {
    let result = DEFAULT_PRODUCT_SETTINGS;
    if (supabase) {
      const { data, error } = await supabase.from("site_settings").select("product_settings").eq("id", 1).maybeSingle();
      if (!error && data) result = merge((data as { product_settings?: unknown }).product_settings);
    }
    cache = result;
    inflight = null;
    listeners.forEach((fn) => fn(result));
    return result;
  })();
  return inflight;
}

/** Guarda los ajustes de producto. Devuelve el mensaje de error o null si salió bien. */
export async function saveProductSettings(next: ProductSettings): Promise<string | null> {
  if (!supabase) return "Sin conexión con Supabase";
  const clean: ProductSettings = { materials: cleanMaterials(next.materials), palettes: cleanPalettes(next.palettes) };
  let { data, error } = await supabase.from("site_settings").update({ product_settings: clean }).eq("id", 1).select("id");
  if (!error && (!data || data.length === 0)) {
    // La fila de configuración aún no existe: se crea (el resto del sitio usa sus valores por defecto).
    ({ error } = await supabase.from("site_settings").upsert({ id: 1, data: {}, product_settings: clean }));
    data = [];
  }
  if (error) {
    return /product_settings|column|schema/i.test(error.message) ? "Falta ejecutar la migración 029 en Supabase." : error.message;
  }
  cache = clean;
  listeners.forEach((fn) => fn(clean));
  return null;
}

export function useProductSettings() {
  const [settings, setSettings] = useState<ProductSettings>(cache ?? DEFAULT_PRODUCT_SETTINGS);
  const [loading, setLoading] = useState(!cache);
  useEffect(() => {
    let alive = true;
    loadProductSettings().then((s) => {
      if (alive) {
        setSettings(s);
        setLoading(false);
      }
    });
    listeners.add(setSettings);
    return () => {
      alive = false;
      listeners.delete(setSettings);
    };
  }, []);
  return { settings, loading, reload: () => loadProductSettings(true) };
}

/** "Oro 18k · Diamante" → ["Oro 18k", "Diamante"] (separa por · , ;). */
export const splitMaterial = (raw: string): string[] => {
  const out: string[] = [];
  for (const t of (raw ?? "").split(/\s*[·,;]\s*/)) {
    const v = norm(t);
    if (v && !out.some((o) => sameName(o, v))) out.push(v);
  }
  return out;
};
export const joinMaterial = (list: string[]) => list.join(" · ");