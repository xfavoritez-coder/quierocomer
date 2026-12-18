import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { isValidRut } from "@/lib/billing/plans-config";
import { montoFacturar, pagoDelPeriodo } from "@/lib/billing/facturas-amount";
import { emitirFactura, descargarPDF, enviarPorEmail, siiAmbiente, EMISOR_INFO, rutSII } from "@/lib/simplefactura";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

type Receptor = { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; email?: string };
type Preparado = {
  restaurant: { id: string; name: string; slug: string | null; billingEmail: string | null; ownerEmail: string | null };
  receptor: Receptor;
  items: { nombre: string; cantidad: number; precioUnitarioNeto: number; descripcion?: string }[];
  montoNeto: number; iva: number; total: number; periodo: string;
  yaEmitida: { folio: number | null; tipoDTE: number | null } | null;
};

/** Reúne y valida todo lo necesario para emitir; usado por la vista previa (GET) y la emisión (POST). */
async function prepararEmision(restaurantId: string, periodo: string): Promise<{ error: string; status: number; faltan?: string[] } | Preparado> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      id: true, name: true, slug: true, plan: true, customPlanPriceNet: true, address: true,
      billingRut: true, billingCompanyName: true, billingGiro: true, billingAddress: true,
      billingCity: true, billingEmail: true,
      owner: { select: { email: true } },
    },
  });
  if (!restaurant) return { error: "Local no encontrado", status: 404 };

  const faltan: string[] = [];
  if (!restaurant.billingRut) faltan.push("RUT");
  if (!restaurant.billingCompanyName) faltan.push("razón social");
  if (!restaurant.billingGiro) faltan.push("giro");
  if (!restaurant.billingAddress && !restaurant.address) faltan.push("dirección");
  if (!restaurant.billingCity) faltan.push("comuna");
  if (faltan.length) return { error: `Faltan datos de facturación: ${faltan.join(", ")}. Edítalos en "Editar datos".`, status: 400, faltan };
  if (restaurant.billingRut && !isValidRut(restaurant.billingRut)) return { error: "El RUT de facturación no es válido.", status: 400, faltan: ["RUT"] };

  const pago = await pagoDelPeriodo(restaurantId, periodo);
  const { net: montoNeto, gross: total } = await montoFacturar(restaurant, pago);
  if (montoNeto <= 0) return { error: "El monto a facturar es $0; no hay nada que facturar.", status: 400 };

  const [year, month] = periodo.split("-");
  const mesLabel = MESES[parseInt(month, 10) - 1] ?? month;

  const yaEmitidaRow = await prisma.invoice.findFirst({
    where: { restaurantId, periodo, folio: { not: null } },
    select: { folio: true, tipoDTE: true },
  });

  return {
    restaurant: { id: restaurant.id, name: restaurant.name, slug: restaurant.slug, billingEmail: restaurant.billingEmail, ownerEmail: restaurant.owner?.email ?? null },
    receptor: {
      rut: rutSII(restaurant.billingRut!),
      razonSocial: restaurant.billingCompanyName!,
      giro: restaurant.billingGiro || "Restaurantes y similares",
      direccion: restaurant.billingAddress || restaurant.address || "Sin dirección",
      comuna: restaurant.billingCity!,
      email: restaurant.billingEmail || restaurant.owner?.email || undefined,
    },
    items: [{
      nombre: "Suscripción QuieroComer",
      cantidad: 1,
      precioUnitarioNeto: montoNeto,
      descripcion: `Servicio plataforma QuieroComer · ${mesLabel} ${year} · ${restaurant.name}`,
    }],
    montoNeto,
    iva: total - montoNeto,
    total,
    periodo,
    yaEmitida: yaEmitidaRow,
  };
}

/**
 * GET /api/admin/facturas/emitir?restaurantId=&periodo=YYYY-MM
 * Vista previa: devuelve el emisor, receptor, detalle y montos EXACTOS que se emitirán,
 * sin emitir nada. Indica si ya hay una factura emitida para ese período.
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });

  const restaurantId = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  const periodo = (req.nextUrl.searchParams.get("periodo") || "").trim();
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  if (!/^\d{4}-\d{2}$/.test(periodo)) return NextResponse.json({ error: "periodo inválido (YYYY-MM)" }, { status: 400 });

  try {
    const prep = await prepararEmision(restaurantId, periodo);
    if ("error" in prep) return NextResponse.json({ error: prep.error, faltan: prep.faltan }, { status: prep.status });
    return NextResponse.json({
      ok: true,
      emisor: EMISOR_INFO,       // { rut, razonSocial }
      receptor: prep.receptor,
      receptorRutSII: rutSII(prep.receptor.rut), // formato exacto enviado al SII (sin puntos, con guion)
      items: prep.items,
      montoNeto: prep.montoNeto,
      iva: prep.iva,
      total: prep.total,
      periodo: prep.periodo,
      tipoDTE: 33,
      ambiente: siiAmbiente(),   // 1 = producción (SII), 0 = certificación
      yaEmitida: prep.yaEmitida, // { folio, tipoDTE } | null
    });
  } catch (e) {
    console.error("[facturas/emitir][GET]", e);
    return NextResponse.json({ error: (e as Error).message || "Error al preparar la vista previa" }, { status: 500 });
  }
}

/**
 * POST /api/admin/facturas/emitir
 * Emite la Factura Electrónica (DTE 33) con SimpleFactura por el MONTO REAL a facturar.
 * Sube el PDF a Supabase, guarda el folio en Invoice y (opcional) envía por correo.
 * Bloquea doble emisión.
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
    const reenviarCorreo = body?.reenviarCorreo === true;
    if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
    if (!/^\d{4}-\d{2}$/.test(periodo)) return NextResponse.json({ error: "periodo inválido (YYYY-MM)" }, { status: 400 });

    // Reenviar el correo de una factura YA emitida (sin re-emitir).
    if (reenviarCorreo) {
      const inv = await prisma.invoice.findFirst({ where: { restaurantId, periodo, folio: { not: null } }, select: { id: true, folio: true, tipoDTE: true } });
      if (!inv?.folio) return NextResponse.json({ error: "No hay factura emitida para este período." }, { status: 404 });
      const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { billingEmail: true, owner: { select: { email: true } } } });
      const email = r?.billingEmail || r?.owner?.email || undefined;
      if (!email) return NextResponse.json({ error: "El local no tiene correo de facturación ni correo de dueño." }, { status: 400 });
      await enviarPorEmail(inv.folio, inv.tipoDTE ?? 33, email);
      await prisma.invoice.update({ where: { id: inv.id }, data: { emailSentAt: new Date() } });
      return NextResponse.json({ ok: true, reenviado: true, folio: inv.folio, email });
    }

    const prep = await prepararEmision(restaurantId, periodo);
    if ("error" in prep) return NextResponse.json({ error: prep.error, faltan: prep.faltan }, { status: prep.status });
    if (prep.yaEmitida) {
      return NextResponse.json({ error: `Ya existe una factura emitida (folio ${prep.yaEmitida.folio}) para ${periodo}.` }, { status: 409 });
    }

    const { restaurant, receptor, items, montoNeto, total } = prep;

    // Emisión del DTE 33.
    const result = await emitirFactura({ montoNeto, items, receptor });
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
      total,
      status: "EMITIDA",
      emittedAt: new Date(),
      metadata: (result.raw ?? {}) as object,
      ...(pdfUrl ? { pdfUrl } : {}),
    };
    if (existing) await prisma.invoice.update({ where: { id: existing.id }, data: invoiceData });
    else await prisma.invoice.create({ data: { restaurantId, periodo, ...invoiceData } });

    // Envío por correo al cliente (best-effort).
    let emailSent = false;
    const email = restaurant.billingEmail || restaurant.ownerEmail || undefined;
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
      total,
      pdfUrl,
      emailSent,
      ambiente: siiAmbiente(),
    });
  } catch (e) {
    console.error("[facturas/emitir]", e);
    return NextResponse.json({ error: (e as Error).message || "Error al emitir la factura" }, { status: 500 });
  }
}
