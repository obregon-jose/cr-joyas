"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/ui/toast";
import { supabase } from "@/lib/supabase";

// Solo se aceptan rutas internas del panel: evita redirigir a otro sitio con ?next=
const safeNext = (raw: string | null) => (raw && raw.startsWith("/dashboard/admin") && !raw.startsWith("//") ? raw : "/dashboard/admin");

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [checking, setChecking] = useState(true);

  const go = () => window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));

  // Si ya hay sesión, no tiene sentido pedir la contraseña otra vez.
  useEffect(() => {
    setExpired(new URLSearchParams(window.location.search).get("expired") === "1");
    if (!supabase) {
      setChecking(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) go();
      else setChecking(false);
    });
  }, []);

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

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gold-300" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const { error } = await supabase!.auth.signInWithPassword({ email, password });
          if (error) {
            setBusy(false);
            return toast.error("Credenciales incorrectas");
          }
          go();
        }}
        className="w-full max-w-sm space-y-4 rounded-3xl border border-gold-400/20 bg-ink-900 p-8"
      >
        <h1 className="gold-text text-center font-serif text-3xl tracking-[0.2em]">CR JOYAS</h1>
        {expired && <p className="rounded-xl border border-gold-400/30 bg-gold-400/10 px-3 py-2 text-center text-xs text-gold-200">Tu sesión expiró. Inicia sesión de nuevo.</p>}
        <input className="input" type="email" placeholder="Correo" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="input" type="password" placeholder="Contraseña" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button disabled={busy} className="btn-gold w-full disabled:opacity-50">{busy ? "Entrando..." : "Iniciar sesión"}</button>
        <a href="/" className="block text-center text-xs text-white/40 hover:text-white/70">Volver a la tienda</a>
      </form>
    </div>
  );
}