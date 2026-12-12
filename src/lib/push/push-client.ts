import { supabase } from "@/lib/supabase";
import { getDeviceId } from "@/lib/device";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushSupport = "ok" | "unsupported" | "no-key";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (!VAPID) return "no-key";
  return "ok";
}

/** Nombre legible del dispositivo, p. ej. "Chrome · Android". */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Dispositivo";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${br} · ${os}`;
}

function keyToBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
}

/** Registra este dispositivo en la cuenta (sin pedir permisos). Devuelve si el root ya lo autorizó. */
export async function registerDevice(sub?: PushSubscription | null): Promise<{ enabled: boolean } | null> {
  if (!supabase) return null;
  const json = sub?.toJSON();
  const { data, error } = await supabase.rpc("register_push_device", {
    p_device: getDeviceId(),
    p_label: deviceLabel(),
    p_endpoint: json?.endpoint ?? null,
    p_p256dh: json?.keys?.p256dh ?? null,
    p_auth: json?.keys?.auth ?? null,
  });
  if (error || !data) return null;
  return { enabled: Boolean((data as { enabled?: boolean }).enabled) };
}

/** Suscripción actual de este navegador, si ya existe. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "ok") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Pide permiso y suscribe este dispositivo. Debe llamarse desde un clic de la persona. */
export async function enablePush(): Promise<{ ok: true; enabled: boolean } | { ok: false; reason: "denied" | "unsupported" | "no-key" | "failed" }> {
  const s = pushSupport();
  if (s !== "ok") return { ok: false, reason: s };
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, reason: "denied" };
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID) as BufferSource }));
    const res = await registerDevice(sub);
    if (!res) return { ok: false, reason: "failed" };
    return { ok: true, enabled: res.enabled };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Al iniciar sesión: ata el identificador de este dispositivo a la cuenta y, si ya había permiso, renueva la suscripción. */
export async function syncDeviceOnLogin() {
  try {
    if (pushSupport() === "ok" && Notification.permission === "granted") {
      const reg = await registration();
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID) as BufferSource });
      await registerDevice(sub);
    } else {
      await registerDevice(null);
    }
  } catch {
    /* sin push: las alertas dentro del sitio siguen funcionando */
  }
}