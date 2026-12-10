import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { correoAviso } from "@/lib/avisosDueno";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Pagos online que el local pide conectar (dueño, dic 2026): en Configuración › Métodos de pago, Webpay, Mercado Pago y
// Flow sin conectar muestran «Solicitar conexión». Al pedirlo llega un correo a QuieroComer y queda anotado en
// PlatformSetting «pasarela:<restaurantId>:<pasarela>» (fecha y nota) para mostrar «Solicitado».
// No toca ninguna configuración de pagos: la conexión la hace el equipo como siempre.
const PASARELAS: Record<string, string> = { webpay: "Webpay", mercadopago: "Mercado Pago", flow: "Flow" };
const PARA = "xfavoritez@gmail.com";
const clave = (rid: string, p: string) => `pasarela:${rid}:${p}`;

export async function GET(req: NextRequest) {
  const rid = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const filas = await prisma.platformSetting.findMany({ where: { key: { in: Object.keys(PASARELAS).map((p) => clave(rid, p)) } } });
  const solicitadas: Record<string, string> = {};
  for (const f of filas) { try { solicitadas[f.key.split(":")[2]] = JSON.parse(f.value || "{}").at; } catch { /* nada */ } }
  return NextResponse.json({ solicitadas });
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const rid = String(b?.restaurantId || "").trim();
  const p = String(b?.pasarela || "");
  const nota = String(b?.nota || "").trim().slice(0, 500);
  const telefono = String(b?.telefono || "").trim().slice(0, 30);
  if (!PASARELAS[p]) return NextResponse.json({ error: "Pasarela no válida" }, { status: 400 });
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { name: true, slug: true, commune: true, phone: true, whatsapp: true, owner: { select: { name: true, email: true, whatsapp: true } } } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Una solicitud por pasarela cada 24 h (si vuelve a pedirla, no se repite el correo).
  const prev = await prisma.platformSetting.findUnique({ where: { key: clave(rid, p) } });
  let prevAt = 0; try { prevAt = Date.parse(JSON.parse(prev?.value || "{}").at) || 0; } catch { /* nada */ }
  const at = new Date();
  if (Date.now() - prevAt < 864e5) return NextResponse.json({ ok: true, at: new Date(prevAt).toISOString() });
  await prisma.platformSetting.upsert({ where: { key: clave(rid, p) }, update: { value: JSON.stringify({ at, nota, telefono }) }, create: { key: clave(rid, p), value: JSON.stringify({ at, nota, telefono }) } });

  try {
    await sendAdminEmail({
      to: PARA, purpose: "aviso_dueno_solicitud",
      subject: `🔌 ${r.name} quiere conectar ${PASARELAS[p]}`,
      html: correoAviso({
        id: clave(rid, p), tipo: "solicitud", at, local: r.name, lugar: r.commune || undefined, titulo: `Pidió conectar ${PASARELAS[p]} a su tienda online.`,
        filas: [["Pasarela", PASARELAS[p]], ["Dueño", r.owner?.name || ""], ["Correo", r.owner?.email || ""],
          ["Teléfono", telefono || r.owner?.whatsapp || r.whatsapp || r.phone || ""], ["Mensaje", nota]],
        href: `https://quierocomer.com/admin/locales?q=${encodeURIComponent(r.slug)}`,
      }),
    });
  } catch (e) { console.error("[pasarelas] correo:", e); }
  return NextResponse.json({ ok: true, at: at.toISOString() });
}
