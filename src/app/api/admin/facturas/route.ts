import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { sendAdminEmail, facturaEmailHtml } from "@/lib/email/sendAdminEmail";
import { grossOf, type PlanKey } from "@/lib/billing/plans-central";
import { planNetAmount, isValidRut, formatRut } from "@/lib/billing/plans-config";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { pctMultisucursal } from "@/lib/billing/multisucursal";
import { comunaDe } from "@/lib/communeUtils";

function getCurrentPeriodo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Lo que paga hoy al mes el local, igual que el dashboard /admin: el total real de
 * la suscripción (módulos + add-ons − descuentos − bonos, o billingCustomPrice) vía
 * calculateMonthlyTotal; solo si no tiene ítems cae al precio de lista del plan
 * (customPlanPriceNet, o la tarifa del plan).
 */
async function montoFor(r: { id: string; plan: string; customPlanPriceNet: number | null }): Promise<{ net: number; gross: number }> {
  try {
    const t = await calculateMonthlyTotal(r.id);
    if (t.items.length) return { net: t.totalNet, gross: t.totalGross };
  } catch { /* se usa el plan antiguo */ }
  const net = r.customPlanPriceNet ?? planNetAmount(r.plan as PlanKey);
  return { net, gross: grossOf(net) };
}

/**
 * Monto a facturar del período: si ya pagó, lo que EFECTIVAMENTE pagó (ya trae el
 * descuento multisucursal y ajustes del día del cobro); si está pendiente, el precio
 * de hoy (montoFor) con el descuento multisucursal vigente aplicado.
 */
async function montoFacturar(
  r: { id: string; plan: string; customPlanPriceNet: number | null },
  pago: { monto: number | null; montoNet: number | null } | null,
): Promise<{ net: number; gross: number; fullNet: number; fullGross: number }> {
  // Precio "lleno": ya incluye billingDiscount/bonos/custom, pero NO el descuento multisucursal.
  const base = await montoFor(r);
  if (pago && pago.monto != null) {
    return { gross: pago.monto, net: pago.montoNet ?? Math.round(pago.monto / 1.19), fullNet: base.net, fullGross: base.gross };
  }
  let pct = 0;
  try { pct = (await pctMultisucursal([r.id])).pct; } catch { /* sin descuento si falla */ }
  const net = Math.round(base.net * (1 - pct / 100));
  return { net, gross: grossOf(net), fullNet: base.net, fullGross: base.gross };
}

/**
 * GET /api/admin/facturas?periodo=2026-10
 * Returns all active restaurants with invoice status for that period.
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const periodo = req.nextUrl.searchParams.get("periodo") || getCurrentPeriodo();

  // Locales que deben recibir factura: activos y de pago, por plan O por ítems de
  // suscripción (el campo `plan` es legado: muchos quedan en FREE pero pagan por
  // módulos/add-ons). No filtramos por plan aquí; el monto lo decide montoFor y más
  // abajo dejamos fuera los que dan $0. Se excluyen demo, internos y exentos.
  const restaurants = await prisma.restaurant.findMany({
    where: {
      subscriptionStatus: "ACTIVE",
      billingExempt: false,
      ownerId: { not: null },
      isDemo: false,
      isInternal: false,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      billingRut: true,
      billingCompanyName: true,
      billingGiro: true,
      billingAddress: true,
      billingCity: true,
      billingEmail: true,
      billingContactName: true,
      billingPhone: true,
      plan: true,
      customPlanPriceNet: true,
      currentPeriodEnd: true,
      commune: true,
      address: true,
      ecommerceStoreConfig: true,
      owner: { select: { name: true, email: true } },
      invoices: {
        where: { periodo },
        select: { id: true, pdfUrl: true, emittedAt: true, emailSentAt: true },
        take: 1,
      },
    },
    orderBy: { name: "asc" },
  });

  // ¿Pagó el local en ESTE período? Pagos online (payment_received) y manuales
  // (manual_payment) registrados en PanelActivity dentro del mes del período.
  const [py, pm] = periodo.split("-").map(Number);
  const periodStart = new Date(`${periodo}-01T00:00:00-03:00`);
  const nextY = pm === 12 ? py + 1 : py;
  const nextM = pm === 12 ? 1 : pm + 1;
  const periodEnd = new Date(`${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00-03:00`);
  const pagosLog = await prisma.panelActivity.findMany({
    where: {
      restaurantId: { in: restaurants.map(r => r.id) },
      action: { in: ["payment_received", "manual_payment"] },
      createdAt: { gte: periodStart, lt: periodEnd },
    },
    select: { restaurantId: true, action: true, details: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const pagoMap = new Map<string, { at: string; monto: number | null; montoNet: number | null; method: string | null }>();
  for (const p of pagosLog) {
    if (pagoMap.has(p.restaurantId)) continue; // el más reciente (orderBy desc)
    const d = (p.details || {}) as Record<string, unknown>;
    const monto = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
    const montoNet = Number(d.amountNet ?? NaN);
    // Medio de pago: el label del método (ej. "Pago online", "Transferencia"); si falta,
    // genérico según el tipo de pago. NO usamos `plan` (eso es la mensualidad, no el medio).
    const metodo = (d.methodLabel || d.method) as string | undefined;
    pagoMap.set(p.restaurantId, {
      at: p.createdAt.toISOString(),
      monto: Number.isFinite(monto) ? Math.round(monto) : null,
      montoNet: Number.isFinite(montoNet) ? Math.round(montoNet) : (Number.isFinite(monto) ? Math.round(monto / 1.19) : null),
      method: metodo || (p.action === "manual_payment" ? "Manual" : "Pago online"),
    });
  }

  const result = await Promise.all(restaurants.map(async r => {
    const pago = pagoMap.get(r.id) ?? null;
    const { net: amountNet, gross: amountGross, fullNet, fullGross } = await montoFacturar(r, pago);
    // Descuento multisucursal = precio lleno − monto a facturar (≥0). El % es el efectivo sobre el lleno.
    const multiDescNet = Math.max(0, fullNet - amountNet);
    const multiDescGross = Math.max(0, fullGross - amountGross);
    const multiPct = fullGross > 0 ? Math.round((multiDescGross / fullGross) * 100) : 0;
    const invoice = r.invoices[0] ?? null;
    // Badge: el campo `plan` es legado y queda en FREE aunque paguen por ítems de
    // suscripción. Si paga, mostramos "Suscripción" en vez del engañoso FREE.
    const planLabel = r.plan === "FREE" && amountNet > 0 ? "Suscripción" : r.plan;
    // Sucursal: nombre de la tienda online o, si no, la comuna (igual que el dashboard).
    const sc = (r.ecommerceStoreConfig || {}) as { branchName?: string | null };
    const sucursal = sc.branchName || comunaDe(r.commune, r.address) || null;
    return {
      id: r.id,
      name: r.name,
      slug: r.slug,
      sucursal,
      billingRut: r.billingRut,
      billingCompanyName: r.billingCompanyName,
      billingGiro: r.billingGiro,
      billingAddress: r.billingAddress,
      billingCity: r.billingCity,
      billingEmail: r.billingEmail,
      billingContactName: r.billingContactName,
      billingPhone: r.billingPhone,
      ownerName: r.owner?.name ?? null,
      ownerEmail: r.owner?.email ?? null,
      plan: planLabel,
      amountNet,
      amountGross,
      multiDescNet,
      multiDescGross,
      multiPct,
      cobroAt: r.currentPeriodEnd?.toISOString() ?? null,
      payment: pago ? { at: pago.at, monto: pago.monto, method: pago.method } : null,
      invoice: invoice ? {
        id: invoice.id,
        pdfUrl: invoice.pdfUrl,
        emittedAt: invoice.emittedAt,
        emailSentAt: invoice.emailSentAt,
      } : null,
    };
  }));

  // Solo los que realmente facturan: monto > 0, o ya tienen una factura de ese período.
  const facturables = result.filter(r => r.amountNet > 0 || r.invoice != null);

  return NextResponse.json({ restaurants: facturables, periodo });
}

/**
 * POST /api/admin/facturas
 * Upload a PDF invoice for a restaurant period, save to Supabase, create Invoice record, send email.
 * FormData: restaurantId, periodo, file (PDF)
 */
export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  try {
    const formData = await req.formData();
    const restaurantId = formData.get("restaurantId") as string | null;
    const periodo = (formData.get("periodo") as string | null) || getCurrentPeriodo();
    const file = formData.get("file") as File | null;

    if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
    if (!file) return NextResponse.json({ error: "No se recibió archivo" }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.endsWith(".pdf")) {
      return NextResponse.json({ error: "Solo se aceptan archivos PDF" }, { status: 400 });
    }
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: "Máximo 20MB" }, { status: 400 });
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        customPlanPriceNet: true,
        owner: { select: { name: true, email: true } },
      },
    });
    if (!restaurant) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });

    const buffer = Buffer.from(await file.arrayBuffer());

    // Build filename: "facturas/{restaurantId}/{slug}-{periodo}.pdf"
    const safeSlug = (restaurant.slug || restaurant.name)
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50);
    const fileName = `facturas/${restaurantId}/${safeSlug}-${periodo}.pdf`;

    const { error: uploadError } = await supabase.storage
      .from("fotos")
      .upload(fileName, buffer, { contentType: "application/pdf", upsert: true });

    if (uploadError) {
      console.error("[Facturas] Supabase upload error:", uploadError);
      return NextResponse.json({ error: `Error al subir: ${uploadError.message}` }, { status: 500 });
    }

    const { data: urlData } = supabase.storage.from("fotos").getPublicUrl(fileName);
    const pdfUrl = urlData.publicUrl;

    // Upsert Invoice record
    const existing = await prisma.invoice.findFirst({
      where: { restaurantId, periodo },
    });

    let invoiceId: string;
    if (existing) {
      await prisma.invoice.update({
        where: { id: existing.id },
        data: { pdfUrl, status: "EMITIDA", emittedAt: new Date() },
      });
      invoiceId = existing.id;
    } else {
      const created = await prisma.invoice.create({
        data: { restaurantId, periodo, pdfUrl, status: "EMITIDA" },
      });
      invoiceId = created.id;
    }

    // Send email to owner with PDF attachment
    const ownerEmail = restaurant.owner?.email;
    let emailSentAt: Date | null = null;
    if (ownerEmail) {
      // Mismo criterio que la lista: si pagó este período, el monto pagado; si no, con descuento multisucursal.
      const [py, pm] = periodo.split("-").map(Number);
      const pStart = new Date(`${periodo}-01T00:00:00-03:00`);
      const pEnd = new Date(`${pm === 12 ? py + 1 : py}-${String(pm === 12 ? 1 : pm + 1).padStart(2, "0")}-01T00:00:00-03:00`);
      const payLog = await prisma.panelActivity.findFirst({
        where: { restaurantId, action: { in: ["payment_received", "manual_payment"] }, createdAt: { gte: pStart, lt: pEnd } },
        select: { details: true }, orderBy: { createdAt: "desc" },
      });
      let pago: { monto: number | null; montoNet: number | null } | null = null;
      if (payLog) {
        const d = (payLog.details || {}) as Record<string, unknown>;
        const g = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
        const n = Number(d.amountNet ?? NaN);
        if (Number.isFinite(g)) pago = { monto: Math.round(g), montoNet: Number.isFinite(n) ? Math.round(n) : Math.round(g / 1.19) };
      }
      const { net: amountNet, gross: amountGross } = await montoFacturar(restaurant, pago);

      const [year, month] = periodo.split("-");
      const MONTHS = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
      const mesLabel = MONTHS[parseInt(month, 10) - 1] ?? month;

      await sendAdminEmail({
        to: ownerEmail,
        subject: `Tu factura de ${mesLabel} ${year} — ${restaurant.name}`,
        html: facturaEmailHtml({ restaurantName: restaurant.name, periodo, amountNet, amountGross }),
        purpose: "factura",
        attachments: [{
          filename: `factura-${safeSlug}-${periodo}.pdf`,
          content: buffer,
        }],
      });

      emailSentAt = new Date();
      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { emailSentAt },
      });
    }

    return NextResponse.json({
      ok: true,
      invoiceId,
      pdfUrl,
      emailSentAt,
      emailTo: ownerEmail ?? null,
    });
  } catch (e: any) {
    console.error("[Facturas] Error:", e);
    return NextResponse.json({ error: e?.message || "Error interno" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/facturas?invoiceId=...
 * Remove a PDF invoice (deletes from storage + DB record)
 */
export async function DELETE(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const invoiceId = req.nextUrl.searchParams.get("invoiceId");
  if (!invoiceId) return NextResponse.json({ error: "Falta invoiceId" }, { status: 400 });

  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return NextResponse.json({ error: "Factura no encontrada" }, { status: 404 });

  if (invoice.pdfUrl) {
    // Extract path from public URL
    const url = invoice.pdfUrl;
    const match = url.match(/\/fotos\/(.+)$/);
    if (match) {
      await supabase.storage.from("fotos").remove([match[1]]).catch(() => {});
    }
  }

  await prisma.invoice.delete({ where: { id: invoiceId } });

  return NextResponse.json({ ok: true });
}

/**
 * PATCH /api/admin/facturas
 * Edita los datos de facturación (fiscales) de un local desde el panel admin.
 * Body: { restaurantId, billingCompanyName?, billingRut?, billingGiro?, billingAddress?,
 *         billingCity?, billingEmail?, billingContactName?, billingPhone? }
 */
const BILLING_FIELDS = [
  "billingCompanyName", "billingRut", "billingGiro", "billingAddress",
  "billingCity", "billingEmail", "billingContactName", "billingPhone",
] as const;

export async function PATCH(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const body = await req.json().catch(() => null);
  const restaurantId = body?.restaurantId;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });

  const data: Record<string, string | null> = {};
  for (const f of BILLING_FIELDS) {
    if (body[f] === undefined) continue;
    const v = body[f];
    data[f] = v === null || String(v).trim() === "" ? null : String(v).trim();
  }

  if (data.billingRut) {
    if (!isValidRut(data.billingRut)) return NextResponse.json({ error: "RUT inválido" }, { status: 400 });
    data.billingRut = formatRut(data.billingRut);
  }
  if (data.billingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.billingEmail)) {
    return NextResponse.json({ error: "Email inválido" }, { status: 400 });
  }

  if (Object.keys(data).length === 0) return NextResponse.json({ error: "Nada que actualizar" }, { status: 400 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true } });
  if (!r) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });

  const updated = await prisma.restaurant.update({
    where: { id: restaurantId },
    data,
    select: {
      billingCompanyName: true, billingRut: true, billingGiro: true, billingAddress: true,
      billingCity: true, billingEmail: true, billingContactName: true, billingPhone: true,
    },
  });

  return NextResponse.json({ ok: true, ...updated });
}
