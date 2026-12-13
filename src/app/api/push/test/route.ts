import { NextRequest, NextResponse } from "next/server";
import { pushConfigError, sendToDevices, serviceClient } from "@/lib/push/server";

export const runtime = "nodejs";

// Prueba de notificación a un dispositivo. Solo el root. Responde siempre con un mensaje claro si algo falla.
export async function POST(req: NextRequest) {
  try {
    const sb = serviceClient();
    if (!sb) return NextResponse.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor (agrégala y reinicia/redespliega)." }, { status: 500 });
    const cfg = pushConfigError();
    if (cfg) return NextResponse.json({ error: cfg }, { status: 500 });

    const token = req.headers.get("authorization")?.replace("Bearer ", "");
    if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const { data: u, error } = await sb.auth.getUser(token);
    if (error || !u.user) return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
    const { data: me } = await sb.from("admins").select("role,active").eq("user_id", u.user.id).maybeSingle();
    if (!me || !me.active || me.role !== "root") return NextResponse.json({ error: "Solo el root" }, { status: 403 });

    let id = "";
    try {
      id = String((await req.json())?.id ?? "");
    } catch {
      /* sin cuerpo */
    }
    const { data: dev } = await sb.from("push_devices").select("id,endpoint,p256dh,auth").eq("id", id).maybeSingle();
    if (!dev) return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
    if (!dev.endpoint) return NextResponse.json({ error: "Ese dispositivo aún no activó las notificaciones" }, { status: 409 });

    const r = await sendToDevices(sb, [dev], { title: "Notificación de prueba", body: "Si ves esto, este dispositivo recibirá los pedidos nuevos. ✅", url: "/dashboard/admin?tab=orders", tag: "prueba" });
    if (r.sent > 0) return NextResponse.json({ ok: true, ...r });

    const e = r.errors[0];
    const msg =
      e?.status === 401 || e?.status === 403
        ? "El servicio de notificaciones rechazó las llaves: este dispositivo se activó con otra llave pública. Quítalo de la lista y vuelve a activarlo."
        : e?.status === 404 || e?.status === 410
          ? "La suscripción de este dispositivo ya no existe. Vuelve a activarlo en ese dispositivo."
          : `No se pudo enviar${e ? ` (${e.status ?? "sin código"}): ${e.detail}` : ""}`;
    return NextResponse.json({ ok: false, error: msg, ...r }, { status: 502 });
  } catch (e) {
    return NextResponse.json({ error: `Error del servidor: ${(e as Error).message}` }, { status: 500 });
  }
}