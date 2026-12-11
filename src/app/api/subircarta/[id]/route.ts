import { NextResponse } from "next/server";
export const maxDuration = 30;
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/normalizePhone";
import { capiPaso2Completed } from "@/lib/fbCapi";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { localName, ownerName, email, whatsapp } = body;

    if (!localName || !ownerName || !email || !whatsapp) {
      return NextResponse.json(
        { error: "Nombre del local, tu nombre, correo y WhatsApp son obligatorios." },
        { status: 400 },
      );
    }
    const normalizedWa = normalizePhone(whatsapp);
    if (!normalizedWa) {
      return NextResponse.json(
        { error: "El número de WhatsApp no es válido." },
        { status: 400 },
      );
    }

    const existing = await prisma.lead.findUnique({
      where: { id },
      include: { detectedProvider: { select: { name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Lead no encontrado." }, { status: 404 });
    }

    // Don't allow overwriting a lead that's already been fully processed
    if (["READY", "DELIVERED"].includes(existing.cartaStatus || "") && existing.email) {
      return NextResponse.json({ error: "Esta carta ya fue procesada. Sube una nueva desde el inicio." }, { status: 409 });
    }

    const lead = await prisma.lead.update({
      where: { id },
      data: {
        localName,
        ownerName,
        email,
        whatsapp: normalizedWa,
        completedAt: existing.completedAt || new Date(),
      },
    });

    // CAPI server-side — fire and forget
    capiPaso2Completed({
      email,
      phone: normalizedWa,
      leadId: id,
      cookieHeader: req.headers.get("cookie"),
      clientIp: req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? req.headers.get("x-real-ip"),
      userAgent: req.headers.get("user-agent"),
    }).catch(() => {});

    // Experimento de la portada (/admin/experimento): subir la carta con los datos de contacto es el registro
    // del sitio anterior (variante d).
    const ck = req.headers.get("cookie");
    if (ck?.includes("qc_lp=")) await import("@/lib/experimento/landing").then((x) => x.anotarRegistro(ck)).catch(() => {});
    // Experimento de títulos de la variante D: el lead se anota con el título que vio (cookie qc_lp_t).
    const tituloId = ck?.match(/(?:^|;\s*)qc_lp_t=([A-Za-z0-9]{10,40})/)?.[1];
    if (tituloId) {
      const r = await prisma.restaurant.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } }).catch(() => null);
      if (r) await prisma.statEvent.create({ data: { eventType: "LANDING_LEAD_CREATED", restaurantId: r.id, sessionId: id, metadata: { abExperiment: "landing-hero", titleId: tituloId, leadId: id } } }).catch((e) => console.warn("[subircarta] lead título:", e?.message?.slice(0, 120)));
    }

    return NextResponse.json({ id: lead.id });
  } catch (error) {
    console.error("[SubirCarta PATCH]", error);
    return NextResponse.json(
      { error: "Error al guardar los datos." },
      { status: 500 },
    );
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const lead = await prisma.lead.findUnique({
      where: { id },
      select: { id: true, cartaUrl: true, cartaFileUrl: true, cartaType: true, cartaStatus: true, email: true, step2At: true, preview: true, localName: true, generatedSlug: true },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead no encontrado." }, { status: 404 });
    }

    // Mark step2At on first visit (fire-and-forget)
    if (!lead.step2At) {
      prisma.lead.update({ where: { id }, data: { step2At: new Date() } }).catch(() => {});
    }

    return NextResponse.json(lead);
  } catch (error) {
    console.error("[SubirCarta GET]", error);
    return NextResponse.json(
      { error: "Error al obtener el lead." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    await prisma.lead.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar." }, { status: 500 });
  }
}
