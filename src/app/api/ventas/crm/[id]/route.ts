import { clientesQC } from "@/lib/ventas/crm-clientes";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { addLeadEvent } from "@/lib/ventas/leads";
import { CRM_IDS } from "@/lib/ventas/crm";
import { detectProvider } from "@/lib/extractors/detectProvider";

export const runtime = "nodejs";

/** PATCH /api/ventas/crm/[id] — CRM de /ventas: cambia estado, agenda seguimiento o agrega una nota.
 *  Body: { crmStatus?: string, crmFollowUpAt?: string | null, note?: string, address?: { texto, lat?, lng?, placeId?, comuna? }, restaurar?: true }
 *  Usa los mismos campos que /leads (crmStatus, crmStatusHistory, crmNotes, crmFollowUpAt) y deja registro en LeadEvent. */
/** DELETE /api/ventas/crm/[id] — «Borrar cliente» desde la ficha (dueño, dic 2026). No se borra el registro (tiene
 *  actividad, mensajes y el sincronizador volvería a crearlo): queda con estado «eliminado», sin seguimiento, y deja de
 *  verse en el CRM y en el inicio de /ventas. Lo puede hacer un ADMIN o el vendedor dueño del local. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true, crmStatus: true, captureSource: true, sellerId: true, email: true, whatsapp: true, generatedSlug: true, convertedToOwnerId: true } });
  if (!lead || lead.captureSource === "example") return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  // Nunca se borra del CRM un local que ya tiene cuenta en QuieroComer (cliente, en prueba o con cuenta) (dueño, dic 2026).
  if (lead.crmStatus === "cliente_qc" || (await clientesQC([lead])).has(id)) return NextResponse.json({ error: "Este local ya tiene cuenta en QuieroComer: no se puede borrar del CRM" }, { status: 403 });
  if (seller.role !== "ADMIN" && lead.sellerId !== seller.id) return NextResponse.json({ error: "Solo un administrador puede borrar este cliente" }, { status: 403 });
  if (lead.crmStatus === "eliminado") return NextResponse.json({ ok: true });
  const ts = new Date().toISOString();
  await prisma.lead.update({ where: { id }, data: { crmStatus: "eliminado", crmFollowUpAt: null, crmStatusHistory: { push: { status: "eliminado", ts, by: seller.name } } } });
  await addLeadEvent(id, "status_changed", "seller", seller.id, { payload: { from: lead.crmStatus, to: "eliminado", via: "crm" } }).catch(() => {});
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true, crmStatus: true, captureSource: true, commune: true, crmStatusHistory: true } });
  if (!lead || lead.captureSource === "example") return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const b = await req.json().catch(() => ({}));
  const ts = new Date().toISOString();

  // «Restaurar al CRM» (solo ADMIN, desde «Borrados»): vuelve al último estado que tenía antes de borrarse.
  if (b.restaurar === true) {
    if (seller.role !== "ADMIN") return NextResponse.json({ error: "Solo un administrador puede restaurar" }, { status: 403 });
    if (lead.crmStatus !== "eliminado") return NextResponse.json({ ok: true, crmStatus: lead.crmStatus });
    const antes = ((lead.crmStatusHistory ?? []) as { status?: string }[]).map((h) => h?.status).filter((s): s is string => !!s && CRM_IDS.has(s)).pop() || "nuevo";
    await prisma.lead.update({ where: { id }, data: { crmStatus: antes, crmStatusHistory: { push: { status: antes, ts, by: seller.name, restaurado: true } } } });
    await addLeadEvent(id, "status_changed", "seller", seller.id, { payload: { from: "eliminado", to: antes, via: "crm-restaurar" } }).catch(() => {});
    return NextResponse.json({ ok: true, crmStatus: antes });
  }
  // «Probar con otro link» (ficha del CRM, cuando no se pudo leer la carta): cambia el link de la carta y deja una nota
  // con el link anterior para no perderlo. Después la ficha lo lee igual que «Reintentar» (/api/subircarta/process).
  if (typeof b.cartaUrl === "string") {
    let url: URL;
    try { url = new URL(b.cartaUrl.trim()); } catch { return NextResponse.json({ error: "Ese link no es válido" }, { status: 400 }); }
    if (!/^https?:$/.test(url.protocol)) return NextResponse.json({ error: "Ese link no es válido" }, { status: 400 });
    const actual = await prisma.lead.findUnique({ where: { id }, select: { cartaUrl: true, cartaStatus: true } });
    if (["PROCESSING", "READY", "DELIVERED"].includes(actual?.cartaStatus || "")) {
      return NextResponse.json({ error: "Su carta ya está lista o se está leyendo" }, { status: 409 });
    }
    const providers = await prisma.menuProvider.findMany({ select: { id: true, domainPatterns: true, htmlSignatures: true } });
    const det = await detectProvider(url.toString(), providers).catch(() => ({ providerId: null as string | null, resolvedUrl: undefined as string | undefined }));
    const nuevo = det.resolvedUrl || url.toString();
    await prisma.lead.update({
      where: { id },
      data: {
        cartaUrl: nuevo, cartaType: "LINK", detectedProviderId: det.providerId,
        crmNotes: { push: { kind: "carta_link", text: `Cambió el link de la carta a ${nuevo}${actual?.cartaUrl ? ` (antes: ${actual.cartaUrl})` : ""}`, ts, by: seller.name, sellerId: seller.id } },
      },
    });
    return NextResponse.json({ ok: true, cartaUrl: nuevo });
  }
  const data: { crmStatus?: string; crmStatusHistory?: { push: object }; crmFollowUpAt?: Date | null; crmNotes?: { push: Prisma.InputJsonValue }; commune?: string } = {};

  if (b.crmStatus !== undefined) {
    const s = String(b.crmStatus);
    if (!CRM_IDS.has(s)) return NextResponse.json({ error: "Estado no válido" }, { status: 400 });
    if (s !== lead.crmStatus) {
      data.crmStatus = s;
      data.crmStatusHistory = { push: { status: s, ts, by: seller.name } };
    }
  }
  if (b.crmFollowUpAt !== undefined) {
    if (b.crmFollowUpAt === null || b.crmFollowUpAt === "") data.crmFollowUpAt = null;
    else {
      const d = new Date(String(b.crmFollowUpAt));
      if (isNaN(d.getTime())) return NextResponse.json({ error: "Fecha no válida" }, { status: 400 });
      data.crmFollowUpAt = d;
    }
  }
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
  const pushes: Prisma.InputJsonValue[] = [];
  // La nota guarda también el seguimiento que se agendó con ella («Agendar seguimiento» en la ficha del CRM).
  if (note) pushes.push({ text: note, ts, by: seller.name, sellerId: seller.id, ...(data.crmFollowUpAt instanceof Date ? { seguimiento: data.crmFollowUpAt.toISOString() } : {}) });
  // Dirección del local (autocompletar de Google en la ficha): se guarda como nota «address», igual que la de terreno
  // y la del formulario del Marketplace; vale la más reciente.
  if (b.address && typeof b.address === "object") {
    const a = b.address as Record<string, unknown>;
    const texto = String(a.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (texto.length < 5) return NextResponse.json({ error: "Escribe la dirección del local" }, { status: 400 });
    const lat = typeof a.lat === "number" && Number.isFinite(a.lat) ? a.lat : null;
    const lng = typeof a.lng === "number" && Number.isFinite(a.lng) ? a.lng : null;
    const ok = lat != null && lng != null && lat > -57 && lat < -16 && lng > -110 && lng < -65;
    const placeId = String(a.placeId ?? "").slice(0, 300);
    pushes.push({ kind: "address", value: texto, text: `Dirección: ${texto}`, ts, by: seller.name, ...(ok ? { lat, lng } : {}), ...(placeId ? { placeId } : {}) });
    const comuna = String(a.comuna ?? "").trim().slice(0, 60);
    if (comuna && !lead.commune) data.commune = comuna;
  }
  // Ojo: en una columna Json[], `push: [a, b]` guarda la lista entera como UNA nota (anidada) y la ficha no la muestra
  // (pasó con las notas del 15 al 18 de dic 2026). Por eso se agrega de a una: la primera aquí y el resto abajo.
  if (pushes.length) data.crmNotes = { push: pushes[0] };

  if (!Object.keys(data).length) return NextResponse.json({ ok: true, sinCambios: true });
  const updated = await prisma.lead.update({ where: { id }, data, select: { id: true, crmStatus: true, crmFollowUpAt: true } });
  for (const n of pushes.slice(1)) await prisma.lead.update({ where: { id }, data: { crmNotes: { push: n } } });

  if (data.crmStatus) await addLeadEvent(id, "status_changed", "seller", seller.id, { payload: { from: lead.crmStatus, to: data.crmStatus, via: "crm" } });
  if (note) await addLeadEvent(id, "note", "seller", seller.id, { payload: { via: "crm" } });
  return NextResponse.json({ ok: true, ...updated });
}
