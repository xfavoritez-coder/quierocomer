// Reservas › configuración.
//   GET ?restaurantId → config, salón del POS (mesas y sectores), link de la página y link de reseñas de Google
//   PUT { restaurantId, config } → guarda (se normaliza en el servidor)
//   POST { restaurantId, prueba: "creada"|"vienes"|"encuesta", email? } → envía un correo de prueba (o devuelve la vista previa)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardarConfig, leerConfig, normalizarConfig, enChile, sumarDias, type ReservaRow } from "@/lib/reservas/db";
import { leerSalon } from "@/lib/reservas/mesas";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { localDe } from "@/lib/reservas/publico";
import { armarCorreo, type TipoCorreo } from "@/lib/reservas/correos";
import { bloquearDemo } from "@/lib/cuentaDemo";
import { correoSesion } from "../../campanas/comun";
import { puede } from "../comun";

export const dynamic = "force-dynamic";
const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

export async function GET(req: NextRequest) {
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [{ config, encendido }, salon, r, email] = await Promise.all([
    leerConfig(rid), leerSalon(rid),
    prisma.restaurant.findUnique({ where: { id: rid }, select: { slug: true, googleReviewUrl: true, ecommerceEnabled: true, ecommerceStoreConfig: true } }),
    correoSesion(req),
  ]);
  const cfg = parseStoreConfig(r?.ecommerceStoreConfig as never);
  const dominio = r?.ecommerceEnabled ? (cfg.customDomain || cfg.brandDomain) : null;
  return NextResponse.json({
    config, encendido, salon,
    links: { pagina: `${BASE}/reservar/${r?.slug}`, dominio: dominio ? `https://${dominio}/reservas` : null },
    googleReviewUrl: r?.googleReviewUrl || null, email,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { restaurantId?: string; config?: unknown } | null;
  const rid = String(b?.restaurantId || "");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const config = normalizarConfig(b?.config);
  // Mesas y combinaciones: solo las que existen en el salón del POS.
  const salon = await leerSalon(rid);
  const ids = new Set(salon.mesas.map((m) => m.id));
  config.mesas = Object.fromEntries(Object.entries(config.mesas).filter(([id]) => ids.has(id)));
  config.combos = config.combos.filter((k) => k.mesas.every((id) => ids.has(id)));
  await guardarConfig(rid, config);
  return NextResponse.json({ ok: true, config });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { restaurantId?: string; prueba?: string; email?: string; ver?: boolean } | null;
  const rid = String(b?.restaurantId || "");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const tipo = (["creada", "vienes", "encuesta", "aceptada", "cancelada"].includes(String(b?.prueba)) ? b!.prueba : "creada") as TipoCorreo;
  const l = await localDe(rid);
  if (!l) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });
  const [hoy] = enChile();
  const f = sumarDias(hoy, 2);
  const ejemplo = { id: "ejemplo", restaurantId: rid, codigo: "K7M2QX", token: "ejemplo", clave: "", nombre: "Camila Rojas", email: "", telefono: "", personas: 4, fecha: f, hora: "20:30", inicio: new Date(), duracionMin: 120, mesas: [], estado: "reservada", origen: "web", comentario: "", notaInterna: "", marketing: false, pidioConfirmacionAt: null, respuesta: null, respuestaAt: null, llegoAt: null, sentadoAt: null, terminoAt: null, canceladaAt: null, canceladaPor: "comensal", encuestaEnviadaAt: null, nota: null, opinion: null, opinionAt: null, fueGoogle: false, opinionLeida: false, extId: null, createdAt: new Date(), updatedAt: new Date() } as ReservaRow;
  const { asunto, html } = armarCorreo(tipo, ejemplo, l);
  if (b?.ver) return NextResponse.json({ asunto, html });
  const demo = await bloquearDemo(req, [rid]);
  if (demo) return demo;
  const para = (b?.email || (await correoSesion(req)) || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(para)) return NextResponse.json({ error: "Escribe un correo para la prueba." }, { status: 400 });
  const key = process.env.RESEND_API_KEY;
  if (!key) return NextResponse.json({ ok: true, dev: true });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from: `${l.nombre.replace(/[<>"]/g, "")} <hola@quierocomer.cl>`, to: para, subject: `[Prueba] ${asunto}`, html }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return res?.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "No se pudo enviar la prueba." }, { status: 502 });
}
