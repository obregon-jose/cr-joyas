import { formatCOP } from "@/lib/format";

type Line = { name: string; price: number; qty: number };

type Customer = {
  customer_name: string;
  phone: string;
  email?: string;
  // Opcionales: vacíos cuando el cliente no activó "Ingresar datos de envío".
  city?: string;
  address?: string;
  notes?: string | null;
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** ¿El pedido trae datos de envío? (sin ellos, la entrega se coordina con el cliente) */
export const hasShipping = (c: Pick<Customer, "city" | "address">) => !!(c.address?.trim() && c.city?.trim());

function itemsBlock(items: Line[]) {
  const pieces = items.reduce((s, i) => s + i.qty, 0);
  const many = items.length > 1;
  const lines = items
    .map((i, k) => `${many ? `${k + 1}.` : "•"} ${i.name}\n   ${i.qty} × ${formatCOP(i.price)} = ${formatCOP(i.qty * i.price)}`)
    .join("\n\n");
  return { pieces, lines };
}

/** Mensaje que el cliente envía a la tienda por WhatsApp. */
export function buildOrderMessage(o: {
  number?: number | null;
  brand: string;
  customer: Customer;
  items: Line[];
  total: number;
}) {
  const { pieces, lines } = itemsBlock(o.items);
  const c = o.customer;
  const parts = [
    `*Nuevo pedido${o.number ? ` #${o.number}` : ""} · ${o.brand}*`,
    "",
    "*Cliente*",
    `Nombre: ${c.customer_name}`,
    `Teléfono: ${c.phone}`,
    ...(c.email?.trim() ? [`Correo: ${c.email.trim()}`] : []),
    ...(hasShipping(c) ? [`Ciudad: ${c.city!.trim()}`, `Dirección: ${c.address!.trim()}`] : ["Entrega: a coordinar (sin datos de envío)"]),
    "",
    `*${plural(pieces, "Pieza solicitada", "Piezas solicitadas")}* (${pieces})`,
    lines,
    "",
    `*Total: ${formatCOP(o.total)}*`,
    ...(c.notes?.trim() ? ["", `*Notas:* ${c.notes.trim()}`] : []),
    "",
    "Quedo atento(a) para confirmar el pago y el envío. ¡Gracias!",
  ];
  return parts.join("\n");
}

/** Mensaje que la tienda envía al cliente desde el admin. */
export function buildCustomerMessage(o: {
  number?: number | null;
  brand: string;
  customer: Customer;
  items: Line[];
  total: number;
}) {
  const { pieces, lines } = itemsBlock(o.items);
  const first = o.customer.customer_name.trim().split(/\s+/)[0] || "";
  const ship = hasShipping(o.customer);
  return [
    `Hola${first ? ` ${first}` : ""}, te escribimos de ${o.brand} por tu pedido${o.number ? ` #${o.number}` : ""}.`,
    "",
    `*${plural(pieces, "Pieza", "Piezas")}* (${pieces})`,
    lines,
    "",
    `*Total: ${formatCOP(o.total)}*`,
    "",
    ...(ship ? [`Envío a: ${o.customer.address!.trim()}, ${o.customer.city!.trim()}`, ""] : []),
    ship
      ? "¿Confirmamos estos datos para coordinar el pago y el envío?"
      : "¿Cómo prefieres coordinar el pago y la entrega de tu pedido?",
  ].join("\n");
}

/** Mensaje de seguimiento según el estado del pedido (pagado / enviado). Para otros estados se usa buildCustomerMessage. */
export function buildStatusMessage(o: { status: "pagado" | "enviado"; number?: number | null; brand: string; customer: Customer }) {
  const first = o.customer.customer_name.trim().split(/\s+/)[0] || "";
  const ref = o.number ? ` #${o.number}` : "";
  const hi = `¡Hola${first ? ` ${first}` : ""}! Te escribimos de ${o.brand} sobre tu pedido${ref}.`;
  return o.status === "pagado"
    ? [hi, "", "Confirmamos tu pago. 💛 Ya estamos preparando tu pieza y te avisaremos apenas salga el envío.", "", "¡Gracias por tu compra!"].join("\n")
    : [hi, "", "Tu pedido ya va en camino. 📦 Cuando lo recibas, cuéntanos si todo llegó perfecto.", "", "¡Gracias por confiar en nosotros!"].join("\n");
}

/** Mensaje de agradecimiento con el enlace para reseñar (se envía desde el admin cuando el pedido ya está pagado). */
export function buildReviewMessage(o: { number?: number | null; brand: string; customer: Customer; link: string }) {
  const first = o.customer.customer_name.trim().split(/\s+/)[0] || "";
  return [
    `¡Hola${first ? ` ${first}` : ""}! Gracias por tu compra en ${o.brand}${o.number ? ` (pedido #${o.number})` : ""}. 💛`,
    "",
    "Nos encantaría saber qué te pareció tu pieza. Te invitamos a reseñar nuestro producto, solo te tomará un minuto:",
    o.link,
    "",
    o.number ? `Cuando te lo pida, escribe el número de pedido #${o.number} y el teléfono con el que compraste.` : "Cuando te lo pida, escribe tu número de pedido y el teléfono con el que compraste.",
    "",
    "¡Gracias por confiar en nosotros!",
  ].join("\n");
}

/** Teléfono colombiano de 10 dígitos (3xx...) → con indicativo 57. Otros números se respetan. */
export function phoneToWa(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 && digits.startsWith("3") ? `57${digits}` : digits;
}