import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CartProvider } from "@/lib/cart/cart";
import Toaster from "@/components/ui/Toaster";
import { getSiteSeo } from "@/lib/catalog/server-products";
import Christmas from "@/components/christmas/Christmas";
import LiveAlerts from "@/components/alerts/LiveAlerts";

// El título y la descripción vienen de Configuración; se actualizan solos cada minuto.
export const revalidate = 60;

// Color de la barra del navegador / pantalla de inicio en el celular.
export const viewport: Viewport = {
  themeColor: "#07060a",
};

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSiteSeo();
  const images = seo.image ? [seo.image] : undefined;
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: seo.title,
    description: seo.description,
    openGraph: { title: seo.title, description: seo.description, siteName: seo.brand, type: "website", locale: "es_CO", images },
    twitter: { card: images ? "summary_large_image" : "summary", title: seo.title, description: seo.description, images },
    verification: {
    google: "SM1h4jU_nI-Z-wSfALsiVmvB6zV0AS7jZFruE0f2MYo",
  },
  // Al "Añadir a la pantalla de inicio" se usa el logo de /public (icon-192, icon-512, apple-touch-icon).
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: { capable: true, title: seo.brand, statusBarStyle: "black-translucent" },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Inter:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="grain">
        <CartProvider>{children}</CartProvider>
        <Christmas />
        <Toaster />
        <LiveAlerts />
      </body>
    </html>
  );
}