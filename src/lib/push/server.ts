import { createClient, SupabaseClient } from "@supabase/supabase-js";
import * as webpushModule from "web-push";

// web-push es un módulo CommonJS: según cómo lo empaquete Next, la librería llega en `.default` o directamente.
// Esto funciona en ambos casos (con `import webpush from` fallaba con "undefined").
const webpush = ((webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule) as typeof webpushModule;

/** Cliente con permisos de servidor. NUNCA importar desde componentes del navegador. */
export function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

let configured = false;

/** Devuelve null si todo está bien, o el motivo por el que no se puede enviar. */
export function pushConfigError(): string | null {
  const pub = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim().replace(/^["']|["']$/g, "");
  const priv = (process.env.VAPID_PRIVATE_KEY ?? "").trim().replace(/^["']|["']$/g, "");
  if (!pub || !priv) return "Faltan NEXT_PUBLIC_VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY en el servidor (¿reiniciaste el servidor?)";
  if (!configured) {
    let subject = (process.env.VAPID_SUBJECT ?? "").trim().replace(/^["']|["']$/g, "");
    if (!subject) subject = "mailto:admin@example.com";
    else if (!/^(mailto:|https?:\/\/)/i.test(subject) && subject.includes("@")) subject = `mailto:${subject}`;
    try {
      webpush.setVapidDetails(subject, pub, priv);
    } catch (e) {
      return `Llaves de notificaciones no válidas: ${(e as Error).message}`;
    }
    configured = true;
  }
  return null;
}

export type Payload = { title: string; body: string; url?: string; tag?: string };
type DeviceRow = { id: string; endpoint: string | null; p256dh: string | null; auth: string | null };

/** Envía a una lista de dispositivos. Quita las suscripciones que el navegador ya dio de baja. */
export async function sendToDevices(sb: SupabaseClient, devices: DeviceRow[], payload: Payload) {
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  const errors: { status?: number; detail: string }[] = [];
  await Promise.all(
    devices.map(async (d) => {
      if (!d.endpoint || !d.p256dh || !d.auth) return;
      try {
        await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(payload), {
          TTL: 60 * 60 * 24, // si el dispositivo está apagado, se entrega al volver (hasta 24 h)
          urgency: "high",
        });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        const body = (e as { body?: string }).body;
        errors.push({ status: code, detail: String(body || (e as Error).message || "error desconocido").slice(0, 200) });
        if (code === 404 || code === 410) dead.push(d.id);
      }
    })
  );
  if (dead.length) {
    await sb.from("push_devices").update({ endpoint: null, p256dh: null, auth: null }).in("id", dead);
  }
  return { sent, failed, removed: dead.length, errors };
}

/** Dispositivos autorizados por el root, de cuentas activas. */
export async function targetDevices(sb: SupabaseClient): Promise<DeviceRow[]> {
  const [{ data: devs }, { data: admins }] = await Promise.all([
    sb.from("push_devices").select("id,user_id,endpoint,p256dh,auth").eq("enabled", true).not("endpoint", "is", null),
    sb.from("admins").select("user_id").eq("active", true),
  ]);
  const active = new Set((admins ?? []).map((a: { user_id: string }) => a.user_id));
  return ((devs ?? []) as (DeviceRow & { user_id: string })[]).filter((d) => active.has(d.user_id));
}