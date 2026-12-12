import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="eyebrow">Error 404</p>

      <h1 className="section-title">
        Parece que nos hemos <span className="gold-text italic">desviado</span>
      </h1>

      <p className="max-w-md text-white/55">
        No encontramos lo que buscas. Pero no te preocupes,
        siempre hay algo especial esperándote por descubrir.
      </p>

      <Link href="/#catalogo" className="btn-gold">
        Volver al inicio
      </Link>
    </main>
  );
}