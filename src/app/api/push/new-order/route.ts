import { NextRequest, NextResponse } from "next/server";
import { pushConfigError, sendToDevices, serviceClient, targetDevices } from "@/lib/push/server";

export const runtime = "nodejs";

// El sitio llama aquí justo después de crear un pedido. Solo avisa de pedidos que existen, son recientes y
// aún no se han avisado (push_sent_at), así que repetir la llamada no genera notificaciones de más.
export async function POST(req: NextRequest) {
  const sb = serviceClient();
  const cfgError = sb ? pushConfigError() : "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor";
  if (!sb || cfgError) return NextResponse.json({ ok: false, skipped: "push no configurado", detail: cfgError }, { status: 200 });

  let n = 0;
  try {
    n = Number((await req.json())?.order_number);
  } catch {
    /* sin cuerpo */
  }
  if (!Number.isInteger(n) || n <= 0) return NextResponse.json({ error: "Pedido no válido" }, { status: 400 });

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: order } = await sb
    .from("orders")
    .update({ push_sent_at: new Date().toISOString() })
    .eq("order_number", n)
    .is("push_sent_at", null)
    .gte("created_at", since)
    .select("order_number,customer_name,total")
    .maybeSingle();
  if (!order) return NextResponse.json({ ok: true, skipped: "ya avisado o no existe" });

  const devices = await targetDevices(sb);
  const total = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(order.total));
  const result = await sendToDevices(sb, devices, {
    title: `Nuevo pedido #${order.order_number}`,
    body: `${order.customer_name} · ${total}`,
    url: "/dashboard/admin?tab=orders",
    tag: `pedido-${order.order_number}`,
  });
  return NextResponse.json({ ok: true, devices: devices.length, ...result });
}