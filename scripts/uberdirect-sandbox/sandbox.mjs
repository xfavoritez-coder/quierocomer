#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
//  Uber Direct — autotest de SANDBOX contra la Certification Checklist.
//
//  Corre cada caso de la checklist contra el sandbox de Uber Direct usando las
//  credenciales de prueba (dashboard → Developer). NO toca la base de datos ni
//  nada de producción: hace llamadas directas a la API de Uber.
//
//  Credenciales por env (ver README):
//    UBER_DIRECT_CUSTOMER_ID, UBER_DIRECT_CLIENT_ID, UBER_DIRECT_CLIENT_SECRET
//
//  Uso:
//    node --env-file=.env.uberdirect scripts/uberdirect-sandbox/sandbox.mjs <cmd>
//  Comandos: token | quote | create | discard | no-courier | robo | robo-unhappy
//            | get <id> | cancel <id> | cert   (cert = corre toda la batería)
// ═══════════════════════════════════════════════════════════════════════════

import { randomUUID } from "crypto";

const LOGIN_URL = "https://login.uber.com/oauth/v2/token";
const API_BASE = "https://api.uber.com/v1";

const CUSTOMER_ID = process.env.UBER_DIRECT_CUSTOMER_ID;
const CLIENT_ID = process.env.UBER_DIRECT_CLIENT_ID;
const CLIENT_SECRET = process.env.UBER_DIRECT_CLIENT_SECRET;

if (!CUSTOMER_ID || !CLIENT_ID || !CLIENT_SECRET) {
  console.error("✗ Faltan credenciales. Define UBER_DIRECT_CUSTOMER_ID, UBER_DIRECT_CLIENT_ID y UBER_DIRECT_CLIENT_SECRET (ver README).");
  process.exit(1);
}

// ── Direcciones de prueba en Santiago (estructuradas + lat/long) ──────────────
const addr = (street, city = "Santiago") =>
  JSON.stringify({ street_address: [street], city, state: "Región Metropolitana", zip_code: "", country: "CL" });

const PICKUP = {
  name: "Local de prueba QuieroComer",
  address: addr("Av. Providencia 2594"),
  phone: "+56912345678",
  lat: -33.4186, lng: -70.6062,
  notes: "Local 12, retirar en el mesón de delivery",
};
const DROPOFF = {
  name: "Cliente de prueba",
  address: addr("Av. Apoquindo 4800"),
  phone: "+56987654321",
  lat: -33.4089, lng: -70.5700,
  notes: "Depto 302, timbre B, dejar en conserjería si no contestan",
};

// ── Token OAuth: se pide UNA vez y se reusa (caso 1 de la checklist) ──────────
let _token = null;
async function token() {
  if (_token) return _token;
  const res = await fetch(LOGIN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: "client_credentials",
      scope: "eats.deliveries",
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`OAuth falló: HTTP ${res.status} ${JSON.stringify(data)}`);
  _token = data.access_token;
  return _token;
}

async function api(path, { method = "GET", body } = {}) {
  const t = await token();
  const res = await fetch(`${API_BASE}/customers/${CUSTOMER_ID}${path}`, {
    method,
    headers: { Authorization: `Bearer ${t}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// ── Payloads ─────────────────────────────────────────────────────────────────

// Quote con ambas direcciones estructuradas + lat/long (casos 2–7).
function quoteBody() {
  return {
    pickup_address: PICKUP.address,
    pickup_latitude: PICKUP.lat,
    pickup_longitude: PICKUP.lng,
    dropoff_address: DROPOFF.address,
    dropoff_latitude: DROPOFF.lat,
    dropoff_longitude: DROPOFF.lng,
  };
}

// Create Delivery COMPLETO: incluye todos los campos que certifica Uber
// (casos 3,4,5,6,7,8,9,10,13,14,15,16,17,18,19,20,21,22,23,24).
// `extra` permite inyectar test_specifications (robocourier) o cambiar acciones.
function deliveryBody(extra = {}) {
  const ext = randomUUID().slice(0, 8);
  // Dos ítems con precio UNITARIO que suman el total (reembolso parcial + total).
  const items = [
    { name: "Hand Roll Palmito", quantity: 2, size: "small", price: 4500 },
    { name: "Bebida lata", quantity: 1, size: "small", price: 1500 },
  ];
  const total = items.reduce((s, it) => s + it.price * it.quantity, 0); // 10500
  return {
    pickup_name: PICKUP.name,
    pickup_address: PICKUP.address,
    pickup_phone_number: PICKUP.phone,
    pickup_latitude: PICKUP.lat,
    pickup_longitude: PICKUP.lng,
    pickup_notes: PICKUP.notes,
    dropoff_name: DROPOFF.name,
    dropoff_address: DROPOFF.address,
    dropoff_phone_number: DROPOFF.phone,
    dropoff_latitude: DROPOFF.lat,
    dropoff_longitude: DROPOFF.lng,
    dropoff_notes: DROPOFF.notes,
    manifest_items: items,
    manifest_total_value: total,
    manifest_reference: `TEST-${ext}`,       // visible al courier
    external_id: `qc-cert-${ext}`,            // id interno
    external_store_id: "qc-store-cert",       // mapea la tienda
    idempotency_key: randomUUID(),            // evita duplicados en reintentos
    deliverable_action: "deliverable_action_meet_at_door",
    undeliverable_action: "return",           // si no se puede entregar: devolver al local
    pickup_ready_dt: new Date().toISOString(),
    pickup_verification: { picture: true },
    dropoff_verification: { pincode: { enabled: true }, picture: true },
    ...extra,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (d) => ({ id: d?.id, status: d?.status, fee: d?.fee, tracking: d?.tracking_url });

// ── Comandos individuales ─────────────────────────────────────────────────────
async function cmdToken() {
  await token();
  console.log("✓ OAuth OK — token obtenido y cacheado (se reusa en toda la corrida).");
}

async function cmdQuote() {
  const r = await api("/delivery_quotes", { method: "POST", body: quoteBody() });
  if (!r.ok) throw new Error(`Quote HTTP ${r.status}: ${JSON.stringify(r.data)}`);
  console.log(`✓ Quote OK — fee ${r.data.fee} · duración ${r.data.duration ?? "?"} · id ${r.data.id}`);
  return r.data;
}

async function createDelivery(extra = {}, label = "Create Delivery") {
  const r = await api("/deliveries", { method: "POST", body: deliveryBody(extra) });
  if (!r.ok || !r.data.id) throw new Error(`${label} HTTP ${r.status}: ${JSON.stringify(r.data)}`);
  console.log(`✓ ${label} OK —`, short(r.data));
  return r.data;
}

async function cmdGet(id) {
  const r = await api(`/deliveries/${id}`);
  if (!r.ok) throw new Error(`Get HTTP ${r.status}: ${JSON.stringify(r.data)}`);
  console.log("✓ Get Delivery —", short(r.data));
  return r.data;
}

async function cmdCancel(id) {
  const r = await api(`/deliveries/${id}/cancel`, { method: "POST" });
  if (!r.ok) throw new Error(`Cancel HTTP ${r.status}: ${JSON.stringify(r.data)}`);
  console.log(`✓ Cancel OK — ${id}`);
  return r.data;
}

// Robocourier recorre todo el ciclo (asignado → retiro → entrega) ~30s por paso.
// Hacemos polling de Get Delivery para VER las transiciones (y de paso Uber dispara
// los webhooks hacia la URL configurada en el dashboard).
async function pollLifecycle(id, { steps = 10, everyMs = 15000 } = {}) {
  let last = "";
  for (let i = 0; i < steps; i++) {
    const r = await api(`/deliveries/${id}`);
    const st = r.data?.status;
    if (st && st !== last) { console.log(`   · ${new Date().toLocaleTimeString()}  status = ${st}`); last = st; }
    if (["delivered", "canceled", "returned"].includes(st)) break;
    await sleep(everyMs);
  }
  return last;
}

async function cmdRobo() {
  const d = await createDelivery({ test_specifications: { robo_courier_specification: { mode: "auto" } } }, "Create Delivery + RoboCourier (happy path)");
  console.log("   Siguiendo el ciclo (~2–3 min)…");
  const final = await pollLifecycle(d.id);
  console.log(`✓ RoboCourier happy path terminó en: ${final}`);
  return d;
}

async function cmdRoboUnhappy() {
  const d = await createDelivery(
    { test_specifications: { robo_courier_specification: { mode: "auto", cancel_reason: "cannot_access_customer_location" } } },
    "Create Delivery + RoboCourier (unhappy: cannot_access_customer_location)",
  );
  console.log("   Siguiendo el ciclo (el courier cancelará cerca del dropoff)…");
  const final = await pollLifecycle(d.id);
  console.log(`✓ RoboCourier unhappy path terminó en: ${final} (undeliverable_action=return → debería volver al local)`);
  return d;
}

async function cmdDiscard() {
  // Caso 11: undeliverable_action = discard.
  const d = await createDelivery({ undeliverable_action: "discard" }, "Create Delivery (undeliverable_action=discard)");
  console.log("   (creado con discard; lo cancelamos para no dejarlo colgado)");
  await cmdCancel(d.id);
  return d;
}

async function cmdNoCourier() {
  // Caso 12: sin robocourier → simula que no hay courier; auto-cancela a los ~90 min.
  const d = await createDelivery({}, "Create Delivery sin RoboCourier (no courier available)");
  console.log("   Sin courier asignado; Uber lo auto-cancela a los ~90 min. Lo cancelamos ahora para limpiar.");
  await cmdCancel(d.id);
  return d;
}

// ── Batería completa de certificación ─────────────────────────────────────────
async function cmdCert() {
  const results = [];
  const run = async (label, fn) => {
    try { await fn(); results.push([label, "PASS"]); }
    catch (e) { results.push([label, "FAIL: " + e.message]); console.error(`✗ ${label}:`, e.message); }
  };

  console.log("\n═══ Uber Direct — autotest de certificación (sandbox) ═══\n");

  await run("1. Token reutilizado (un solo OAuth)", cmdToken);
  await run("2–7. Quote con direcciones estructuradas + lat/long", cmdQuote);

  // Un Create Delivery completo cubre los casos de campos (8–10, 13–24).
  let full;
  await run("8–24. Create Delivery con todos los campos (idempotency, acciones, precios, notas, referencias, verificación foto pickup+dropoff)", async () => {
    full = await createDelivery({}, "Create Delivery (completo)");
  });
  await run("29. Get Delivery", async () => { if (full) await cmdGet(full.id); });
  await run("30. Cancel Active Delivery", async () => { if (full) await cmdCancel(full.id); });

  await run("11. Undeliverable Action = discard", cmdDiscard);
  await run("12. Sin courier disponible (sin RoboCourier)", cmdNoCourier);
  await run("25. Happy path con RoboCourier", cmdRobo);
  await run("26. Unhappy path con RoboCourier (cannot_access_customer_location)", cmdRoboUnhappy);

  console.log("\n═══ Resumen ═══");
  for (const [label, status] of results) {
    console.log(`${status.startsWith("PASS") ? "✓" : "✗"}  ${label}  →  ${status}`);
  }
  console.log(`
Casos 27–28 (webhooks de estado y de courier): se validan con la URL de webhook
configurada en el dashboard de Uber Direct apuntando a:
  https://quierocomer.com/api/ecommerce/uber/webhook
Durante los casos 25/26 (RoboCourier) Uber dispara esos webhooks. Confirma su
recepción en los logs del servidor (o revisa que el pedido cambie de estado).
`);
}

// ── Entry point ───────────────────────────────────────────────────────────────
const [cmd, arg] = process.argv.slice(2);
const run = async () => {
  switch (cmd) {
    case "token": return cmdToken();
    case "quote": return void (await cmdQuote());
    case "create": { const d = await createDelivery({}, "Create Delivery (completo)"); console.log(`\n→ para cancelarlo: … sandbox.mjs cancel ${d.id}`); return; }
    case "discard": return void (await cmdDiscard());
    case "no-courier": return void (await cmdNoCourier());
    case "robo": return void (await cmdRobo());
    case "robo-unhappy": return void (await cmdRoboUnhappy());
    case "get": if (!arg) throw new Error("falta el delivery id"); return void (await cmdGet(arg));
    case "cancel": if (!arg) throw new Error("falta el delivery id"); return void (await cmdCancel(arg));
    case "cert": return cmdCert();
    default:
      console.log("Comandos: token | quote | create | discard | no-courier | robo | robo-unhappy | get <id> | cancel <id> | cert");
  }
};
run().catch((e) => { console.error("✗", e.message); process.exit(1); });
