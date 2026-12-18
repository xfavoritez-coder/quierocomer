import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { isValidRut } from "@/lib/billing/plans-config";
import { montoFacturar, pagoDelPeriodo } from "@/lib/billing/facturas-amount";
import { emitirFactura, descargarPDF, enviarPorEmail, siiAmbiente } from "@/lib/simplefactura";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/**
 * POST /api/admin/facturas/emitir
 * Emite una Factura Electrónica (DTE 33) con SimpleFactura para la suscripción de un
 * local en un período, por el MONTO REAL a facturar (lo pagado, o el precio con
 * descuento multisucursal — igual que muestra /admin/facturas). Sube el PDF a Supabase,
 * guarda el folio en Invoice y (opcional) envía por correo. Bloquea doble emisión.
 *
 * Body: { restaurantId, periodo: "YYYY-MM", enviarEmail?: boolean }
 */
export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });

  try {
    const body = await req.json().catch(() => ({}));
    const restaurantId = String(body?.restaurantId ?? "").trim();
    const periodo = String(body?.periodo ?? "").trim();
    const enviarEmail = body?.enviarEmail !== false; // default: sí
    if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
    if (!/^\d{4}-\d{2}$/.test(periodo)) return NextResponse.json({ error: "periodo inválido (YYYY-MM)" }, { status: 400 });

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: {
        id: true, name: true, slug: true, plan: true, customPlanPriceNet: true, address: true,
        billingRut: true, billingCompanyName: true, billingGiro: true, billingAddress: true,
        billingCity: true, billingEmail: true,
        owner: { select: { email: true } },
      },
    });
    if (!restaurant) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });

    // Datos de facturación obligatorios para una factura (DTE 33).
    const faltan: string[] = [];
    if (!restaurant.billingRut) faltan.push("RUT");
    if (!restaurant.billingCompanyName) faltan.push("razón social");
    if (!restaurant.billingGiro) faltan.push("giro");
    if (!restaurant.billingAddress && !restaurant.address) faltan.push("dirección");
    if (!restaurant.billingCity) faltan.push("comuna");
    if (faltan.length) {
      return NextResponse.json({ error: `Faltan datos de facturación: ${faltan.join(", ")}. Edítalos en "Editar datos".` }, { status: 400 });
    }
    if (restaurant.billingRut && !isValidRut(restaurant.billingRut)) {
      return NextResponse.json({ error: "El RUT de facturación no es válido." }, { status: 400 });
    }

    // Anti doble emisión: si ya hay una factura con folio para este período, no re-emitir.
    const yaEmitida = await prisma.invoice.findFirst({
      where: { restaurantId, periodo, folio: { not: null } },
      select: { folio: true, tipoDTE: true },
    });
    if (yaEmitida) {
      return NextResponse.json({ error: `Ya existe una factura emitida (folio ${yaEmitida.folio}) para ${periodo}.` }, { status: 409 });
    }

    // Monto real a facturar (neto): lo pagado si pagó, o el precio con descuento multisucursal.
    const pago = await pagoDelPeriodo(restaurantId, periodo);
    const { net: montoNeto, gross: montoGross } = await montoFacturar(restaurant, pago);
    if (montoNeto <= 0) return NextResponse.json({ error: "El monto a facturar es $0; no hay nada que facturar." }, { status: 400 });

    const [year, month] = periodo.split("-");
    const mesLabel = MESES[parseInt(month, 10) - 1] ?? month;

    // Emisión del DTE 33.
    const result = await emitirFactura({
      montoNeto,
      items: [{
        nombre: "Suscripción QuieroComer",
        cantidad: 1,
        precioUnitarioNeto: montoNeto,
        descripcion: `Servicio plataforma QuieroComer · ${mesLabel} ${year} · ${restaurant.name}`,
      }],
      receptor: {
        rut: restaurant.billingRut!,
        razonSocial: restaurant.billingCompanyName!,
        giro: restaurant.billingGiro || "Restaurantes y similares",
        direccion: restaurant.billingAddress || restaurant.address || "Sin dirección",
        comuna: restaurant.billingCity!,
        email: restaurant.billingEmail || restaurant.owner?.email || undefined,
      },
    });

    if (!result.folio) {
      return NextResponse.json({ error: "SimpleFactura no devolvió folio. Revisa que haya folios cargados.", raw: result.raw }, { status: 502 });
    }

    // PDF del DTE → Supabase (best-effort; la factura ya quedó emitida en el SII).
    let pdfUrl: string | null = null;
    try {
      const pdf = await descargarPDF(result.folio, result.tipoDTE);
      const safeSlug = (restaurant.slug || restaurant.name).toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
      const fileName = `facturas/${restaurantId}/${safeSlug}-${periodo}-f${result.folio}.pdf`;
      const { error: upErr } = await supabase.storage.from("fotos").upload(fileName, pdf, { contentType: "application/pdf", upsert: true });
      if (!upErr) pdfUrl = supabase.storage.from("fotos").getPublicUrl(fileName).data.publicUrl;
      else console.warn("[facturas/emitir] upload PDF:", upErr.message);
    } catch (e) {
      console.warn("[facturas/emitir] PDF falló:", (e as Error).message);
    }

    // Guardar/actualizar el Invoice del período con el folio emitido.
    const existing = await prisma.invoice.findFirst({ where: { restaurantId, periodo } });
    const invoiceData = {
      folio: result.folio,
      tipoDTE: result.tipoDTE,
      total: montoGross,
      status: "EMITIDA",
      emittedAt: new Date(),
      metadata: (result.raw ?? {}) as object,
      ...(pdfUrl ? { pdfUrl } : {}),
    };
    if (existing) await prisma.invoice.update({ where: { id: existing.id }, data: invoiceData });
    else await prisma.invoice.create({ data: { restaurantId, periodo, ...invoiceData } });

    // Envío por correo al cliente (best-effort).
    let emailSent = false;
    const email = restaurant.billingEmail || restaurant.owner?.email || undefined;
    if (enviarEmail && email) {
      try {
        await enviarPorEmail(result.folio, result.tipoDTE, email);
        emailSent = true;
        const inv = await prisma.invoice.findFirst({ where: { restaurantId, periodo } });
        if (inv) await prisma.invoice.update({ where: { id: inv.id }, data: { emailSentAt: new Date() } });
      } catch (e) {
        console.warn("[facturas/emitir] email falló:", (e as Error).message);
      }
    }

    return NextResponse.json({
      ok: true,
      folio: result.folio,
      tipoDTE: result.tipoDTE,
      montoNeto,
      total: montoGross,
      pdfUrl,
      emailSent,
      ambiente: siiAmbiente(), // 1 = producción (SII), 0 = certificación
    });
  } catch (e) {
    console.error("[facturas/emitir]", e);
    return NextResponse.json({ error: (e as Error).message || "Error al emitir la factura" }, { status: 500 });
  }
}
