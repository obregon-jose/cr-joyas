"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { MATERIAL_MAX, sameName } from "@/lib/catalog/product-settings";

type Props = {
  options: string[]; // materiales de Configuración
  value: string[]; // materiales elegidos para este producto
  onChange: (next: string[]) => void;
  /** Se llama cuando se escribe uno que no estaba en la lista (al guardar el producto se agrega a Configuración). */
  onCreate: (name: string) => void;
};

/** Selector de materiales: lista para marcar y un campo para escribir uno nuevo (Enter o coma). */
export default function MaterialPicker({ options, value, onChange, onCreate }: Props) {
  const [text, setText] = useState("");
  const has = (m: string) => value.some((v) => sameName(v, m));
  const toggle = (m: string) => onChange(has(m) ? value.filter((v) => !sameName(v, m)) : [...value, m]);
  // Elegidos que no están en la lista (nuevos o de productos anteriores)
  const extras = value.filter((v) => !options.some((o) => sameName(o, v)));

  /** Agrega uno o varios materiales de una vez (por la coma), sin pisar los anteriores. */
  const add = (raws: string[]) => {
    let next = [...value];
    for (const raw of raws) {
      const v = raw.replace(/\s+/g, " ").trim().slice(0, MATERIAL_MAX);
      if (!v) continue;
      const existing = options.find((o) => sameName(o, v));
      if (existing) {
        if (!next.some((n) => sameName(n, existing))) next.push(existing);
      } else if (!next.some((n) => sameName(n, v))) {
        next.push(v);
        onCreate(v);
      }
    }
    if (next.length !== value.length) onChange(next);
    setText("");
  };

  const chip = (on: boolean, dashed = false) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${
      on ? "border-gold-300 bg-gold-300/15 text-gold-200" : "border-white/15 text-white/60 hover:border-gold-300/60 hover:text-white"
    } ${dashed ? "border-dashed" : ""}`;

  return (
    <div className="space-y-2.5 rounded-2xl border border-white/10 p-3">
      <p className="text-sm text-white/60">
        Material <span className="text-white/35">(puedes elegir varios)</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((m) => (
          <button key={m} type="button" onClick={() => toggle(m)} aria-pressed={has(m)} className={chip(has(m))}>
            {has(m) && <Check className="h-3 w-3" />} {m}
          </button>
        ))}
        {extras.map((m) => (
          <button key={m} type="button" onClick={() => toggle(m)} aria-pressed title="Nuevo: se guardará en la lista al guardar el producto" className={chip(true, true)}>
            {m} <X className="h-3 w-3" />
          </button>
        ))}
        {options.length === 0 && extras.length === 0 && <span className="text-xs text-white/35">Aún no hay materiales. Escribe el primero abajo.</span>}
      </div>
      <input
        className="input"
        value={text}
        maxLength={MATERIAL_MAX}
        placeholder="Escribe un material nuevo y presiona Enter"
        aria-label="Material nuevo"
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) add(v.split(","));
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add([text]);
          }
        }}
        onBlur={() => add([text])}
      />
    </div>
  );
}