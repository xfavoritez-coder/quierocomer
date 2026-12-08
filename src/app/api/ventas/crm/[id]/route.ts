import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { addLeadEvent } from "@/lib/ventas/leads";
import { CRM_IDS } from "@/lib/ventas/crm";

export const runtime = "nodejs";

/** PATCH /api/ventas/crm/[id] — CRM de /ventas: cambia estado, agenda seguimiento o agrega una nota.
 *  Body: { crmStatus?: string, crmFollowUpAt?: string | null, note?: string }
 *  Usa los mismos campos que /leads (crmStatus, crmStatusHistory, crmNotes, crmFollowUpAt) y deja registro en LeadEvent. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true, crmStatus: true, captureSource: true } });
  if (!lead || lead.captureSource === "example") return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const b = await req.json().catch(() => ({}));
  const ts = new Date().toISOString();
  const data: { crmStatus?: string; crmStatusHistory?: { push: object }; crmFollowUpAt?: Date | null; crmNotes?: { push: object } } = {};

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
  if (note) data.crmNotes = { push: { text: note, ts, by: seller.name, sellerId: seller.id } };

  if (!Object.keys(data).length) return NextResponse.json({ ok: true, sinCambios: true });
  const updated = await prisma.lead.update({ where: { id }, data, select: { id: true, crmStatus: true, crmFollowUpAt: true } });

  if (data.crmStatus) await addLeadEvent(id, "status_changed", "seller", seller.id, { payload: { from: lead.crmStatus, to: data.crmStatus, via: "crm" } });
  if (note) await addLeadEvent(id, "note", "seller", seller.id, { payload: { via: "crm" } });
  return NextResponse.json({ ok: true, ...updated });
}
