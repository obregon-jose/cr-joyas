"use client";

import { SiFacebook, SiInstagram, SiTiktok } from "react-icons/si";
import { WhatsAppIcon } from "@/app/icons";
import { Network, socialLink, useSiteSettings, waLink } from "@/lib/site/site-settings";

const NETWORKS: { key: Network; label: string; Icon: typeof SiInstagram }[] = [
  { key: "instagram", label: "Instagram", Icon: SiInstagram },
  { key: "facebook", label: "Facebook", Icon: SiFacebook },
  { key: "tiktok", label: "TikTok", Icon: SiTiktok },
];

// WhatsApp del desarrollador, solo dígitos y con indicativo (Colombia: 57 + número). Ej.: "573001234567".
// Mientras esté vacío, el enlace no abre WhatsApp.
const DEV_WHATSAPP = "573168960724";

export default function Footer() {
  const site = useSiteSettings();
  // Solo se muestran las redes que el admin configuró.
  const socials = NETWORKS.map((n) => ({ ...n, href: socialLink(n.key, site[n.key]) })).filter((n) => n.href);

  const devMessage = `Hola José, vi tu trabajo en el sitio de ${site.brand_name} y me gustaría recibir información sobre tus servicios.`;

  return (
    <footer className="border-t border-gold-400/10 bg-ink-950 py-12">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-6 px-6 text-sm text-white/40 lg:flex-row lg:justify-between">
        {/* Nombre y redes agrupados en móvil */}
        <div className="flex flex-col items-center gap-5 lg:contents">
          <span className="gold-text font-serif text-xl tracking-[0.3em]">{site.brand_name.toUpperCase()}</span>

          {/* Redes: debajo del nombre en móvil */}
          {socials.length > 0 && (
            <div className="flex items-center gap-3 lg:order-3">
              {socials.map(({ key, label, Icon, href }) => (
                <a
                  key={key}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="rounded-full border border-white/10 p-3 transition hover:border-gold-300 hover:text-gold-300"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Derechos y desarrollador */}
        <div className="flex flex-col items-center gap-2 text-center lg:order-2">
          <p>
            © {new Date().getFullYear()} {site.footer_text}
          </p>
          {/* Móvil: el nombre con su icono va en una línea aparte; desde sm, todo en una sola línea. */}
          <p className="flex flex-col items-center gap-1 sm:flex-row sm:gap-1.5">
            <span>Diseñado y desarrollado por</span>
            <a
              href={DEV_WHATSAPP ? waLink(DEV_WHATSAPP, devMessage) : "#"}
              target={DEV_WHATSAPP ? "_blank" : undefined}
              rel="noreferrer"
              aria-label="Escribir por WhatsApp a José Obregón"
              title="Escríbeme por WhatsApp"
              className="inline-flex items-center gap-1.5 text-gold-300 transition hover:text-gold-200"
            >
              José Obregón
              <WhatsAppIcon className="h-3.5 w-3.5" />
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}