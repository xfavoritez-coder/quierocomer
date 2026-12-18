// Envío de la encuesta de satisfacción de la tienda online. Lo usan el cron de cada hora
// (/api/cron/ecommerce-surveys) y el vigilante diario (/api/cron/vigilante-encuestas), que lo
// vuelve a correr si ve que el de cada hora dejó de correr.
//
// Califica un pedido si: status DONE, tiene correo, aún no se envió (surveySentAt null), la tienda
// tiene la encuesta activada y está dentro de su ventana: entre «hoursAfter» y «hoursAfter + 48 h»
// desde que quedó DONE (48 h y no 24 h: si un día el cron no corre, igual alcanza a salir).
//
// Antes miraba solo los 120 pedidos MÁS ANTIGUOS de la semana sin encuesta: esos ya estaban fuera
// de su ventana, nunca se marcaban y tapaban a los nuevos, así que no salía ninguna (dic 2026).
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { sendSurveyEmail, storeAbsBase } from "@/lib/ecommerce/surveyEmail";
import { latido } from "@/lib/vigilancia/latido";

// Tope de correos por corrida: deja margen dentro de los 60 s de la función.
const MAX_ENVIOS = 60;
export const VENTANA_MS = 48 * 60 * 60 * 1000;

export type ResultadoEncuestas = { scanned: number; enVentana: number; sent: number; fallidos: number; repetidos: number; fuera: number; apagada: number };

export async function enviarEncuestas(origen: "cron" | "vigilante" = "cron"): Promise<ResultadoEncuestas> {
  const now = Date.now();
  const since = new Date(now - 7 * 24 * 60 * 60 * 1000); // ventana de 7 días

  const candidates = await prisma.onlineOrder.findMany({
    where: {
      status: "DONE",
      paymentStatus: { in: ["paid", "unpaid"] },
      surveySentAt: null,
      customerEmail: { not: null },
      updatedAt: { gte: since },
    },
    orderBy: { updatedAt: "desc" },
    take: 5000,
    select: { id: true, restaurantId: true, customerName: true, customerEmail: true, statusHistory: true, updatedAt: true },
  });

  // Configuración de cada tienda, leída una sola vez.
  type Tienda = { name: string; logoUrl: string | null; cfg: ReturnType<typeof parseStoreConfig> };
  const tiendas = new Map<string, Tienda | null>();
  const tienda = async (rid: string): Promise<Tienda | null> => {
    if (tiendas.has(rid)) return tiendas.get(rid)!;
    const r = await prisma.restaurant.findUnique({
      where: { id: rid },
      select: { name: true, logoUrl: true, cartaAccentColor: true, ecommerceStoreConfig: true },
    }).catch(() => null);
    const t = r ? { name: r.name, logoUrl: r.logoUrl, cfg: parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor }) } : null;
    tiendas.set(rid, t);
    return t;
  };

  // 1) Cuáles están dentro de su ventana de envío.
  const listos: { o: (typeof candidates)[number]; t: Tienda; doneTs: number }[] = [];
  let fuera = 0, apagada = 0;
  for (const o of candidates) {
    const t = await tienda(o.restaurantId);
    const s = t?.cfg.survey;
    if (!t || !s || !s.enabled || s.questions.filter((q) => q.active).length === 0) { apagada++; continue; }

    // Momento en que quedó DONE (desde statusHistory; si no, updatedAt).
    let doneTs = o.updatedAt.getTime();
    try {
      const hist = Array.isArray(o.statusHistory) ? (o.statusHistory as { status?: string; ts?: string }[]) : [];
      const done = hist.filter((h) => h?.status === "DONE" && h?.ts).map((h) => new Date(h.ts as string).getTime()).filter((x) => Number.isFinite(x));
      if (done.length) doneTs = Math.max(...done);
    } catch {}

    const ageMs = now - doneTs;
    const minMs = s.hoursAfter * 60 * 60 * 1000;
    if (ageMs < minMs || ageMs > minMs + VENTANA_MS) { fuera++; continue; }
    listos.push({ o, t, doneTs });
  }

  // 2) Enviar primero los que están más cerca de que se les pase la ventana.
  listos.sort((a, b) => a.doneTs - b.doneTs);
  let sent = 0, fallidos = 0, repetidos = 0;
  // Un correo recibe una sola encuesta por corrida; si tiene más pedidos, siguen en las próximas horas.
  const emailProcessedThisRun = new Set<string>();

  for (const { o, t } of listos) {
    if (sent >= MAX_ENVIOS) break;
    const email = (o.customerEmail as string).toLowerCase().trim();
    if (emailProcessedThisRun.has(email)) { repetidos++; continue; }

    // Marcar atómicamente ANTES de enviar: si otra instancia ya lo hizo, count=0 y se omite.
    const claimed = await prisma.onlineOrder.updateMany({
      where: { id: o.id, surveySentAt: null },
      data: { surveySentAt: new Date() },
    });
    if (claimed.count === 0) continue;

    const link = `${storeAbsBase({ customDomain: t.cfg.customDomain })}/encuesta/${o.id}`;
    const ok = await sendSurveyEmail({
      restaurantId: o.restaurantId,
      to: o.customerEmail as string, link, storeName: t.name, logoUrl: t.cfg.storeLogoUrl ?? t.logoUrl,
      accent: t.cfg.primaryColor, customerName: o.customerName, survey: t.cfg.survey,
    });
    if (ok) { sent++; emailProcessedThisRun.add(email); } else fallidos++;
  }

  const r = { scanned: candidates.length, enVentana: listos.length, sent, fallidos, repetidos, fuera, apagada };
  await latido("encuestas", { ...r, origen });
  return r;
}
