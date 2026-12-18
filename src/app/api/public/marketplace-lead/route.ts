import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { addLeadEvent } from "@/lib/ventas/leads";
import { normalizePhone } from "@/lib/normalizePhone";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { correoAviso } from "@/lib/avisosDueno";

// Aviso por correo de cada local nuevo del Marketplace (dueño, dic 2026), con sus datos. Se manda después de
// responder al formulario (after), así no lo hace más lento; si falla, el registro igual queda en el CRM.
const AVISO_MK = ["xfavoritez@gmail.com", "ventas@quierocomer.com"];
function avisarMarketplace(leadId: string, d: { agregar?: boolean; local: string; nombre: string; whatsapp: string; email: string; comuna: string; direccion: string; extra: string; carta: boolean }) {
  after(async () => {
    const html = correoAviso({
      id: leadId, tipo: "registro", at: new Date(), local: d.local, lugar: d.comuna || undefined,
      titulo: d.agregar ? "Se registró en «Agrega tu local» (quierocomer.com/agregarlocal) y quiere sumar su local." : "Se registró en el Marketplace (quierocomer.com/marketplace) y quiere publicar su local.",
      filas: [["Dueño", d.nombre], ["WhatsApp", `+56 ${d.whatsapp}`], ["Correo", d.email], ["Dirección", d.direccion], ["Comuna", d.comuna],
        ["Subió su carta", d.carta ? "Sí" : "No"], ["Comentario", d.extra]],
      href: `https://quierocomer.com/ventas/crm/${leadId}`, boton: "Ver en el CRM",
    });
    for (const to of AVISO_MK) {
      await sendAdminEmail({ to, subject: `🏪 ${d.agregar ? "Nuevo local en «Agrega tu local»" : "Nuevo local en el Marketplace"}: ${d.local}${d.comuna ? ` (${d.comuna})` : ""}`, html, purpose: "aviso_marketplace" })
        .catch((e) => console.error("[marketplace-lead aviso]", to, e));
    }
  });
}

// Formulario de /marketplace (dic 2026): el local queda en el CRM como «nuevo» para que ventas lo contacte.
// - Sin carta: se crea un Lead propio (captureSource «marketplace», cartaStatus READY sin local: ningún proceso
//   automático lo toma, igual que los leads de muestra/sincronizados del CRM).
// - Con carta: la carta ya pasó por el conversor de «Sube tu carta» (ese Lead ya existe con su correo); aquí solo se
//   le agrega la nota de que viene del Marketplace, para no duplicar al local en el CRM.
export const dynamic = "force-dynamic";

const clean = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const titulo = (s: string) => s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = rateLimit(`mk-lead:${ip}`, { limit: 6, windowMs: 60 * 60 * 1000 });
  if (!rl.success) return NextResponse.json({ error: "Demasiados intentos. Prueba de nuevo en un rato." }, { status: 429 });
  const b = await req.json().catch(() => ({} as Record<string, unknown>));
  if (clean(b.web)) return NextResponse.json({ ok: true }); // campo oculto: solo lo llenan los bots

  const local = titulo(clean(b.local, 80));
  const nombre = titulo(clean(b.nombre, 80));
  const whatsapp = clean(b.whatsapp, 20).replace(/\D/g, "").replace(/^56/, "");
  const email = clean(b.email, 120).toLowerCase();
  const comuna = titulo(clean(b.comuna, 60));
  const extra = clean(b.nota, 200);
  // Dirección del local (autocompletar de Google en el formulario): texto + latitud/longitud si la eligió de la lista.
  const direccion = clean(b.direccion, 200);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const lat = num(b.lat), lng = num(b.lng);
  const conCoords = lat != null && lng != null && lat > -57 && lat < -16 && lng > -110 && lng < -65; // dentro de Chile
  if (local.length < 2) return NextResponse.json({ error: "Escribe el nombre de tu local." }, { status: 400 });
  if (nombre.length < 2) return NextResponse.json({ error: "Escribe tu nombre." }, { status: 400 });
  if (!/^9\d{8}$/.test(whatsapp)) return NextResponse.json({ error: "Revisa tu WhatsApp: son 9 dígitos y parte con 9." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Revisa tu correo." }, { status: 400 });

  // Mismo formulario en /agregarlocal (dueño, dic 2026): queda anotado de dónde vino.
  const agregar = b.origen === "agregarlocal";
  const ts = new Date().toISOString();
  const nota = { kind: agregar ? "agregarlocal" : "marketplace", text: `${agregar ? "Quiere sumar su local a QuieroComer (formulario quierocomer.com/agregarlocal)." : "Quiere publicar su local en el Marketplace (formulario quierocomer.com/marketplace)."}${comuna ? ` Comuna: ${comuna}.` : ""}${extra ? ` ${extra}` : ""}`, ts };
  // Misma forma que la dirección capturada en terreno (nota «address»): la muestran la ficha y la lista del CRM.
  const notaDir = direccion ? [{ kind: "address", value: direccion, text: `Dirección: ${direccion}`, ts, ...(conCoords ? { lat, lng } : {}), ...(clean(b.placeId, 300) ? { placeId: clean(b.placeId, 300) } : {}) }] : [];

  try {
    const leadId = clean(b.leadId, 40);
    if (leadId) {
      const l = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true, email: true, createdAt: true, commune: true } });
      // Solo el lead recién creado por este mismo formulario (mismo correo, menos de 3 horas).
      if (l && l.email.toLowerCase() === email && Date.now() - l.createdAt.getTime() < 3 * 3600e3) {
        // De a una nota: `push: [a, b]` en Json[] guardaría la lista entera como una sola nota anidada.
        await prisma.lead.update({ where: { id: l.id }, data: { crmNotes: { push: nota }, ...(comuna && !l.commune ? { commune: comuna } : {}) } });
        for (const n of notaDir) await prisma.lead.update({ where: { id: l.id }, data: { crmNotes: { push: n } } });
        await addLeadEvent(l.id, "marketplace_form", "owner", null, { payload: { carta: true } });
        avisarMarketplace(l.id, { agregar, local, nombre, whatsapp, email, comuna, direccion, extra, carta: true });
        return NextResponse.json({ ok: true });
      }
    }
    const rawCity = req.headers.get("x-vercel-ip-city");
    const city = rawCity ? decodeURIComponent(rawCity) : null;
    const lead = await prisma.lead.create({
      data: {
        localName: local,
        ownerName: nombre,
        email,
        whatsapp: normalizePhone(whatsapp) || whatsapp, // mismo formato que «Sube tu carta» (+569…)
        cartaType: "LINK",
        cartaStatus: "READY",
        captureSource: agregar ? "agregarlocal" : "marketplace",
        commune: comuna || null,
        city,
        ip: ip || null,
        crmStatus: "nuevo",
        crmStatusHistory: [{ status: "nuevo", ts }],
        crmNotes: [nota, ...notaDir],
      },
      select: { id: true },
    });
    await addLeadEvent(lead.id, "marketplace_form", "owner", null, { payload: { carta: false } });
    avisarMarketplace(lead.id, { agregar, local, nombre, whatsapp, email, comuna, direccion, extra, carta: false });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[marketplace-lead]", e);
    return NextResponse.json({ error: "No pudimos enviar tus datos. Intenta de nuevo." }, { status: 500 });
  }
}
