import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { enviarEncuestas, VENTANA_MS } from "@/lib/ecommerce/encuestasEnvio";
import { latido, ultimoLatido } from "@/lib/vigilancia/latido";
import { esLocalDemo } from "@/lib/cuentaDemo";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vigilante de la encuesta del pedido (dueño, dic 2026: «que no falle nunca, que no tenga que estar revisando»).
// Corre una vez al día y revisa, de los últimos 3 días:
//   1. Que el envío de cada hora esté corriendo (su «latido» tiene menos de 3 h). Si no, lo corre él mismo.
//   2. Que las encuestas estén saliendo: de los pedidos entregados que ya debían recibirla, al menos el 80 %.
//      Si no, corre el envío y vuelve a contar.
//   3. Locales que no marcan sus pedidos como entregados (sin eso la encuesta no sale).
// Si algo está mal, avisa por correo al dueño. Los lunes manda además un resumen corto aunque esté todo bien,
// para saber que el vigilante sigue vivo.
const AVISO = ["xfavoritez@gmail.com", "hola@quierocomer.com"];
const H = 60 * 60 * 1000;

type PorLocal = { nombre: string; debian: number; enviadas: number; sinCerrar: number; pagados: number };

async function revisar() {
  const now = Date.now();
  // Desde el arreglo del 18 dic 2026: lo de antes ya se sabe que falló y no debe disparar alertas.
  const desde = new Date(Math.max(now - 3 * 24 * H, Date.UTC(2026, 11, 18, 1, 15)));
  const pedidos = await prisma.onlineOrder.findMany({
    where: { customerEmail: { not: null }, createdAt: { gte: desde }, paymentStatus: { in: ["paid", "unpaid"] } },
    select: { restaurantId: true, status: true, paymentStatus: true, surveySentAt: true, statusHistory: true, updatedAt: true, createdAt: true },
    take: 20000,
  });

  const tiendas = new Map<string, { nombre: string; on: boolean; horas: number }>();
  const tienda = async (rid: string) => {
    if (tiendas.has(rid)) return tiendas.get(rid)!;
    const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { name: true, cartaAccentColor: true, ecommerceStoreConfig: true } }).catch(() => null);
    const s = r ? parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor }).survey : null;
    const t = { nombre: r?.name || rid, on: !!s && s.enabled && s.questions.some((q) => q.active) && !(await esLocalDemo(rid)), horas: s?.hoursAfter ?? 3 };
    tiendas.set(rid, t);
    return t;
  };

  const locales = new Map<string, PorLocal>();
  let debian = 0, enviadas = 0;
  for (const o of pedidos) {
    const t = await tienda(o.restaurantId);
    if (!t.on) continue;
    const L = locales.get(o.restaurantId) || { nombre: t.nombre, debian: 0, enviadas: 0, sinCerrar: 0, pagados: 0 };
    locales.set(o.restaurantId, L);
    if (o.status === "DONE") {
      let doneTs = o.updatedAt.getTime();
      try {
        const hist = Array.isArray(o.statusHistory) ? (o.statusHistory as { status?: string; ts?: string }[]) : [];
        const d = hist.filter((h) => h?.status === "DONE" && h?.ts).map((h) => new Date(h.ts as string).getTime()).filter((x) => Number.isFinite(x));
        if (d.length) doneTs = Math.max(...d);
      } catch {}
      // Ya debía tenerla: pasaron sus horas + 2 h de margen (el envío corre cada hora).
      if (now - doneTs >= (t.horas + 2) * H) {
        L.debian++; debian++;
        if (o.surveySentAt) { L.enviadas++; enviadas++; }
      }
    } else if (o.paymentStatus === "paid" && now - o.createdAt.getTime() > 24 * H) {
      L.pagados++;
      if (!["CANCELLED", "REJECTED", "EXPIRED", "REFUNDED"].includes(o.status)) L.sinCerrar++;
    }
  }
  return { debian, enviadas, locales: [...locales.values()] };
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 100);

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const problemas: string[] = [];
  const arreglos: string[] = [];

  // 1) ¿Está corriendo el envío de cada hora?
  const lat = await ultimoLatido("encuestas");
  const horasSin = lat ? (Date.now() - new Date(lat.ultima).getTime()) / H : null;
  if (horasSin == null || horasSin > 3) {
    problemas.push(horasSin == null
      ? "El envío automático de encuestas no ha corrido nunca desde que existe el vigilante."
      : `El envío automático de encuestas lleva ${Math.round(horasSin)} horas sin correr (debería correr cada hora).`);
    const r = await enviarEncuestas("vigilante").catch((e) => { problemas.push(`Al intentar enviarlas yo, falló: ${String(e).slice(0, 200)}`); return null; });
    if (r) arreglos.push(`Corrí el envío yo mismo: salieron ${r.sent} encuestas${r.fallidos ? ` y ${r.fallidos} fallaron` : ""}.`);
  }

  // 2) ¿Están saliendo?
  let rev = await revisar();
  if (rev.debian >= 3 && pct(rev.enviadas, rev.debian) < 80) {
    const antes = rev.enviadas;
    const r = await enviarEncuestas("vigilante").catch(() => null);
    rev = await revisar();
    if (r && r.sent) arreglos.push(`Había encuestas atrasadas: envié ${r.sent} que faltaban.`);
    if (pct(rev.enviadas, rev.debian) < 80) {
      problemas.push(`En los últimos 3 días solo salió la encuesta a ${rev.enviadas} de ${rev.debian} pedidos entregados (${pct(rev.enviadas, rev.debian)} %). ${antes === rev.enviadas ? "Intenté enviarlas y no salieron: puede ser Resend o el correo de los clientes." : ""}`.trim());
    }
  }
  if (r2Fallidos(lat?.detalle)) problemas.push(`En la última pasada, ${(lat!.detalle as { fallidos: number }).fallidos} encuestas no se pudieron enviar (error de Resend).`);

  // 3) Locales que no cierran sus pedidos
  const sinCerrar = rev.locales.filter((l) => l.sinCerrar >= 5 && l.sinCerrar >= l.pagados * 0.5);
  for (const l of sinCerrar) problemas.push(`${l.nombre} tiene ${l.sinCerrar} pedidos pagados de más de 1 día que nunca se marcaron como entregados. Sin eso, esos clientes no reciben la encuesta.`);

  // Correo
  const lunes = new Date(Date.now() - 3 * H).getUTCDay() === 1; // hora de Chile, aprox.
  const filas = rev.locales.filter((l) => l.debian > 0).sort((a, b) => b.debian - a.debian)
    .map((l) => `<tr><td style="padding:7px 0;border-top:1px solid #F0EEE9;font-size:13.5px;color:#57534E">${esc(l.nombre)}</td><td style="padding:7px 0;border-top:1px solid #F0EEE9;font-size:13.5px;color:#57534E;text-align:right">${l.enviadas} de ${l.debian}</td></tr>`).join("");
  let correo: string | null = null;
  if (problemas.length) {
    correo = "alerta";
    const html = plantilla("Las encuestas del pedido tienen un problema", problemas, arreglos, filas);
    for (const to of AVISO) await sendAdminEmail({ to, subject: "⚠️ Encuestas del pedido: hay un problema", html, purpose: "vigilante_encuestas" }).catch((e) => console.error("[vigilante]", e));
  } else if (lunes) {
    correo = "resumen";
    const html = plantilla("Encuestas del pedido: todo bien", [`En los últimos 3 días salió la encuesta a ${rev.enviadas} de ${rev.debian} pedidos entregados.`], arreglos, filas);
    for (const to of AVISO) await sendAdminEmail({ to, subject: "✅ Encuestas del pedido: funcionando", html, purpose: "vigilante_encuestas" }).catch((e) => console.error("[vigilante]", e));
  }

  const res = { ok: true, debian: rev.debian, enviadas: rev.enviadas, problemas, arreglos, correo };
  await latido("vigilante-encuestas", res);
  return NextResponse.json(res);
}

function r2Fallidos(d: unknown): boolean {
  const x = d as { fallidos?: number; sent?: number } | null;
  return !!x && (x.fallidos ?? 0) >= 3 && (x.fallidos ?? 0) > (x.sent ?? 0);
}

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)); }

function plantilla(titulo: string, lineas: string[], arreglos: string[], filas: string) {
  const li = (xs: string[]) => xs.map((x) => `<p style="margin:0 0 10px;font-size:14.5px;line-height:1.5;color:#57534E">${esc(x)}</p>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F7F5F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#57534E">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F7F5F0"><tr><td align="center" style="padding:32px 16px">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
  <tr><td style="padding:0 4px 16px;font-size:14px;font-weight:700;color:#57534E"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FEAC01;margin-right:6px;vertical-align:middle"></span>QuieroComer · Vigilante</td></tr>
  <tr><td style="background:#FFFFFF;border:1px solid #ECE9E2;border-radius:16px;padding:26px 24px">
    <h1 style="margin:0 0 14px;font-size:19px;color:#44403C">${esc(titulo)}</h1>
    ${li(lineas)}
    ${arreglos.length ? `<p style="margin:16px 0 8px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#A86E00">Lo que hice solo</p>${li(arreglos)}` : ""}
    ${filas ? `<p style="margin:18px 0 4px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#A8A29E">Encuestas enviadas por local (3 días)</p><table width="100%" cellpadding="0" cellspacing="0" border="0">${filas}</table>` : ""}
  </td></tr>
  <tr><td style="padding:14px 4px 0;font-size:12px;color:#A8A29E">Este correo lo manda el vigilante diario de las encuestas. Si algo falla, te avisa aquí.</td></tr>
</table></td></tr></table></body></html>`;
}
