// Demo viva: hace que el local demo (correo «demo») funcione como un local real, minuto a minuto.
//
// Cada minuto (cron /api/cron/demo-vivo) y SOLO en los locales del manifiesto de la demo:
//   · En horario de atención entran pedidos de verdad: tienda online (pagados con Webpay), Pedidos Wsp,
//     ventas de mostrador y mesas que se abren en el plano del POS (con garzón y comensales).
//   · Los pedidos avanzan solos: cocina → listo → en reparto (con repartidor) → entregado; las mesas piden
//     una segunda ronda, piden la cuenta y se cobran con propina. Se llama al garzón y se escanea el QR.
//   · Lo que quedó «en curso» de los datos generados (filas qcdemo_ de hoy, congeladas a la hora en que se
//     generaron) se cierra, para que no haya pedidos ni mesas fantasma.
//   · Al cambiar el día se borran las filas qcvivo_ de días anteriores: los días pasados ya los cubren los
//     datos generados (que demoAlDia corre de fecha), así no se duplican ventas.
//
// Se escribe directo con Prisma (sin pasar por las rutas): así NO se dispara Toteat, WhatsApp, correos,
// push, boletas ni repartos externos. Los pedidos nuevos llevan su PosOrder (oo-…) en la misma escritura,
// printedAt puesto y sin correo de cliente, para que ningún cron o agente de impresión los tome.
// Los pedidos que crea el dueño a mano en la demo no se tocan (no tienen el prefijo qcvivo_).
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import manifiesto from "../../scripts/demo/manifiesto.json";

const CANDADO = 7_311_205;
const P = "qcvivo_";

type Tx = Omit<typeof prisma, "$extends" | "$transaction" | "$connect" | "$disconnect" | "$on">;
type Plan = { prep: number; espera: number; viaje: number; ronda?: number; cuenta?: number; estadia?: number; driverId?: string | null; propina?: number; metodo?: string };
type Linea = { id: string; name: string; price: number; qty: number };

const r = Math.random;
const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)];
const chance = (p: number) => r() < p;
const uid = (k: string) => `${P}${k}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000);
const minDesde = (d: Date, now: Date) => (now.getTime() - d.getTime()) / 60000;
const round100 = (n: number) => Math.round(n / 100) * 100;

const NOMBRES = ["Camila", "Javiera", "Sofía", "Martina", "Catalina", "Antonia", "Isidora", "Florencia", "Benjamín", "Vicente", "Tomás", "Joaquín", "Agustín", "Matías", "Lucas", "Maximiliano", "Francisca", "Constanza", "Ignacio", "Felipe"];
const APELLIDOS = ["González", "Muñoz", "Rojas", "Díaz", "Pérez", "Soto", "Contreras", "Silva", "Martínez", "Sepúlveda", "Morales", "Rodríguez", "López", "Fuentes", "Torres", "Araya"];
const CALLES = ["Av. Providencia", "Los Leones", "Pedro de Valdivia", "Manuel Montt", "Irarrázaval", "Av. Italia", "Suecia", "Holanda", "Antonio Varas", "Dublé Almeyda", "Simón Bolívar", "Chile España"];
const NOTAS = ["Sin cebolla por favor", "Tocar el timbre 2 veces", "Dejar en conserjería", "Salsa aparte", "Bien cocido"];

function chile(now: Date) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const g = (t: string) => f.find((x) => x.type === t)?.value || "0";
  const hora = Number(g("hour")) % 24, min = Number(g("minute"));
  // Inicio del día en Chile (como Date UTC): ahora menos las horas y minutos transcurridos.
  const inicioDia = new Date(now.getTime() - (hora * 60 + min) * 60000 - now.getUTCSeconds() * 1000 - now.getUTCMilliseconds());
  return { hora, min, inicioDia };
}

/** Cuánta gente hay según la hora (0 = cerrado). Peaks de almuerzo y cena. */
function afluencia(hora: number, min: number): number {
  const h = hora + min / 60;
  if (h < 11.5 || h >= 23.5) return 0;
  if (h < 12) return 0.35;
  if (h < 15.5) return 1;
  if (h < 19) return 0.45;
  if (h < 22.5) return 1;
  return 0.3;
}

const fono = () => `+569${int(50000000, 99999999)}`;
const nombre = () => `${pick(NOMBRES)} ${pick(APELLIDOS)}`;

async function lineas(tx: Tx, rid: string, min: number, max: number): Promise<Linea[]> {
  const platos = await tx.dish.findMany({ where: { restaurantId: rid, isActive: true, deletedAt: null, price: { gt: 0 } }, select: { id: true, name: true, price: true }, take: 200 });
  if (!platos.length) return [];
  const out = new Map<string, Linea>();
  const n = int(min, max);
  for (let i = 0; i < n; i++) {
    const d = pick(platos);
    const x = out.get(d.id) || { id: d.id, name: d.name, price: Math.round(d.price), qty: 0 };
    x.qty += chance(0.15) ? 2 : 1;
    out.set(d.id, x);
  }
  return [...out.values()];
}
const itemsPos = (ls: Linea[]) => ls.map((l) => ({ productName: l.name, quantity: l.qty, unit_price: l.price, options: [], product_id: l.id }));
const itemsOnline = (ls: Linea[]) => ls.map((l) => ({ dishId: l.id, dishName: l.name, name: l.name, quantity: l.qty, unit_price: l.price, unitTotal: l.price, options: [], product_id: l.id }));
const subtotal = (ls: Linea[]) => ls.reduce((s, l) => s + l.price * l.qty, 0);

type Local = { id: string; name: string; mesas: string[]; garzones: string[]; drivers: { id: string; displayName: string }[]; lat: number; lng: number };

async function cargarLocal(tx: Tx, rid: string): Promise<Local | null> {
  const rest = await tx.restaurant.findUnique({ where: { id: rid }, select: { id: true, name: true } });
  if (!rest) return null;
  const [mesas, staff, drivers, centro] = await Promise.all([
    tx.posTable.findMany({ where: { restaurantId: rid, active: true, splitFrom: null }, select: { label: true, number: true }, orderBy: { number: "asc" } }),
    tx.posStaff.findMany({ where: { restaurantId: rid, active: true, role: "garzon" }, select: { name: true } }),
    tx.driver.findMany({ where: { restaurantId: rid, active: true, role: "driver" }, select: { id: true, displayName: true } }),
    tx.posOrder.aggregate({ where: { restaurantId: rid, customerLat: { not: null } }, _avg: { customerLat: true, customerLng: true } }),
  ]);
  return {
    id: rest.id, name: rest.name,
    mesas: mesas.map((m) => m.label || String(m.number)),
    garzones: staff.map((s) => s.name).length ? staff.map((s) => s.name) : ["Camila"],
    drivers,
    lat: centro._avg.customerLat ?? -33.4263, lng: centro._avg.customerLng ?? -70.617,
  };
}

async function siguienteNumero(tx: Tx, rid: string): Promise<number> {
  const m = await tx.onlineOrder.aggregate({ where: { restaurantId: rid, source: "ecommerce" }, _max: { orderNumber: true } });
  return (m._max.orderNumber || 1000) + 1;
}

// ── Crear ───────────────────────────────────────────────────────────────────────────────────────────

async function nuevoOnline(tx: Tx, L: Local, now: Date, tipo: "tienda" | "wsp" | "mostrador", quien?: { nombre: string; fono?: string | null }): Promise<{ ooId: string; pago: number } | null> {
  const ls = await lineas(tx, L.id, quien ? 2 : 1, 4);
  if (!ls.length) return null;
  const sub = subtotal(ls);
  const delivery = tipo !== "mostrador" && chance(0.6);
  const fee = delivery ? pick([1990, 2490, 2990]) : 0;
  const total = sub + fee;
  const cliente = quien?.nombre || (tipo === "mostrador" && chance(0.4) ? "Venta rápida" : nombre());
  const phone = quien?.fono || fono();
  const plan: Plan = { prep: int(12, 24), espera: int(1, 5), viaje: int(10, 22), driverId: delivery && L.drivers.length ? pick(L.drivers).id : null };
  const metodo = tipo === "tienda" ? (chance(0.7) ? "webpay" : pick(["transferencia", "efectivo"])) : tipo === "wsp" ? pick(["transferencia", "efectivo"]) : pick(["debito", "credito", "efectivo"]);
  const pagado = metodo === "webpay" || tipo === "mostrador";
  const direccion = delivery ? `${pick(CALLES)} ${int(100, 3500)}` : null;
  const lat = delivery ? L.lat + (r() - 0.5) * 0.03 : null, lng = delivery ? L.lng + (r() - 0.5) * 0.03 : null;
  const ooId = uid("oo");
  const ts = now.toISOString();

  if (tipo === "wsp") {
    // Pedidos Wsp: el pedido llega por aceptar y se gestiona en su sección (no pasa al POS).
    await tx.onlineOrder.create({
      data: {
        id: ooId, restaurantId: L.id, customerName: cliente, customerPhone: phone, customerEmail: null,
        orderType: delivery ? "DELIVERY" : "PICKUP", deliveryAddress: direccion, paymentMethod: metodo,
        items: itemsOnline(ls) as Prisma.InputJsonValue, total, deliveryFee: fee, status: "PENDING",
        statusHistory: [{ status: "PENDING", ts }] as Prisma.InputJsonValue, paymentStatus: "pending",
        source: "pedir-online", channel: "online", printedAt: now, surveySentAt: now, notes: chance(0.15) ? pick(NOTAS) : null,
        createdAt: now,
      },
    });
    return { ooId, pago: sub };
  }

  const orderNumber = await siguienteNumero(tx, L.id);
  await tx.onlineOrder.create({
    data: {
      id: ooId, restaurantId: L.id, customerName: cliente, customerPhone: phone, customerEmail: null,
      orderType: delivery ? "DELIVERY" : "PICKUP", deliveryAddress: direccion, paymentMethod: metodo,
      items: itemsOnline(ls) as Prisma.InputJsonValue, total, deliveryFee: fee, status: "PREPARING",
      statusHistory: [{ status: "PENDING", ts }, { status: "ACCEPTED", ts }, { status: "PREPARING", ts }] as Prisma.InputJsonValue,
      paymentStatus: pagado ? "paid" : "pending", paymentGateway: metodo === "webpay" ? "webpay" : null, paidAt: metodo === "webpay" ? now : null,
      source: "ecommerce", channel: tipo === "tienda" ? "online" : "manual", fromApp: tipo === "tienda" && chance(0.25),
      orderNumber, printedAt: now, surveySentAt: now, promisedMinutes: delivery ? 45 : 25, notes: chance(0.12) ? pick(NOTAS) : null,
      createdAt: now,
    },
  });
  const vendor = tipo === "tienda" ? `QC-${L.name}-Web` : `QC-${L.name}`;
  await tx.posOrder.create({
    data: {
      id: uid("po"), restaurantId: L.id, externalId: `oo-${ooId}`, provider: "ecommerce", posStatus: "preparing", opsStage: "preparing",
      saleType: delivery ? "delivery" : tipo === "mostrador" && cliente === "Venta rápida" ? "quick" : "pickup", isDelivery: delivery,
      customerName: cliente, customerPhone: phone, customerEmail: "", addressLine: direccion || "", customerLat: lat, customerLng: lng,
      totalAmount: total, paidAmount: pagado ? total : 0, deliveryFee: fee, vendorName: vendor, orderReference: null,
      promisedMinutes: delivery ? 45 : 25,
      items: itemsPos(ls) as Prisma.InputJsonValue,
      rawPayload: {
        vivo: plan,
        ...(metodo === "webpay" ? { webPayment: { method: "webpay", at: ts } } : {}),
        ...(pagado && metodo !== "webpay" ? { posPayment: { method: metodo, parts: [{ method: metodo, amount: total, received: total, change: 0 }], received: total, tip: 0, change: 0, at: ts, by: "Caja", origin: "caja", balance: 0 } } : {}),
      } as Prisma.InputJsonValue,
      createdAt: now,
    },
  });
  return { ooId, pago: sub };
}

// ── Cliente recuperado (dueño, dic 2026): al mostrar la demo, la notificación «Recuperaste a …» tiene que estar
// siempre fresca. Cada día vuelve un cliente perdido de la demo con su cupón (desde las 8 de la mañana) y otro en la
// noche: pide por la tienda online y queda su RecoveryEnrollment «converted» (qcvivo_, se borra al cambiar el día).
// Status «converted» y sin scheduledFor: ningún cron de recuperación lo toma ni manda correos.
async function recuperarCliente(tx: Tx, L: Local, now: Date, hora: number, inicioDia: Date): Promise<boolean> {
  const meta = hora >= 19 ? 2 : hora >= 8 ? 1 : 0; // desde las 8: las visitas de venta suelen ser en la mañana
  if (!meta) return false;
  const hoy = await tx.recoveryEnrollment.findMany({ where: { restaurantId: L.id, id: { startsWith: P }, convertedAt: { gte: inicioDia } }, select: { customerEmail: true } });
  if (hoy.length >= meta || !chance(0.2)) return false;
  // Un cliente perdido de los datos generados que todavía no ha vuelto (ni hoy ni antes).
  const ya = new Set(hoy.map((x) => x.customerEmail));
  const convertidos = await tx.recoveryEnrollment.findMany({ where: { restaurantId: L.id, convertedAt: { not: null } }, select: { customerEmail: true } });
  convertidos.forEach((x) => ya.add(x.customerEmail));
  const perdidos = (await tx.recoveryEnrollment.findMany({ where: { restaurantId: L.id, id: { startsWith: "qcdemo_" }, automation: { in: ["recovery_incentive", "abandonment_survey"] }, convertedAt: null }, select: { customerEmail: true, customerName: true, customerPhone: true, contextJson: true }, take: 200 })).filter((x) => !ya.has(x.customerEmail));
  const c = perdidos.length ? pick(perdidos) : null;
  const nombreC = c?.customerName || nombre();
  const o = await nuevoOnline(tx, L, now, "tienda", { nombre: nombreC, fono: c?.customerPhone });
  if (!o) return false;
  const dias = Number((c?.contextJson as { daysSince?: number } | null)?.daysSince) || int(45, 95);
  const enviado = new Date(now.getTime() - int(2, 6) * 86400000);
  await tx.recoveryEnrollment.create({
    data: {
      id: uid("rcv"), restaurantId: L.id, customerEmail: c?.customerEmail || `${nombreC.split(" ")[0].toLowerCase()}.${int(10, 99)}@demo.quierocomer.cl`,
      customerPhone: c?.customerPhone || null, customerName: nombreC, automation: "recovery_incentive", status: "converted",
      couponCode: `VUELVE-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      sentAt: enviado, openedAt: addMin(enviado, int(60, 600)), clickedAt: addMin(enviado, int(620, 900)),
      convertedAt: now, convertedOrderId: o.ooId,
      contextJson: { daysSince: dias, orders: Math.max(1, Number((c?.contextJson as { orders?: number } | null)?.orders) || int(2, 6)) },
      createdAt: now,
    },
  });
  return true;
}

async function abrirMesa(tx: Tx, L: Local, now: Date, ocupadas: Set<string>) {
  const libres = L.mesas.filter((m) => !ocupadas.has(m));
  if (!libres.length) return;
  const mesa = pick(libres);
  const covers = chance(0.2) ? 1 : chance(0.5) ? 2 : int(3, 6);
  const ls = await lineas(tx, L.id, Math.max(1, covers), covers + 2);
  if (!ls.length) return;
  const total = subtotal(ls);
  const garzon = pick(L.garzones);
  const estadia = int(40, 85);
  const plan: Plan = { prep: int(12, 22), espera: 0, viaje: 0, ronda: chance(0.6) ? int(15, 30) : undefined, cuenta: estadia - int(5, 10), estadia, propina: chance(0.75) ? 0.1 : 0, metodo: pick(["debito", "debito", "credito", "efectivo", "transferencia"]) };
  const ooId = uid("oo");
  const ts = now.toISOString();
  await tx.onlineOrder.create({
    data: {
      id: ooId, restaurantId: L.id, customerName: `Mesa ${mesa}`, customerPhone: "", customerEmail: null, orderType: "PICKUP",
      deliveryAddressParts: { dineIn: true, tableLabel: mesa, covers, garzon } as Prisma.InputJsonValue,
      paymentMethod: "efectivo", items: itemsOnline(ls) as Prisma.InputJsonValue, total, status: "PREPARING",
      statusHistory: [{ status: "ACCEPTED", ts }, { status: "PREPARING", ts }] as Prisma.InputJsonValue, paymentStatus: "pending",
      source: "ecommerce", channel: "manual", orderNumber: await siguienteNumero(tx, L.id), printedAt: now, surveySentAt: now, createdAt: now,
    },
  });
  await tx.posOrder.create({
    data: {
      id: uid("po"), restaurantId: L.id, externalId: `oo-${ooId}`, provider: "ecommerce", posStatus: "preparing", opsStage: "preparing",
      saleType: "dine-in", isDelivery: false, tableLabel: mesa, customerName: "", customerPhone: "", customerEmail: "",
      totalAmount: total, paidAmount: 0, vendorName: `QC-${L.name}`, orderReference: null,
      items: itemsPos(ls) as Prisma.InputJsonValue,
      rawPayload: { vivo: plan, mesa: { covers, garzon }, rounds: [{ at: ts, by: garzon, items: itemsPos(ls) }] } as Prisma.InputJsonValue,
      createdAt: now,
    },
  });
  // Escanearon el QR de la mesa para mirar la carta.
  if (chance(0.7)) await escaneo(tx, L, now);
}

async function escaneo(tx: Tx, L: Local, now: Date) {
  const platos = await tx.dish.findMany({ where: { restaurantId: L.id, isActive: true, deletedAt: null }, select: { id: true }, take: 100 });
  if (!platos.length) return;
  const gid = uid("g"), sid = uid("se");
  const vistas = int(1, 6);
  const vistos = Array.from({ length: vistas }, () => ({ dishId: pick(platos).id, detailMs: int(2000, 25000) }));
  await tx.guestProfile.create({ data: { id: gid, deviceType: "mobile", createdAt: now } as Prisma.GuestProfileUncheckedCreateInput });
  await tx.session.create({
    data: {
      id: sid, guestId: gid, restaurantId: L.id, startedAt: now, endedAt: addMin(now, vistas), durationMs: vistas * int(20000, 70000),
      isQrScan: true, deviceType: "mobile", language: "es", viewUsed: "premium", dishesViewed: vistos as Prisma.InputJsonValue, isBot: false,
    } as Prisma.SessionUncheckedCreateInput,
  });
  await tx.statEvent.createMany({
    data: [
      { restaurantId: L.id, eventType: "SESSION_START", sessionId: sid, dbSessionId: sid, guestId: gid, createdAt: now },
      { restaurantId: L.id, eventType: "QR_SCAN", sessionId: sid, dbSessionId: sid, guestId: gid, createdAt: now },
      ...vistos.map((v, i) => ({ restaurantId: L.id, eventType: "DISH_VIEW" as const, sessionId: sid, dbSessionId: sid, guestId: gid, dishId: v.dishId, createdAt: new Date(now.getTime() + (i + 1) * 20000) })),
    ],
  });
}

// ── Avanzar ─────────────────────────────────────────────────────────────────────────────────────────

const ESTADO_OO: Record<string, string> = { preparing: "PREPARING", ready: "READY", out_for_delivery: "IN_DELIVERY", delivered: "DONE" };

async function syncOnline(tx: Tx, externalId: string, stage: string, now: Date, pagado: boolean) {
  if (!externalId.startsWith("oo-")) return;
  const id = externalId.slice(3);
  const oo = await tx.onlineOrder.findUnique({ where: { id }, select: { statusHistory: true } });
  if (!oo) return;
  const st = ESTADO_OO[stage];
  const hist = Array.isArray(oo.statusHistory) ? (oo.statusHistory as Prisma.JsonArray) : [];
  await tx.onlineOrder.update({ where: { id }, data: { status: st, statusHistory: [...hist, { status: st, ts: now.toISOString() }] as Prisma.InputJsonValue, ...(pagado ? { paymentStatus: "paid" } : {}) } });
}

async function avanzar(tx: Tx, L: Local, now: Date) {
  const activos = await tx.posOrder.findMany({
    where: { restaurantId: L.id, id: { startsWith: P }, opsStage: { not: "delivered" }, posStatus: { not: "canceled" } },
    select: { id: true, externalId: true, saleType: true, isDelivery: true, opsStage: true, createdAt: true, opsReadyForDeliveryAt: true, opsDispatchedAt: true, totalAmount: true, paidAmount: true, items: true, rawPayload: true },
  });
  for (const o of activos) {
    const raw = (o.rawPayload || {}) as Record<string, unknown> & { vivo?: Plan; mesa?: Record<string, unknown>; rounds?: unknown[] };
    const plan = raw.vivo;
    if (!plan) continue;
    const t = minDesde(o.createdAt, now);

    if (o.saleType === "dine-in") {
      const mesa = raw.mesa || {};
      // Segunda ronda (bebidas o postres).
      if (plan.ronda && t >= plan.ronda && !(raw.rounds && raw.rounds.length > 1)) {
        const ls = await lineas(tx, L.id, 1, 3);
        if (ls.length) {
          const items = [...((o.items as unknown[]) || []), ...itemsPos(ls)];
          await tx.posOrder.update({ where: { id: o.id }, data: { items: items as Prisma.InputJsonValue, totalAmount: o.totalAmount + subtotal(ls), rawPayload: { ...raw, rounds: [...(raw.rounds || []), { at: now.toISOString(), by: mesa.garzon, items: itemsPos(ls) }] } as Prisma.InputJsonValue } });
        }
        continue;
      }
      // Platos servidos: la cocina los marca listos.
      if (!o.opsReadyForDeliveryAt && t >= plan.prep) { await tx.posOrder.update({ where: { id: o.id }, data: { opsReadyForDeliveryAt: now } }); continue; }
      // Piden la cuenta.
      if (plan.cuenta && t >= plan.cuenta && !mesa.billRequestedAt) {
        await tx.posOrder.update({ where: { id: o.id }, data: { rawPayload: { ...raw, mesa: { ...mesa, billRequestedAt: now.toISOString() } } as Prisma.InputJsonValue } });
        continue;
      }
      // Se cobra y se libera la mesa.
      if (plan.estadia && t >= plan.estadia) {
        const propina = plan.propina ? round100(o.totalAmount * plan.propina) : 0;
        const total = o.totalAmount + propina;
        const metodo = plan.metodo || "debito";
        const recibido = metodo === "efectivo" ? Math.ceil(total / 1000) * 1000 : total;
        await tx.posOrder.update({
          where: { id: o.id },
          data: {
            paidAmount: total, totalAmount: total, tipAmount: propina, changeAmount: recibido - total, opsStage: "delivered", posStatus: "delivered", opsDeliveredAt: now, completedAt: now,
            rawPayload: { ...raw, posPayment: { method: metodo, parts: [{ method: metodo, amount: total, received: recibido, change: recibido - total }], received: recibido, tip: propina, discount: 0, change: recibido - total, at: now.toISOString(), by: "Caja", origin: "caja", balance: 0 } } as Prisma.InputJsonValue,
          },
        });
        await syncOnline(tx, o.externalId, "delivered", now, true);
      }
      continue;
    }

    // Delivery y retiro.
    if (o.opsStage === "preparing" && t >= plan.prep) {
      await tx.posOrder.update({ where: { id: o.id }, data: { opsStage: "ready", posStatus: "ready", opsReadyForDeliveryAt: now } });
      await syncOnline(tx, o.externalId, "ready", now, false);
    } else if (o.opsStage === "ready" && o.isDelivery && o.opsReadyForDeliveryAt && minDesde(o.opsReadyForDeliveryAt, now) >= plan.espera) {
      const drv = L.drivers.find((d) => d.id === plan.driverId) || (L.drivers.length ? pick(L.drivers) : null);
      await tx.posOrder.update({ where: { id: o.id }, data: { opsStage: "out_for_delivery", posStatus: "on_the_way", opsDispatchedAt: now, assignedDriverId: drv?.id ?? null, assignedTo: drv?.displayName ?? null, isAssigned: !!drv } });
      await syncOnline(tx, o.externalId, "out_for_delivery", now, false);
    } else if ((o.opsStage === "out_for_delivery" && o.opsDispatchedAt && minDesde(o.opsDispatchedAt, now) >= plan.viaje) || (o.opsStage === "ready" && !o.isDelivery && o.opsReadyForDeliveryAt && minDesde(o.opsReadyForDeliveryAt, now) >= int(4, 12))) {
      const pagar = o.paidAmount < o.totalAmount;
      const metodo = pick(["efectivo", "debito", "transferencia"]);
      await tx.posOrder.update({
        where: { id: o.id },
        data: {
          opsStage: "delivered", posStatus: "delivered", opsDeliveredAt: now, completedAt: now,
          ...(pagar ? { paidAmount: o.totalAmount, rawPayload: { ...raw, posPayment: { method: metodo, parts: [{ method: metodo, amount: o.totalAmount, received: o.totalAmount, change: 0 }], received: o.totalAmount, tip: 0, change: 0, at: now.toISOString(), by: "Caja", origin: "caja", balance: 0 } } as Prisma.InputJsonValue } : {}),
        },
      });
      await syncOnline(tx, o.externalId, "delivered", now, true);
    }
  }

  // Pedidos Wsp: se aceptan, se preparan y se entregan.
  const wsp = await tx.onlineOrder.findMany({ where: { restaurantId: L.id, id: { startsWith: P }, source: "pedir-online", status: { notIn: ["DONE", "CANCELLED"] } }, select: { id: true, status: true, orderType: true, createdAt: true, statusHistory: true } });
  for (const w of wsp) {
    const t = minDesde(w.createdAt, now);
    const sig = w.status === "PENDING" && t >= 3 ? "ACCEPTED" : w.status === "ACCEPTED" && t >= 5 ? "PREPARING" : w.status === "PREPARING" && t >= 22 ? (w.orderType === "DELIVERY" ? "IN_DELIVERY" : "READY") : (w.status === "IN_DELIVERY" && t >= 40) || (w.status === "READY" && t >= 30) ? "DONE" : null;
    if (!sig) continue;
    const hist = Array.isArray(w.statusHistory) ? (w.statusHistory as Prisma.JsonArray) : [];
    await tx.onlineOrder.update({ where: { id: w.id }, data: { status: sig, statusHistory: [...hist, { status: sig, ts: now.toISOString() }] as Prisma.InputJsonValue, ...(sig === "DONE" ? { paymentStatus: "paid" } : {}) } });
  }

  // El garzón responde las llamadas en 1 a 3 minutos.
  await tx.waiterCall.updateMany({ where: { restaurantId: L.id, answeredAt: null, calledAt: { lt: addMin(now, -int(1, 3)) } }, data: { answeredAt: now } });
}

// ── Limpieza ────────────────────────────────────────────────────────────────────────────────────────

/** Cierra lo que quedó «en curso» de los datos generados (congelado a la hora en que se generaron). */
async function cerrarCongelados(tx: Tx, rid: string, now: Date) {
  const viejo = addMin(now, -90);
  const pos = await tx.posOrder.findMany({
    where: { restaurantId: rid, id: { startsWith: "qcdemo_" }, opsStage: { not: "delivered" }, posStatus: { not: "canceled" }, createdAt: { lt: viejo } },
    select: { id: true, createdAt: true, totalAmount: true },
  });
  for (const o of pos) {
    const fin = addMin(o.createdAt, 45);
    await tx.posOrder.update({ where: { id: o.id }, data: { opsStage: "delivered", posStatus: "delivered", paidAmount: o.totalAmount, opsDeliveredAt: fin, completedAt: fin, opsReadyForDeliveryAt: addMin(o.createdAt, 18) } });
  }
  await tx.onlineOrder.updateMany({
    where: { restaurantId: rid, id: { startsWith: "qcdemo_" }, status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY"] }, createdAt: { lt: viejo } },
    data: { status: "DONE", paymentStatus: "paid" },
  });
  await tx.waiterCall.updateMany({ where: { restaurantId: rid, answeredAt: null, calledAt: { lt: addMin(now, -15) } }, data: { answeredAt: now } });
  await tx.queueEntry.updateMany({ where: { restaurantId: rid, id: { startsWith: "qcdemo_" }, status: { in: ["WAITING", "NEAR", "CALLED"] }, createdAt: { lt: viejo } }, data: { status: "DONE" } });
}

/** Borra las filas qcvivo_ de días anteriores (los días pasados los cubren los datos generados). */
async function borrarDiasAnteriores(tx: Tx, rid: string, inicioDia: Date) {
  const w = { restaurantId: rid, id: { startsWith: P }, createdAt: { lt: inicioDia } };
  await tx.posOrder.deleteMany({ where: w });
  await tx.onlineOrder.deleteMany({ where: w });
  await tx.waiterCall.deleteMany({ where: { restaurantId: rid, id: { startsWith: P }, calledAt: { lt: inicioDia } } });
  await tx.recoveryEnrollment.deleteMany({ where: w });
  const ses = await tx.session.findMany({ where: { restaurantId: rid, id: { startsWith: P }, startedAt: { lt: inicioDia } }, select: { id: true, guestId: true } });
  if (ses.length) {
    await tx.statEvent.deleteMany({ where: { restaurantId: rid, dbSessionId: { in: ses.map((s) => s.id) } } });
    await tx.session.deleteMany({ where: { id: { in: ses.map((s) => s.id) } } });
    await tx.guestProfile.deleteMany({ where: { id: { in: ses.map((s) => s.guestId).filter((g) => g.startsWith(P)) } } });
  }
}

// ── Tick ────────────────────────────────────────────────────────────────────────────────────────────

export type ResultadoVivo = { locales: number; creados: number; omitido?: string };

/** `soloIds` es para pruebas en una base local; en producción siempre son los locales del manifiesto. */
export async function demoVivoTick(now = new Date(), soloIds?: string[]): Promise<ResultadoVivo> {
  const ids = soloIds ?? ((manifiesto as unknown as { tablas: Record<string, string[]> }).tablas.Restaurant || []).filter((x) => x.startsWith("qcdemo_"));
  const { hora, min, inicioDia } = chile(now);
  const af = afluencia(hora, min);
  return prisma.$transaction(async (tx) => {
    const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(${CANDADO}) AS ok`;
    if (!ok) return { locales: 0, creados: 0, omitido: "otro tick en curso" };
    let creados = 0;
    for (const rid of ids) {
      const L = await cargarLocal(tx, rid);
      if (!L) continue;
      await borrarDiasAnteriores(tx, rid, inicioDia);
      await cerrarCongelados(tx, rid, now);
      await avanzar(tx, L, now);
      if (await recuperarCliente(tx, L, now, hora, inicioDia)) creados++;
      if (!af) continue;

      // Entra gente: probabilidades por minuto, más altas en almuerzo y cena.
      if (chance(0.09 * af)) { await nuevoOnline(tx, L, now, "tienda"); creados++; }
      if (chance(0.05 * af)) { await nuevoOnline(tx, L, now, "mostrador"); creados++; }
      if (chance(0.025 * af)) { await nuevoOnline(tx, L, now, "wsp"); creados++; }
      const abiertas = await tx.posOrder.findMany({ where: { restaurantId: rid, saleType: "dine-in", opsStage: { not: "delivered" }, posStatus: { not: "canceled" }, tableLabel: { not: null } }, select: { tableLabel: true } });
      const ocupadas = new Set(abiertas.map((a) => (a.tableLabel || "").trim()));
      if (ocupadas.size < Math.ceil(L.mesas.length * 0.65 * af) && chance(0.2 * af)) { await abrirMesa(tx, L, now, ocupadas); creados++; }
      if (ocupadas.size && chance(0.03)) await tx.waiterCall.create({ data: { id: uid("wc"), restaurantId: rid, tableName: `Mesa ${pick([...ocupadas])}`, calledAt: now } });
      if (chance(0.04 * af)) await escaneo(tx, L, now);
    }
    return { locales: ids.length, creados };
  }, { maxWait: 10_000, timeout: 50_000 });
}
