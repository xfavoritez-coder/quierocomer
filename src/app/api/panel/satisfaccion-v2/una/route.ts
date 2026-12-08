import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { puedeTodas } from "../../reportes-v2/sucursales";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { normEmail } from "../../clientes-v2/datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/panel/satisfaccion-v2/una?id=<respuesta> — una valoración con el detalle completo de su pedido
 * (productos con opciones y precio, totales, pago, entrega y datos del cliente). SOLO LECTURA.
 * La usa el panel de la valoración (Inicio › Últimas valoraciones y Clientes › Satisfacción), sin cambiar de página
 * ni de sucursal.
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || "";
  const s = id ? await prisma.ecommerceSurveyResponse.findUnique({ where: { id } }) : null;
  if (!s) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  if (!(await puedeTodas(req, [s.restaurantId]))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const [r, o] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: s.restaurantId }, select: { name: true, ecommerceStoreConfig: true, cartaAccentColor: true } }),
    s.orderId ? prisma.onlineOrder.findUnique({
      where: { id: s.orderId },
      select: { id: true, orderNumber: true, items: true, total: true, deliveryFee: true, discount: true, couponCode: true, paymentMethod: true, paymentStatus: true,
        orderType: true, deliveryAddress: true, customerName: true, customerPhone: true, customerEmail: true, notes: true, status: true, createdAt: true },
    }) : null,
  ]);
  const cfg = parseStoreConfig(r?.ecommerceStoreConfig, { accent: r?.cartaAccentColor });
  const ratings = (s.ratings && typeof s.ratings === "object" ? s.ratings : {}) as Record<string, { t?: string; v?: number }>;
  const notas = Object.entries(ratings).map(([qid, val]) => {
    const v = Math.round(Number(val?.v));
    return { id: qid, texto: cfg.survey.questions.find((q) => q.id === qid)?.text || (typeof val?.t === "string" ? val.t : qid), v: v >= 1 && v <= 5 ? v : null };
  });
  const vs = notas.map((n) => n.v).filter((v): v is number => v != null);
  const prom = vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;

  const items = (Array.isArray(o?.items) ? (o!.items as Record<string, unknown>[]) : []).map((it) => {
    const qty = Number(it.quantity ?? it.qty ?? 1) || 1;
    const unit = Number(it.unitTotal ?? it.unit_price ?? it.unitPrice ?? it.price ?? 0) || 0;
    const ops = Array.isArray(it.selectedOptions) && it.selectedOptions.length ? it.selectedOptions : Array.isArray(it.options) ? it.options : [];
    const opciones = (ops as unknown[]).map((x) => (typeof x === "string" ? x : String((x as Record<string, unknown>)?.name ?? (x as Record<string, unknown>)?.label ?? ""))).filter(Boolean);
    return { nombre: String(it.name ?? it.dishName ?? it.productName ?? "").trim(), qty, total: unit * qty, opciones, nota: typeof it.comment === "string" ? it.comment : typeof it.note === "string" ? it.note : null };
  }).filter((x) => x.nombre);
  const sucursal = cfg.branchName || r?.name || "";
  const email = o?.customerEmail ? normEmail(o.customerEmail) : null;

  return NextResponse.json({
    id: s.id, nombre: s.customerName || o?.customerName || (email ? email.split("@")[0] : "Cliente"), nota: prom ? Math.round(prom) : null, promedio: prom,
    comentario: s.comment || null, fecha: s.createdAt.toISOString(), sucursal, notas,
    pedido: o ? { id: o.id, numero: o.orderNumber, items: items.slice(0, 4).map((i) => `${i.qty} ${i.nombre}`).join(", "), tipo: o.deliveryAddress ? "Delivery" : "Retiro" } : null,
    // Ficha del cliente: por su correo (la ficha la busca con «e_<correo>»), en la sucursal de la valoración.
    email: o?.customerEmail || null, clienteId: email ? `e_${email}` : null, restaurantId: s.restaurantId,
    detalle: o ? {
      items, total: o.total, envio: o.deliveryFee, descuento: o.discount, cupon: o.couponCode, pago: o.paymentMethod, pagado: o.paymentStatus === "paid",
      tipo: o.deliveryAddress ? "Delivery" : /dine/i.test(o.orderType) ? "En el local" : "Retiro", direccion: o.deliveryAddress, telefono: o.customerPhone,
      notas: o.notes, estado: o.status, fecha: o.createdAt.toISOString(),
    } : null,
  });
}
