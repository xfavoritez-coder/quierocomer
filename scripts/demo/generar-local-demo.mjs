// Local demo secreto de QuieroComer («Fuego Demo»): se entra con correo `demo` y contraseña `demo`.
//
// Crea en la base (vía Supabase REST / PostgREST) un dueño, una marca con 2 sucursales y ~90 días de datos
// ficticios para que TODAS las secciones del panel v2 muestren algo con sentido. Solo CREA filas nuevas: no toca
// ninguna fila de otros locales. Todos los ids empiezan con `qcdemo_` y quedan en scripts/demo/manifiesto.json
// (tabla → ids) para poder auditarlos o borrarlos (scripts/demo/borrar-local-demo.mjs).
//
// Datos 100% ficticios: correos @example.com (dominio reservado, RFC 2606), teléfonos +56 9 0000 xxxx, sin
// credenciales de pasarelas, POS, couriers ni WhatsApp. Los datos NO se regeneran: lo que se cambie en el panel
// se queda.
//
// Uso:
//   node scripts/demo/generar-local-demo.mjs --dry     # arma todo y muestra conteos, sin escribir nada
//   node scripts/demo/generar-local-demo.mjs           # escribe en la base (se detiene si el demo ya existe)
//
// Acceso: SUPABASE_REST_URL (por defecto la del proyecto) y el header `apikey`. En el entorno de Claude Code el
// proxy inyecta la clave real (correr con NODE_USE_ENV_PROXY=1 para que fetch de Node use el proxy); en otro
// entorno pasa SUPABASE_KEY por variable de entorno (nunca en el código).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const DRY = process.argv.includes("--dry");
const BASE = process.env.SUPABASE_REST_URL || "https://awbeyxfqtrdfhengabmw.supabase.co/rest/v1";
const KEY = process.env.SUPABASE_KEY || "proxy-injected";
const DIR = path.dirname(fileURLToPath(import.meta.url));
const MANIFIESTO = path.join(DIR, "manifiesto.json");

// ── Identidad del demo ──────────────────────────────────────────────────────────────
const OWNER_EMAIL = "demo";
const OWNER_PASS = "demo";
const BRAND = "Fuego Demo";
const BRAND_SLUG = "fuego-demo";
const COLOR = "#E4572E";
const BRANCHES = [
  { key: "prov", slug: "fuego-demo-providencia", branch: "Providencia", address: "Av. Providencia 1650, Providencia, Santiago", commune: "Providencia", lat: -33.4262, lng: -70.6142, weight: 1, mesas: [["Salón", 10], ["Terraza", 6]] },
  { key: "nunoa", slug: "fuego-demo-nunoa", branch: "Ñuñoa", address: "Av. Irarrázaval 3100, Ñuñoa, Santiago", commune: "Ñuñoa", lat: -33.4547, lng: -70.5978, weight: 0.7, mesas: [["Salón", 8], ["Barra", 4]] },
];
const DIAS = 90;

// ── Utilidades ──────────────────────────────────────────────────────────────────────
const now = new Date();
const DAY = 864e5;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = rng(20261204);
const pick = (a) => a[Math.floor(r() * a.length)];
const between = (a, b) => a + r() * (b - a);
const int = (a, b) => Math.floor(between(a, b + 1));
const chance = (p) => r() < p;
const round100 = (x) => Math.round(x / 100) * 100;
let seq = 0;
const id = (abbr) => `qcdemo_${abbr}_${(++seq).toString(36)}${crypto.randomBytes(6).toString("hex")}`;
const uuid = () => crypto.randomUUID();
const addMin = (d, m) => new Date(d.getTime() + m * 60000);

const fmtParts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" });
const hourIn = (d) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "numeric", hour12: false }).format(d)) % 24;
/** Fecha UTC de «hace `daysAgo` días, a las h:m hora de Chile». */
function chileAt(daysAgo, h, m = 0) {
  const p = fmtParts.format(new Date(now.getTime() - daysAgo * DAY)).split("-").map(Number);
  for (const off of [3, 4]) { const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], h + off, m)); if (hourIn(d) === h % 24) return d; }
  return new Date(Date.UTC(p[0], p[1] - 1, p[2], h + 3, m));
}
const dowAgo = (daysAgo) => new Date(chileAt(daysAgo, 12).getTime()).getUTCDay(); // 0 = domingo (a mediodía Chile = mismo día UTC)
const nowH = hourIn(now);
const nowMin = nowH * 60 + now.getUTCMinutes();
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

// ── Manifiesto y escritura ──────────────────────────────────────────────────────────
const manifiesto = { creadoEn: now.toISOString(), descripcion: "Local demo secreto (correo demo / clave demo). Todas las filas creadas por scripts/demo/generar-local-demo.mjs.", tablas: {} };
const pendientes = []; // [tabla, filas, pk]
const queue = (tabla, filas, pk = "id") => { if (filas.length) pendientes.push([tabla, filas, pk]); };

async function rest(method, pathq, body, extraHeaders = {}) {
  const res = await fetch(`${BASE}/${pathq}`, {
    method,
    headers: { apikey: KEY, "Content-Type": "application/json", ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`${method} ${pathq} → ${res.status}: ${txt.slice(0, 800)}`);
  return txt ? JSON.parse(txt) : null;
}
const guardarManifiesto = () => fs.writeFileSync(MANIFIESTO, JSON.stringify(manifiesto, null, 0).replace(/("tablas":\{)/, "$1\n").replace(/\],"/g, "],\n\"") + "\n");

async function insertar(tabla, filas, pk) {
  // Unión de columnas + `missing=default`: lo que una fila no trae toma el default de la columna.
  const cols = [...new Set(filas.flatMap((f) => Object.keys(f)))].join(",");
  const size = tabla === "StatEvent" || tabla === "Session" || tabla === "GuestProfile" ? 800 : 400;
  for (let i = 0; i < filas.length; i += size) {
    const lote = filas.slice(i, i + size);
    const out = await rest("POST", `${tabla}?columns=${cols}&select=${pk}`, lote, { Prefer: "return=representation,missing=default" });
    const ids = pk === "A,B" ? out.map((x) => `${x.A}|${x.B}`) : out.map((x) => x[pk]);
    (manifiesto.tablas[tabla] ||= []).push(...ids);
    guardarManifiesto();
  }
  console.log(`  ${tabla}: ${filas.length}`);
}

// ════════════════════════════════════════════════════════════════════════════════════
//  DATOS
// ════════════════════════════════════════════════════════════════════════════════════
const T = (d) => d.toISOString();
const createdLocal = chileAt(120, 10, 0);
const ownerId = id("own");

// Dueño (bcrypt de «demo», cost 10, igual que el resto del proyecto).
const owner = {
  id: ownerId, email: OWNER_EMAIL, passwordHash: bcrypt.hashSync(OWNER_PASS, 10), name: "Demo QuieroComer", role: "OWNER", status: "ACTIVE",
  emailVerificado: true, emailVerificadoAt: T(createdLocal), mustChangePassword: false, seenFeatures: [], createdAt: T(createdLocal), updatedAt: T(now),
};

// ── Carta ──────────────────────────────────────────────────────────────────────────
// [nombre, precio, descripción, opciones]
// o: { tags, diet, spicy, gf, lf, mods, pop, soldOut, inactive, app, uber, canal }
const CARTA = [
  { cat: "Para compartir", dishes: [
    ["Tabla Fuego", 18900, "Lomo, longaniza, pollo grillado, queso mantecoso y pebre. Para 2 a 3 personas.", { tags: ["RECOMMENDED"], pop: 6 }],
    ["Empanaditas de queso", 6900, "Seis empanaditas fritas de queso mantecoso con pebre de la casa.", { diet: "VEGETARIAN", pop: 7 }],
    ["Papas fritas rústicas", 4900, "Papas con cáscara, sal de mar y romero. Con mayonesa casera.", { diet: "VEGAN", gf: true, pop: 9 }],
    ["Provoleta a la parrilla", 7900, "Queso provolone fundido con orégano, ají y aceite de oliva.", { diet: "VEGETARIAN", gf: true, pop: 4 }],
    ["Ceviche de reineta", 9900, "Reineta, cebolla morada, cilantro, ají y leche de tigre.", { gf: true, lf: true, spicy: true, pop: 3 }],
    ["Anticuchos de pollo", 8500, "Brochetas de pollo marinado en ají panca, con papas doradas.", { spicy: true, gf: true, pop: 4 }],
  ] },
  { cat: "Sándwiches", dishes: [
    ["Chacarero", 9900, "Lomo de vacuno, porotos verdes, tomate y ají verde en pan frica.", { tags: ["MOST_ORDERED"], spicy: true, mods: ["pan", "extras"], pop: 10, uber: 11400 }],
    ["Barros Luco", 9500, "Lomo de vacuno y queso mantecoso fundido en marraqueta.", { mods: ["pan", "extras"], pop: 6, uber: 10900 }],
    ["Lomito italiano", 9900, "Lomo de cerdo, palta, tomate y mayonesa casera.", { mods: ["pan", "extras"], pop: 7, uber: 11400 }],
    ["Churrasco palta", 9400, "Churrasco de vacuno con palta molida en pan frica.", { mods: ["pan", "extras"], pop: 5 }],
    ["Mechada luco", 9900, "Carne mechada cocida 6 horas con queso fundido.", { mods: ["pan"], pop: 5 }],
    ["Sándwich de seitán", 8900, "Seitán grillado, palta, tomate y mayo de ajo. 100% vegetal.", { diet: "VEGAN", tags: ["NEW"], mods: ["pan"], pop: 3 }],
  ] },
  { cat: "Hamburguesas", dishes: [
    ["Burger Fuego", 10900, "Doble carne, cheddar, jalapeños, cebolla crispy y salsa chipotle.", { tags: ["MOST_ORDERED", "RECOMMENDED"], spicy: true, mods: ["punto", "extras"], pop: 10, uber: 12500, app: 9900 }],
    ["Burger Clásica", 9900, "Carne 180 g, queso, lechuga, tomate y salsa de la casa.", { mods: ["punto", "extras"], pop: 8, uber: 11400 }],
    ["Burger BBQ bacon", 11500, "Carne 180 g, tocino crocante, cheddar y salsa BBQ ahumada.", { mods: ["punto", "extras"], pop: 6, uber: 12900 }],
    ["Burger Veggie", 9900, "Medallón de garbanzos y quinoa, queso, palta y tomate.", { diet: "VEGETARIAN", mods: ["extras"], pop: 3 }],
    ["Burger doble queso", 12900, "Doble carne y doble cheddar fundido, pepinillos y mostaza.", { mods: ["punto", "extras"], pop: 4 }],
  ] },
  { cat: "Parrilla y platos", dishes: [
    ["Lomo vetado a la parrilla", 18900, "300 g de lomo vetado con chimichurri y un acompañamiento a elección.", { tags: ["RECOMMENDED"], gf: true, mods: ["punto", "acomp"], pop: 6 }],
    ["Pollo grillado", 12900, "Trutro deshuesado a la parrilla con un acompañamiento a elección.", { gf: true, mods: ["acomp"], pop: 6 }],
    ["Costillar de cerdo BBQ", 16900, "Costillar cocido a baja temperatura y terminado a la parrilla.", { mods: ["acomp"], pop: 4 }],
    ["Pastel de choclo", 11900, "Pino de carne, pollo, huevo y aceituna, cubierto de pastelera.", { pop: 4 }],
    ["Salmón a la plancha", 15900, "Salmón con costra de hierbas y un acompañamiento a elección.", { gf: true, mods: ["acomp"], pop: 3, soldOut: true }],
    ["Lasaña de verduras", 11500, "Capas de zapallo italiano, berenjena, espinaca y salsa de tomate.", { diet: "VEGETARIAN", pop: 2 }],
  ] },
  { cat: "Ensaladas y bowls", dishes: [
    ["Ensalada César", 8900, "Lechuga, pollo grillado, crutones, parmesano y aderezo césar.", { pop: 4 }],
    ["Bowl de quinoa y palta", 9500, "Quinoa, palta, garbanzos, tomate cherry y aderezo de limón.", { diet: "VEGAN", gf: true, lf: true, tags: ["NEW"], pop: 3, app: 8900 }],
    ["Ensalada chilena", 4500, "Tomate, cebolla en pluma y cilantro.", { diet: "VEGAN", gf: true, lf: true, pop: 5 }],
    ["Bowl teriyaki de pollo", 10500, "Pollo teriyaki, arroz, edamame, zanahoria y sésamo.", { pop: 3 }],
  ] },
  { cat: "Postres", dishes: [
    ["Leche asada", 3900, "Receta de la abuela, con caramelo.", { diet: "VEGETARIAN", pop: 4 }],
    ["Brownie con helado", 4900, "Brownie tibio de chocolate amargo con helado de vainilla.", { diet: "VEGETARIAN", tags: ["RECOMMENDED"], pop: 5 }],
    ["Mote con huesillo", 3500, "Bien helado, como debe ser.", { diet: "VEGAN", lf: true, pop: 3 }],
    ["Torta tres leches", 4500, "Bizcocho húmedo con merengue.", { diet: "VEGETARIAN", pop: 3 }],
    ["Panqueque celestino", 4200, "Panqueque con manjar y azúcar flor. (Fuera de carta por ahora).", { diet: "VEGETARIAN", pop: 1, inactive: true }],
  ] },
  { cat: "Bebidas", drink: true, dishes: [
    ["Bebida en lata", 2000, "Coca-Cola, Coca-Cola Zero, Sprite o Fanta. 350 ml.", { diet: "VEGAN", pop: 9 }],
    ["Jugo natural", 3500, "Frambuesa, mango, piña o naranja.", { diet: "VEGAN", mods: ["sabor", "tamano"], pop: 6 }],
    ["Limonada menta jengibre", 3900, "Limón, menta fresca y jengibre. 500 ml.", { diet: "VEGAN", pop: 5 }],
    ["Cerveza artesanal", 4500, "Rubia, roja o negra de cervecería local. 330 ml.", { diet: "VEGAN", pop: 5, canal: { tienda: false, whatsapp: false } }],
    ["Pisco sour", 5500, "Pisco 35°, limón de Pica y amargo de angostura.", { diet: "VEGETARIAN", pop: 4, canal: { tienda: false, whatsapp: false, uber: false, pedidosya: false } }],
    ["Agua mineral", 1800, "Con o sin gas. 500 ml.", { diet: "VEGAN", pop: 4 }],
    ["Café espresso", 2200, "Café de grano recién molido.", { diet: "VEGAN", pop: 4 }],
  ] },
];

const MODS = {
  punto: { name: "Punto de la carne", groups: [{ name: "Punto de la carne", required: true, min: 1, max: 1, opts: [["Jugoso", 0], ["A punto", 0, true], ["Tres cuartos", 0], ["Bien cocido", 0]] }] },
  extras: { name: "Agrega extras", groups: [{ name: "Agrega extras", required: false, min: 0, max: 3, opts: [["Palta", 1500], ["Queso cheddar", 1000], ["Tocino", 1500], ["Huevo frito", 900], ["Jalapeños", 700]] }] },
  acomp: { name: "Acompañamiento", groups: [{ name: "Elige tu acompañamiento", required: true, min: 1, max: 1, opts: [["Papas fritas", 0, true], ["Puré rústico", 0], ["Ensalada chilena", 0], ["Arroz", 0], ["Papas mayo", 800]] }] },
  pan: { name: "Tipo de pan", groups: [{ name: "Pan", required: true, min: 1, max: 1, opts: [["Frica", 0, true], ["Marraqueta", 0], ["Pan integral", 500]] }] },
  sabor: { name: "Sabor del jugo", groups: [{ name: "Sabor", required: true, min: 1, max: 1, opts: [["Frambuesa", 0, true], ["Mango", 0], ["Piña", 0], ["Naranja", 0]] }] },
  tamano: { name: "Tamaño", groups: [{ name: "Tamaño", required: false, min: 0, max: 1, opts: [["Normal", 0, true], ["Grande (700 ml)", 1000]] }] },
};

// ── Inventario ─────────────────────────────────────────────────────────────────────
// [nombre, categoria, unidad, familia, precio con IVA por unidad, consumo diario (Providencia), proveedor, crítico]
const INSUMOS = [
  ["Lomo vetado", "PROTEINA", "KG", "Carnes", 16900, 2.2, "carnes", true],
  ["Lomo de vacuno (sándwich)", "PROTEINA", "KG", "Carnes", 12900, 3.0, "carnes", true],
  ["Carne molida especial", "PROTEINA", "KG", "Carnes", 8900, 4.0, "carnes", true],
  ["Lomo de cerdo", "PROTEINA", "KG", "Carnes", 7900, 1.6, "carnes", false],
  ["Posta para mechar", "PROTEINA", "KG", "Carnes", 9500, 1.2, "carnes", false],
  ["Costillar de cerdo", "PROTEINA", "KG", "Carnes", 8500, 1.5, "carnes", false],
  ["Trutro de pollo deshuesado", "PROTEINA", "KG", "Carnes", 5900, 3.2, "carnes", true],
  ["Salmón fresco", "PROTEINA", "KG", "Pescados", 14900, 0.8, "carnes", false],
  ["Reineta", "PROTEINA", "KG", "Pescados", 9900, 0.6, "carnes", false],
  ["Tocino laminado", "PROTEINA", "KG", "Carnes", 9900, 0.5, "carnes", false],
  ["Pan frica", "PANADERIA", "UN", "Panes", 350, 30, "pan", true],
  ["Marraqueta", "PANADERIA", "UN", "Panes", 250, 18, "pan", false],
  ["Pan brioche hamburguesa", "PANADERIA", "UN", "Panes", 450, 32, "pan", true],
  ["Queso mantecoso", "LACTEO", "KG", "Lácteos", 8900, 1.4, "lacteos", false],
  ["Queso cheddar laminado", "LACTEO", "KG", "Lácteos", 10900, 1.1, "lacteos", false],
  ["Provolone", "LACTEO", "KG", "Lácteos", 12900, 0.4, "lacteos", false],
  ["Leche entera", "LACTEO", "LT", "Lácteos", 1150, 3, "lacteos", false],
  ["Huevos", "LACTEO", "UN", "Lácteos", 220, 30, "lacteos", false],
  ["Palta Hass", "VERDURA_FRUTA", "KG", "Verduras", 4500, 3.5, "verduras", true],
  ["Tomate", "VERDURA_FRUTA", "KG", "Verduras", 1600, 5, "verduras", false],
  ["Lechuga", "VERDURA_FRUTA", "UN", "Verduras", 900, 6, "verduras", false],
  ["Cebolla", "VERDURA_FRUTA", "KG", "Verduras", 1100, 3, "verduras", false],
  ["Porotos verdes", "VERDURA_FRUTA", "KG", "Verduras", 2900, 1.5, "verduras", false],
  ["Ají verde", "VERDURA_FRUTA", "KG", "Verduras", 3500, 0.3, "verduras", false],
  ["Papas", "VERDURA_FRUTA", "KG", "Verduras", 1200, 14, "verduras", true],
  ["Limón", "VERDURA_FRUTA", "KG", "Verduras", 1900, 1.5, "verduras", false],
  ["Menta", "VERDURA_FRUTA", "ATADO", "Verduras", 700, 2, "verduras", false],
  ["Choclo pastelero", "VERDURA_FRUTA", "KG", "Verduras", 3900, 0.9, "verduras", false],
  ["Quinoa", "ABARROTE", "KG", "Abarrotes", 4900, 0.4, "abarrotes", false],
  ["Aceite vegetal", "ABARROTE", "LT", "Abarrotes", 2300, 3, "abarrotes", false],
  ["Seitán", "ABARROTE", "KG", "Abarrotes", 8900, 0.3, "abarrotes", false],
  ["Café en grano", "ABARROTE", "KG", "Abarrotes", 18900, 0.25, "abarrotes", false],
  ["Bebida en lata 350 ml", "BEBIDA", "UN", "Bebidas", 650, 20, "bebidas", false],
  ["Cerveza artesanal 330 ml", "BEBIDA", "UN", "Bebidas", 1600, 10, "bebidas", false],
  ["Agua mineral 500 ml", "BEBIDA", "UN", "Bebidas", 450, 6, "bebidas", false],
  ["Pisco 35°", "LICOR", "LT", "Licores", 8900, 0.4, "bebidas", false],
  ["Envase delivery kraft", "DESECHABLE", "UN", "Desechables", 180, 25, "abarrotes", false],
  ["Bolsa de papel", "DESECHABLE", "UN", "Desechables", 120, 18, "abarrotes", false],
];
const PROVEEDORES = {
  carnes: { nombre: "Carnes del Sur (demo)", razonSocial: "Comercial Carnes del Sur Demo SpA", dias: [0, 3], hora: "16:00" },
  pan: { nombre: "Panadería El Horno (demo)", razonSocial: "Panificadora El Horno Demo Ltda.", dias: [0, 1, 2, 3, 4, 5], hora: "20:00" },
  lacteos: { nombre: "Lácteos Los Andes (demo)", razonSocial: "Distribuidora Lácteos Los Andes Demo SpA", dias: [1, 4], hora: "12:00" },
  verduras: { nombre: "Verdulería La Vega (demo)", razonSocial: "Frutas y Verduras La Vega Demo EIRL", dias: [0, 2, 4], hora: "18:00" },
  abarrotes: { nombre: "Distribuidora Central (demo)", razonSocial: "Distribuidora Central Demo SpA", dias: [2], hora: "13:00" },
  bebidas: { nombre: "Bebidas y Licores Sur (demo)", razonSocial: "Bebidas y Licores Sur Demo Ltda.", dias: [3], hora: "15:00" },
};
// Mínimo por familia (Inventario › Por comprar / Inicio «stock bajo»). Panes y Desechables quedan bajo el mínimo.
const FAMILIAS = { Carnes: [25, 40, "carnes"], Pescados: [3, 6, "carnes"], Panes: [100, 300, "pan"], "Lácteos": [20, 40, "lacteos"], Verduras: [50, 120, "verduras"], Abarrotes: [8, 15, "abarrotes"], Bebidas: [120, 240, "bebidas"], Licores: [2, 4, "bebidas"], Desechables: [260, 600, "abarrotes"], Preparaciones: [1, 3, null] };
const BAJO_MINIMO = new Set(["Pan frica", "Pan brioche hamburguesa", "Marraqueta", "Envase delivery kraft", "Bolsa de papel", "Palta Hass"]);

// Recetas: plato → [insumo, cantidad, unidad, tipo]
const RECETAS = {
  "Chacarero": [["Lomo de vacuno (sándwich)", 150, "GR"], ["Pan frica", 1, "UN"], ["Porotos verdes", 60, "GR"], ["Tomate", 50, "GR"], ["Ají verde", 8, "GR"], ["Envase delivery kraft", 1, "UN", "envase"]],
  "Barros Luco": [["Lomo de vacuno (sándwich)", 150, "GR"], ["Marraqueta", 1, "UN"], ["Queso mantecoso", 50, "GR"], ["Envase delivery kraft", 1, "UN", "envase"]],
  "Lomito italiano": [["Lomo de cerdo", 150, "GR"], ["Pan frica", 1, "UN"], ["Palta Hass", 70, "GR"], ["Tomate", 50, "GR"], ["Envase delivery kraft", 1, "UN", "envase"]],
  "Churrasco palta": [["Lomo de vacuno (sándwich)", 140, "GR"], ["Pan frica", 1, "UN"], ["Palta Hass", 80, "GR"]],
  "Mechada luco": [["Posta para mechar", 160, "GR"], ["Marraqueta", 1, "UN"], ["Queso mantecoso", 50, "GR"]],
  "Burger Fuego": [["Carne molida especial", 280, "GR"], ["Pan brioche hamburguesa", 1, "UN"], ["Queso cheddar laminado", 40, "GR"], ["Cebolla", 30, "GR"], ["Envase delivery kraft", 1, "UN", "envase"]],
  "Burger Clásica": [["Carne molida especial", 180, "GR"], ["Pan brioche hamburguesa", 1, "UN"], ["Queso cheddar laminado", 20, "GR"], ["Lechuga", 0.1, "UN"], ["Tomate", 40, "GR"], ["Envase delivery kraft", 1, "UN", "envase"]],
  "Burger BBQ bacon": [["Carne molida especial", 180, "GR"], ["Pan brioche hamburguesa", 1, "UN"], ["Tocino laminado", 40, "GR"], ["Queso cheddar laminado", 20, "GR"]],
  "Burger doble queso": [["Carne molida especial", 280, "GR"], ["Pan brioche hamburguesa", 1, "UN"], ["Queso cheddar laminado", 50, "GR"]],
  "Lomo vetado a la parrilla": [["Lomo vetado", 300, "GR"], ["Papas", 250, "GR"], ["Aceite vegetal", 40, "ML"]],
  "Pollo grillado": [["Trutro de pollo deshuesado", 280, "GR"], ["Papas", 250, "GR"]],
  "Costillar de cerdo BBQ": [["Costillar de cerdo", 450, "GR"], ["Papas", 200, "GR"]],
  "Salmón a la plancha": [["Salmón fresco", 220, "GR"], ["Limón", 20, "GR"]],
  "Ceviche de reineta": [["Reineta", 180, "GR"], ["Limón", 80, "GR"], ["Cebolla", 40, "GR"], ["Ají verde", 5, "GR"]],
  "Papas fritas rústicas": [["Papas", 350, "GR"], ["Aceite vegetal", 60, "ML"]],
  "Provoleta a la parrilla": [["Provolone", 180, "GR"]],
  "Pastel de choclo": [["Choclo pastelero", 250, "GR"], ["Carne molida especial", 120, "GR"], ["Huevos", 1, "UN"]],
  "Ensalada chilena": [["Tomate", 200, "GR"], ["Cebolla", 60, "GR"], ["Pebre de la casa", 30, "GR"]],
  "Bowl de quinoa y palta": [["Quinoa", 90, "GR"], ["Palta Hass", 100, "GR"], ["Tomate", 60, "GR"]],
  "Limonada menta jengibre": [["Limón", 120, "GR"], ["Menta", 0.1, "ATADO"]],
  "Pisco sour": [["Pisco 35°", 90, "ML"], ["Limón", 60, "GR"], ["Huevos", 0.5, "UN"]],
  "Sándwich de seitán": [["Seitán", 120, "GR"], ["Pan frica", 1, "UN"], ["Palta Hass", 60, "GR"]],
};
const TAL_CUAL = { "Bebida en lata": "Bebida en lata 350 ml", "Cerveza artesanal": "Cerveza artesanal 330 ml", "Agua mineral": "Agua mineral 500 ml" };
const NO_DESCONTAR = { "Leche asada": 950, "Torta tres leches": 1300, "Brownie con helado": 1450 };

// ── Personas ficticias ──────────────────────────────────────────────────────────────
const FIRST = ["Camila", "Valentina", "Javiera", "Fernanda", "Catalina", "Constanza", "Francisca", "Daniela", "Antonia", "Sofía", "Isidora", "Martina", "Josefa", "Paula", "Carolina", "Florencia", "Trinidad", "Macarena", "Bárbara", "Ignacia",
  "Matías", "Benjamín", "Sebastián", "Diego", "Nicolás", "Felipe", "Tomás", "Joaquín", "Ignacio", "Cristóbal", "Vicente", "Martín", "Agustín", "Gonzalo", "Rodrigo", "Andrés", "Pablo", "Francisco", "Javier", "Lucas"];
const LAST = ["González", "Muñoz", "Rojas", "Díaz", "Pérez", "Soto", "Contreras", "Silva", "Martínez", "Sepúlveda", "Morales", "Rodríguez", "López", "Fuentes", "Hernández", "Torres", "Araya", "Flores", "Espinoza", "Valenzuela", "Castillo", "Tapia", "Reyes", "Gutiérrez", "Castro", "Pizarro", "Álvarez", "Vásquez", "Sánchez", "Fernández"];
const STREETS = { prov: ["Los Leones", "Pedro de Valdivia", "Manuel Montt", "Holanda", "Suecia", "Ricardo Lyon", "Antonio Varas", "Eliodoro Yáñez"], nunoa: ["Irarrázaval", "Grecia", "Pedro de Valdivia", "Campoamor", "Dublé Almeyda", "Simón Bolívar", "Los Jardines", "Juan Moya"] };
const fakePhone = (n) => `+56 9 0000 ${String(n).padStart(4, "0")}`;
let phoneN = 0;

const customers = [];
const usedEmails = new Set();
function mkCust(kind, home) {
  const f = pick(FIRST), l = pick(LAST);
  let email = `${norm(f)}.${norm(l)}.fd@example.com`; let n = 2;
  while (usedEmails.has(email)) email = `${norm(f)}.${norm(l)}${n++}.fd@example.com`;
  usedEmails.add(email);
  const c = { name: `${f} ${l}`, first: f, email, phone: fakePhone(++phoneN), home, kind, dates: [], birth: null };
  return c;
}
const schedule = (c, from, to, gmin, gmax) => { for (let d = from; d >= to; d -= between(gmin, gmax)) c.dates.push(Math.max(0, Math.round(d))); };
const homeOf = () => (chance(0.6) ? 0 : 1);
for (let i = 0; i < 22; i++) { const c = mkCust("frecuente", homeOf()); schedule(c, int(80, 88), int(1, 6), 5, 11); customers.push(c); }
for (let i = 0; i < 16; i++) { const c = mkCust("recurrente", homeOf()); schedule(c, int(75, 88), int(3, 18), 12, 22); customers.push(c); }
for (let i = 0; i < 12; i++) { const c = mkCust("riesgo", homeOf()); schedule(c, int(80, 88), int(26, 40), 9, 16); customers.push(c); }
for (let i = 0; i < 12; i++) { const c = mkCust("perdido", homeOf()); schedule(c, int(85, 89), int(60, 72), 8, 14); customers.push(c); }
for (let i = 0; i < 18; i++) { const c = mkCust("nuevo", homeOf()); c.dates.push(int(1, 14)); if (chance(0.3)) c.dates.push(int(0, 3)); customers.push(c); }
// Cumpleaños: algunos esta semana y este mes, el resto repartido en el año.
customers.forEach((c, i) => {
  const y = int(1975, 2003);
  let d;
  if (i % 9 === 0) d = new Date(now.getTime() + int(0, 9) * DAY); // próximos días
  else if (i % 13 === 0) d = new Date(now.getTime() - int(1, 6) * DAY); // pasó hace poco
  else d = new Date(Date.UTC(2026, int(0, 11), int(1, 28)));
  c.birth = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate(), 12));
});

// ════════════════════════════════════════════════════════════════════════════════════
//  ARMADO POR SUCURSAL
// ════════════════════════════════════════════════════════════════════════════════════
const rows = {}; // tabla → filas
const add = (tabla, fila) => (rows[tabla] ||= []).push(fila);
const restIds = [];

function storeConfig(b) {
  return {
    theme: "base", primaryColor: COLOR, pageTitle: `${BRAND} ${b.branch}`, brandSlug: BRAND_SLUG, branchName: b.branch, hiddenBranch: true,
    paymentMethods: ["efectivo", "transferencia", "tarjeta"], pickupEnabled: true, deliveryEnabled: true, showPhone: false, showWhatsApp: false,
    printMode: "off", trackingEmailEnabled: false, notesEnabled: true,
    survey: { enabled: false, hoursAfter: 3, subject: "¿Cómo estuvo tu pedido de {local}?", intro: "Nos encantaría conocer tu opinión. Califica tu experiencia del 1 al 5.", thankYou: "¡Gracias por tu respuesta!",
      questions: [{ id: "q_comida", text: "¿Qué tal la comida?", active: true }, { id: "q_tiempo", text: "¿Llegó a tiempo?", active: true }, { id: "q_web", text: "¿Qué tal fue pedir en la web?", active: true }] },
    recovery: { enabled: false, cooldownDays: 7, maxEmailsPerMonth: 2, firstBuyer: { enabled: true, daysAfter: 7 }, atRisk: { enabled: true }, abandonmentSurvey: { enabled: true, daysInactive: 30 }, recoveryIncentive: { enabled: true, daysInactive: 60, couponPercent: 15 } },
    // Encuesta y recuperación quedan configuradas pero APAGADAS: así ningún cron (aunque corra código sin las
    // protecciones de src/lib/cuentaDemo.ts) manda correos. Se pueden prender en el panel para jugar.
    demoLocal: true,
  };
}
const HORAS_DIAS = { "0": { open: true, from: "10:00", to: "17:00" }, "1": { open: true, from: "09:30", to: "23:00" }, "2": { open: true, from: "09:30", to: "23:00" }, "3": { open: true, from: "09:30", to: "23:00" }, "4": { open: true, from: "09:30", to: "23:30" }, "5": { open: true, from: "09:30", to: "23:59" }, "6": { open: true, from: "10:00", to: "23:59" } };

for (let bi = 0; bi < BRANCHES.length; bi++) {
  const b = BRANCHES[bi];
  const rid = id("rest");
  restIds.push(rid);
  const bodegaId = id("bod");
  add("Bodega", { id: bodegaId, nombre: `Bodega ${BRAND} ${b.branch}`, ownerId, ingresoManualEnabled: true, mostrarPreciosConIva: true, conteoCiego: true, recordatorioConteo: "lunes", avisoMinimo: true, createdAt: T(createdLocal), updatedAt: T(now) });

  // ── Mesas, sectores y equipo del POS ──
  const sectorRows = [], tableRows = [], floor = { enabled: true, canvasW: 800, canvasH: 500, tables: {} };
  let tn = 0;
  b.mesas.forEach(([sname, n], si) => {
    const sid = uuid();
    sectorRows.push({ id: sid, restaurantId: rid, name: sname, position: si, createdAt: T(createdLocal), updatedAt: T(now) });
    for (let i = 0; i < n; i++) {
      tn++;
      const tid = uuid();
      const label = sname === "Barra" ? `B${i + 1}` : sname === "Terraza" ? `T${i + 1}` : `${tn}`;
      tableRows.push({ id: tid, restaurantId: rid, number: tn, label, sectorId: sid, x: 40 + (i % 5) * 140, y: 40 + si * 230 + Math.floor(i / 5) * 110, active: true, splittable: false, createdAt: T(createdLocal), updatedAt: T(now) });
      floor.tables[tid] = { w: sname === "Barra" ? 56 : 72, h: sname === "Barra" ? 56 : 72, shape: sname === "Terraza" || sname === "Barra" ? "round" : "square", rotation: 0 };
    }
  });
  sectorRows.forEach((x) => add("PosSector", x));
  tableRows.forEach((x) => add("PosTable", x));
  const mesaLabels = tableRows.map((t) => `Mesa ${t.label}`);
  const garzones = bi === 0 ? ["Camila", "Matías", "Diego"] : ["Josefa", "Tomás"];
  const cajero = bi === 0 ? "Fernanda" : "Ignacia";
  [...garzones.map((n) => [n, "garzon"]), [cajero, "cajero"], [bi === 0 ? "Valentina" : "Gonzalo", "admin"], [bi === 0 ? "Pedro" : "Rosa", "cocinero"]].forEach(([n, role]) =>
    add("PosStaff", { id: uuid(), restaurantId: rid, name: n, pinHash: "", role, active: true, createdAt: T(createdLocal), updatedAt: T(now) }));

  // Equipo del panel (sin contraseña: no pueden entrar; correos reservados, no se les envía nada).
  const team = bi === 0
    ? [["Valentina Rojas", "ADMIN", false], ["Fernanda Díaz", "VIEWER", false], ["Camila Soto", "VIEWER", true], ["Matías Pérez", "VIEWER", true], ["Diego Muñoz", "VIEWER", true]]
    : [["Gonzalo Araya", "ADMIN", false], ["Ignacia Torres", "VIEWER", false], ["Josefa Castro", "VIEWER", true], ["Tomás Reyes", "VIEWER", true]];
  team.forEach(([n, role, garzon]) => add("TeamMember", {
    id: id("tm"), restaurantId: rid, email: `${norm(n.split(" ")[0])}.${norm(n.split(" ")[1])}.equipo@example.com`, name: n, role, status: "ACTIVE", weeklyEmailEnabled: false, isGarzon: garzon, seenFeatures: [],
    menuSections: role === "VIEWER" && !garzon ? ["dashboard", "pos", "clientes", "reportes"] : null, createdAt: T(createdLocal), updatedAt: T(now), lastLoginAt: T(new Date(now.getTime() - int(1, 72) * 3600e3)),
  }));

  // Repartidores (sin contraseña conocida: hash de un valor aleatorio).
  const drivers = (bi === 0 ? [["Rodrigo Fuentes", "motocicleta", "#2563EB"], ["Andrés Vásquez", "motocicleta", "#DC2626"], ["Lucas Pizarro", "bicicleta", "#16A34A"]] : [["Cristóbal Tapia", "motocicleta", "#7C3AED"], ["Agustín Flores", "scooter", "#EA580C"]])
    .map(([n, v, c], i) => ({ id: id("drv"), restaurantId: rid, username: `demo.${norm(n.split(" ")[0])}.${b.key}`, displayName: n, passwordHash: bcrypt.hashSync(crypto.randomBytes(18).toString("hex"), 10), role: "driver", active: true, vehicleType: v, vehicleColor: c, isOnShift: i === 0, shiftStartedAt: i === 0 ? T(chileAt(0, 9, 30)) : null, createdAt: T(createdLocal), updatedAt: T(now) }));
  drivers.forEach((d) => add("Driver", d));
  add("DeliveryResponsible", { id: id("dres"), restaurantId: rid, name: `${garzones[0]} (encargada de despacho)`, roleLabel: "Despacho", active: true, createdAt: T(createdLocal), updatedAt: T(now) });

  // ── Carta ──
  const menuGroupFood = id("mg"), menuGroupBar = id("mg");
  add("MenuGroup", { id: menuGroupFood, restaurantId: rid, name: "Carta", slug: "carta", description: "Almuerzo y cena", position: 0, isActive: true, createdAt: T(createdLocal), updatedAt: T(now) });
  add("MenuGroup", { id: menuGroupBar, restaurantId: rid, name: "Bar y postres", slug: "bar", description: "Bebidas, tragos y postres", position: 1, isActive: true, createdAt: T(createdLocal), updatedAt: T(now) });

  const tmpl = {}; // key → { id, groups: [{id, opts:[{id,name}]}] }
  for (const [key, def] of Object.entries(MODS)) {
    const tid = id("mt");
    add("ModifierTemplate", { id: tid, restaurantId: rid, name: def.name, scope: "product", createdAt: T(createdLocal), updatedAt: T(now) });
    tmpl[key] = { id: tid, groups: [] };
    def.groups.forEach((g, gi) => {
      const gid = id("mtg");
      add("ModifierTemplateGroup", { id: gid, templateId: tid, name: g.name, required: g.required, minSelect: g.min, maxSelect: g.max, position: gi, showOptionFinalPrice: false });
      const opts = g.opts.map(([n, p, def2], oi) => { const oid = id("mo"); add("ModifierTemplateOption", { id: oid, groupId: gid, name: n, priceAdjustment: p, isDefault: !!def2, position: oi, isHidden: false, soldOut: false }); return { id: oid, name: n, price: p }; });
      tmpl[key].groups.push({ id: gid, name: g.name, opts });
    });
  }

  const dishes = []; // { id, name, price, cat, pop, o }
  CARTA.forEach((c, ci) => {
    const catId = id("cat");
    add("Category", { id: catId, restaurantId: rid, name: c.cat, position: ci, isActive: true, dishType: c.drink ? "drink" : "food", menuGroupId: c.drink || c.cat === "Postres" ? menuGroupBar : menuGroupFood, hideFromEcommerce: false, scheduleDays: [], createdAt: T(createdLocal), updatedAt: T(now) });
    c.dishes.forEach(([name, price, desc, o], di) => {
      const did = id("dish");
      const dish = {
        id: did, restaurantId: rid, categoryId: catId, name, description: desc, price, photos: [], tags: o.tags || [], isActive: !o.inactive, soldOut: !!o.soldOut, soldOutHoy: !!o.soldOut,
        position: di, dishDiet: o.diet || "OMNIVORE", isSpicy: !!o.spicy, isGlutenFree: !!o.gf, isLactoseFree: !!o.lf, flavorTags: [], txDishType: [], txCuisine: [], txMealSlot: [], txIngredient: [], txEstilo: [],
        daysOfWeek: [], appPrice: o.app ?? null, uberEatsPrice: o.uber ?? null, isHero: (o.tags || []).includes("RECOMMENDED"), createdAt: T(createdLocal), updatedAt: T(now),
      };
      add("Dish", dish);
      dishes.push({ id: did, name, price, cat: c.cat, pop: o.pop || 2, o, drink: !!c.drink, active: !o.inactive });
      (o.mods || []).forEach((k) => add("_DishToModifierTemplate", { A: did, B: tmpl[k].id }));
      // Precios y visibilidad por canal (Mi carta › «Se ve en»).
      if (o.uber) { add("ProductoCanal", { id: id("pc"), dishId: did, canal: "uber", visible: true, precio: o.uber, updatedAt: T(now) }); add("ProductoCanal", { id: id("pc"), dishId: did, canal: "pedidosya", visible: true, precio: o.uber, updatedAt: T(now) }); }
      for (const [canal, vis] of Object.entries(o.canal || {})) add("ProductoCanal", { id: id("pc"), dishId: did, canal, visible: vis, precio: null, updatedAt: T(now) });
    });
  });
  const dishBy = new Map(dishes.map((d) => [d.name, d]));
  const vendibles = dishes.filter((d) => d.active);
  const comida = vendibles.filter((d) => !d.drink), bebidas = vendibles.filter((d) => d.drink);
  const wsum = (arr) => arr.reduce((s, d) => s + d.pop, 0);
  const pickW = (arr) => { let x = r() * wsum(arr); for (const d of arr) { x -= d.pop; if (x <= 0) return d; } return arr[0]; };

  // Ofertas (Mi carta › Ofertas) y happy hour.
  const promoDish = dishBy.get("Burger Clásica"), promoDish2 = dishBy.get("Chacarero"), promoDish3 = dishBy.get("Bowl de quinoa y palta");
  add("Promotion", { id: id("promo"), restaurantId: rid, name: "Lunes de burger", description: "Burger Clásica a precio especial todos los lunes.", dishIds: [promoDish.id], dishId: promoDish.id, originalPrice: promoDish.price, promoPrice: 7900, status: "ACTIVE", generatedBy: "manual", promoType: "product", daysOfWeek: [1], position: 0, featured: true, createdAt: T(createdLocal), updatedAt: T(now) });
  add("Promotion", { id: id("promo"), restaurantId: rid, name: "Chacarero del día", description: "El clásico de la casa con precio de oferta de martes a jueves.", dishIds: [promoDish2.id], dishId: promoDish2.id, originalPrice: promoDish2.price, promoPrice: 8500, status: "ACTIVE", generatedBy: "manual", promoType: "product", daysOfWeek: [2, 3, 4], position: 1, featured: false, createdAt: T(createdLocal), updatedAt: T(now) });
  add("Promotion", { id: id("promo"), restaurantId: rid, name: "Bowl saludable -15%", description: "Pausada: se reactiva en marzo.", dishIds: [promoDish3.id], dishId: promoDish3.id, originalPrice: promoDish3.price, promoPrice: 8100, discountPct: 15, status: "PAUSED", generatedBy: "manual", promoType: "product", daysOfWeek: [], position: 2, featured: false, createdAt: T(createdLocal), updatedAt: T(now) });
  add("HappyHour", { id: id("hh"), restaurantId: rid, name: "Happy hour", days: [1, 2, 3, 4, 5], startTime: "18:00", endTime: "20:00", discountType: "PERCENTAGE", discountValue: 30, categoryIds: [], dishIds: [dishBy.get("Pisco sour").id, dishBy.get("Cerveza artesanal").id], channels: ["qr"], bannerText: "Happy hour: 30% en pisco sour y cervezas de 18 a 20 h", bannerColor: "#f59e0b", isActive: true, createdAt: T(createdLocal), updatedAt: T(now) });
  add("Announcement", { id: id("ann"), restaurantId: rid, text: "Nuevo: Burger Fuego con jalapeños y salsa chipotle 🔥", daysOfWeek: [], isActive: true, position: 0, createdAt: T(createdLocal), updatedAt: T(now) });
  add("Announcement", { id: id("ann"), restaurantId: rid, text: "Lunes de burger: Burger Clásica a $7.900", daysOfWeek: [1], isActive: true, position: 1, createdAt: T(createdLocal), updatedAt: T(now) });
  add("EcommercePage", { id: id("pag"), restaurantId: rid, slug: "nosotros", title: "Nosotros", pageType: "content", position: 0, published: true, content: [{ type: "text", text: `${BRAND} es un local de demostración de QuieroComer. Todo lo que ves aquí (carta, pedidos y clientes) es ficticio.` }], createdAt: T(createdLocal), updatedAt: T(now) });

  // ── Inventario ──
  const provIds = {};
  for (const [k, p] of Object.entries(PROVEEDORES)) {
    provIds[k] = id("prov");
    add("Proveedor", { id: provIds[k], bodegaId, nombre: p.nombre, razonSocial: p.razonSocial, telefono: fakePhone(9000 + Object.keys(provIds).length + bi * 10), correo: `ventas.${k}.fd@example.com`, direccion: "Dirección de ejemplo 123, Santiago", rut: "11.111.111-1", activo: true, diasEntrega: p.dias, horaLimite: p.hora, createdAt: T(createdLocal), updatedAt: T(now) });
  }
  for (const [fam, [min, pedir, prov]] of Object.entries(FAMILIAS)) add("FamiliaConfig", { id: id("fam"), bodegaId, familia: fam, stockMinimo: Math.round(min * b.weight), cantidadSolicitar: Math.round(pedir * b.weight), proveedorId: prov ? provIds[prov] : null, createdAt: T(createdLocal), updatedAt: T(now) });

  const ins = INSUMOS.map(([nombre, categoria, unidad, familia, precio, consumo, prov, critico], i) => ({ id: id("ins"), nombre, categoria, unidad, familia, precio, consumo: consumo * b.weight, prov, critico, orden: i, lotes: [] }));
  // Preparación «Pebre de la casa» (sub-receta).
  const pebre = { id: id("ins"), nombre: "Pebre de la casa", categoria: "OTRO", unidad: "KG", familia: "Preparaciones", precio: 2400, consumo: 0.5 * b.weight, prov: null, critico: false, orden: ins.length, lotes: [] };
  ins.push(pebre);
  const insBy = new Map(ins.map((x) => [x.nombre, x]));

  // Compras de los últimos 63 días: cada proveedor en sus días de entrega. Cada línea crea un lote (FIFO).
  const compras = [], movs = [];
  for (let d = 63; d >= 1; d--) {
    const dow = dowAgo(d); // 0=domingo
    const lunes0 = (dow + 6) % 7; // 0=lunes, como Proveedor.diasEntrega
    for (const [k, p] of Object.entries(PROVEEDORES)) {
      if (!p.dias.includes(lunes0)) continue;
      const items = ins.filter((x) => x.prov === k);
      const cadaCuanto = 7 / p.dias.length;
      const fecha = chileAt(d, 8, int(0, 50));
      const cid = id("compra");
      let total = 0;
      const lineas = items.map((x) => {
        const bajo = BAJO_MINIMO.has(x.nombre) && d <= 9;
        const stockHoy = x.lotes.reduce((s2, l) => s2 + l.restante, 0);
        const objetivo = x.consumo * (bajo ? cadaCuanto * 0.8 : cadaCuanto + 1.5) * between(0.95, 1.15);
        let cant = objetivo - stockHoy;
        if (cant <= x.consumo * 0.3) return null;
        cant = x.unidad === "UN" || x.unidad === "ATADO" ? Math.max(1, Math.round(cant)) : Math.max(0.5, Math.round(cant * 2) / 2);
        const pu = Math.round(x.precio * between(0.94, 1.06));
        const neto = Math.round((pu * cant) / 1.19);
        total += pu * cant;
        const lid = id("cl");
        x.lotes.push({ id: id("lote"), compraLineaId: lid, fecha, precio: pu, inicial: cant, restante: cant });
        x.ultimoPrecio = Math.round(pu / 1.19);
        return { id: lid, compraId: cid, insumoId: x.id, textoOriginal: x.nombre, cantidad: cant, unidad: x.unidad, precioTotal: Math.round(pu * cant), precioUnitario: Math.round(pu / 1.19), precioNeto: neto, iva: Math.round(pu * cant) - neto };
      }).filter(Boolean);
      if (!lineas.length) continue;
      const pagada = d > 10 || chance(0.5);
      compras.push({ c: { id: cid, restaurantId: rid, bodegaId, proveedorId: provIds[k], proveedorNombre: p.nombre, fecha: T(fecha), origen: chance(0.6) ? "FOTO_FACTURA" : "MANUAL", documentoTipo: "factura", documentoFolio: String(int(10000, 99999)), totalDeclarado: Math.round(total), estado: "CONFIRMADA", confirmadaAt: T(addMin(fecha, 40)), confirmadaPor: bi === 0 ? "Valentina Rojas" : "Gonzalo Araya", fechaSolicitud: T(new Date(fecha.getTime() - DAY)), metodoPago: "transferencia", estadoPago: pagada ? "pagado" : "pendiente", createdAt: T(fecha) }, lineas });
    }
    // Consumo diario (FIFO) + producción de pebre.
    const retira = (x, cant, motivo, fecha, extra = {}) => {
      // Los insumos «bajo el mínimo» quedan con un poco de stock (no en cero) para que se vea el aviso.
      if (BAJO_MINIMO.has(x.nombre) && d <= 9) cant = Math.min(cant, Math.max(0, x.lotes.reduce((s2, l) => s2 + l.restante, 0) - x.consumo * 0.4));
      if (x.unidad === "UN" || x.unidad === "ATADO") cant = Math.floor(cant);
      let rest = cant, costo = 0; const tomas = [];
      for (const l of x.lotes) { if (rest <= 0) break; if (l.restante <= 0) continue; const t = Math.min(l.restante, rest); l.restante = Math.round((l.restante - t) * 1000) / 1000; rest -= t; costo += t * l.precio; tomas.push({ loteId: l.id, cantidad: t, precioUnitario: l.precio }); }
      const aplicada = Math.round((cant - rest) * 1000) / 1000;
      if (aplicada > 0 && d <= 28) movs.push({ id: id("mov"), insumoId: x.id, bodegaId, restaurantId: rid, tipo: "retiro", motivo, cantidad: aplicada, costoUnitario: aplicada ? Math.round(costo / aplicada) : null, costoTotal: Math.round(costo), fecha: T(fecha), detalle: { tomas }, ...extra });
    };
    const wk = [0.8, 0.75, 0.85, 0.95, 1.1, 1.45, 1.3][dowAgo(d)];
    for (const x of ins) {
      if (x === pebre) continue;
      let cant = x.consumo * wk * between(0.8, 1.15);
      cant = x.unidad === "UN" || x.unidad === "ATADO" ? Math.round(cant) : Math.round(cant * 100) / 100;
      if (cant > 0) retira(x, cant, "venta", chileAt(d, 23, 30), { nota: "Consumo del día", registradoPor: "Sistema" });
    }
    if (d % 3 === 0) { // tanda de pebre: entra como lote de la preparación
      const f = chileAt(d, 10, 0);
      for (const [n, q] of [["Tomate", 1.2], ["Cebolla", 0.5], ["Ají verde", 0.1], ["Aceite vegetal", 0.05]]) retira(insBy.get(n), q * b.weight, "produccion", f, { registradoPor: "Pedro", nota: "Tanda de pebre" });
      const tanda = Math.round(2 * b.weight * 10) / 10;
      pebre.lotes.push({ id: id("lote"), compraLineaId: null, fecha: f, precio: 2400, inicial: tanda, restante: tanda });
      if (d <= 28) movs.push({ id: id("mov"), insumoId: pebre.id, bodegaId, restaurantId: rid, tipo: "ingreso", motivo: "produccion", cantidad: tanda, costoUnitario: 2400, costoTotal: Math.round(2400 * tanda), fecha: T(f), registradoPor: "Pedro", nota: "Tanda de pebre", detalle: { loteId: pebre.lotes.at(-1).id } });
    }
    { const cant = Math.round(pebre.consumo * wk * 100) / 100; retira(pebre, cant, "venta", chileAt(d, 23, 30), { registradoPor: "Sistema", nota: "Consumo del día" }); }
    // Mermas (algunos días).
    if (d <= 45 && chance(0.28)) {
      const x = pick(ins.filter((i) => ["VERDURA_FRUTA", "PROTEINA", "LACTEO", "PANADERIA"].includes(i.categoria)));
      const motivo = pick(["VENCIDO", "SE_ECHO_A_PERDER", "DERRAME_ROTURA", "QUEMADO_ERROR", "SOBREPRODUCCION", "COLACION_PERSONAL", "DEVOLUCION_CLIENTE"]);
      const cant = x.unidad === "UN" ? int(2, 8) : Math.round(between(0.3, 1.8) * 10) / 10;
      retira(x, cant, "merma", chileAt(d, int(16, 22), int(0, 59)), { mermaMotivo: motivo, registradoPor: pick(bi === 0 ? ["Pedro", "Valentina Rojas", "Fernanda Díaz"] : ["Rosa", "Gonzalo Araya"]), nota: { VENCIDO: "Pasó la fecha", SE_ECHO_A_PERDER: "No aguantó el calor", DERRAME_ROTURA: "Se cayó en la cocina", QUEMADO_ERROR: "Se quemó en la parrilla", SOBREPRODUCCION: "Sobró del cierre", COLACION_PERSONAL: "Colación del equipo", DEVOLUCION_CLIENTE: "Cliente lo devolvió" }[motivo] });
    }
  }
  // Conteos físicos (3 lunes recientes): cuentan lo que hay ± diferencias pequeñas.
  const conteos = [];
  for (const d of [20, 13, 6]) {
    const f = chileAt(d, 9, 0);
    const cid = id("conteo");
    let dif = 0;
    const lineas = ins.filter((x) => x.critico || x.familia === "Verduras" || x.familia === "Lácteos").map((x) => {
      const sistema = Math.round(x.lotes.filter((l) => l.fecha <= f).reduce((s, l) => s + l.restante, 0) * 100) / 100;
      const contado = Math.max(0, Math.round((sistema + (chance(0.3) ? between(-0.08, 0.03) * Math.max(sistema, 1) : 0)) * 100) / 100);
      const val = Math.round((contado - sistema) * x.precio);
      dif += val;
      return { id: id("cnl"), conteoId: cid, insumoId: x.id, cantidad: contado, unidad: x.unidad, valorizado: val, stockSistema: sistema };
    });
    conteos.push({ c: { id: cid, restaurantId: rid, fecha: T(f), tipo: "SEMANAL", estado: "CONFIRMADA", contadoPor: bi === 0 ? "Fernanda Díaz" : "Ignacia Torres", diferencia: dif, createdAt: T(addMin(f, 50)) }, lineas });
  }
  for (const x of ins) {
    const stock = Math.round(x.lotes.reduce((s, l) => s + l.restante, 0) * 1000) / 1000;
    add("Insumo", { id: x.id, bodegaId, nombre: x.nombre, categoria: x.categoria, unidadBase: x.unidad, familia: x.familia, esCritico: x.critico, ordenConteo: x.orden, ultimoPrecio: x.ultimoPrecio ?? Math.round(x.precio / 1.19), activo: true, stockActual: stock, createdAt: T(createdLocal), updatedAt: T(now) });
  }
  for (const { c, lineas } of compras) { add("Compra", c); lineas.forEach((l) => add("CompraLinea", l)); }
  for (const x of ins) for (const l of x.lotes) add("InsumoLote", { id: l.id, insumoId: x.id, compraLineaId: l.compraLineaId, fecha: T(l.fecha), precioUnitario: l.precio, cantidadInicial: l.inicial, cantidadRestante: l.restante, createdAt: T(l.fecha) });
  movs.forEach((m) => add("MovimientoInsumo", m));
  for (const { c, lineas } of conteos) { add("Conteo", c); lineas.forEach((l) => add("ConteoLinea", l)); }
  // Recetas
  const prepId = id("prep");
  add("Preparacion", { id: prepId, bodegaId, insumoId: pebre.id, rinde: 2, nota: "Rinde 2 kg por tanda. Dura 3 días refrigerado.", updatedAt: T(now) });
  [["Tomate", 1200, "GR"], ["Cebolla", 500, "GR"], ["Ají verde", 100, "GR"], ["Aceite vegetal", 50, "ML"]].forEach(([n, q, u], i) => add("RecetaLinea", { id: id("rl"), preparacionId: prepId, tipo: "ingrediente", insumoId: insBy.get(n).id, cantidad: q, unidad: u, posicion: i }));
  for (const [plato, lineas] of Object.entries(RECETAS)) {
    const dsh = dishBy.get(plato); if (!dsh) continue;
    const recId = id("rec");
    add("Receta", { id: recId, dishId: dsh.id, modo: "receta", updatedAt: T(now) });
    lineas.forEach(([n, q, u, tipo], i) => add("RecetaLinea", { id: id("rl"), recetaId: recId, tipo: tipo || "ingrediente", insumoId: insBy.get(n).id, cantidad: q, unidad: u, posicion: i }));
  }
  for (const [plato, insumo] of Object.entries(TAL_CUAL)) add("Receta", { id: id("rec"), dishId: dishBy.get(plato).id, modo: "tal_cual", insumoId: insBy.get(insumo).id, updatedAt: T(now) });
  for (const [plato, costo] of Object.entries(NO_DESCONTAR)) add("Receta", { id: id("rec"), dishId: dishBy.get(plato).id, modo: "no_descontar", costoEstimado: costo, nota: "Lo compramos hecho a una pastelería.", updatedAt: T(now) });

  // ── Cajas y turnos (una por día; la de hoy abierta) ──
  const sessionByDay = new Map(), shifts = [], cajas = [];
  for (let d = DIAS - 1; d >= 0; d--) {
    const open = d === 0;
    const shId = id("shift"), cId = id("caja");
    const ap = chileAt(d, dowAgo(d) === 0 ? 9 : 9, 15), ci = chileAt(d, dowAgo(d) === 0 ? 17 : 23, 45);
    shifts.push({ id: shId, restaurantId: rid, openedAt: T(ap), openedBy: cajero, isOpen: open, closedAt: open ? null : T(ci), closedBy: open ? null : cajero, cajaCount: 1, source: "pos", createdAt: T(ap), updatedAt: T(open ? now : ci) });
    cajas.push({ id: cId, restaurantId: rid, shiftId: shId, openedAt: T(ap), openedBy: cajero, initialAmount: 50000, isOpen: open, closedAt: open ? null : T(ci), closedBy: open ? null : cajero, source: "pos", createdAt: T(ap), updatedAt: T(open ? now : ci), _d: d });
    sessionByDay.set(d, cId);
  }

  // ── Pedidos ──
  const pos = [], web = [], daySales = new Map();
  let orderNo = 1000 + bi * 5000, onlineNo = 0;
  const street = () => `${pick(STREETS[b.key])} ${int(100, 3999)}${chance(0.4) ? `, depto ${int(101, 1904)}` : ""}, ${b.commune}`;
  const nearLat = () => b.lat + between(-0.018, 0.018), nearLng = () => b.lng + between(-0.022, 0.022);
  const makeLines = (channel, covers) => {
    const lines = new Map();
    const nFood = channel === "mesa" ? Math.max(1, covers + (chance(0.4) ? 1 : 0)) : chance(0.45) ? 1 : chance(0.75) ? 2 : int(3, 4);
    const nDrink = channel === "mesa" ? int(Math.max(1, covers - 1), covers + 1) : chance(0.55) ? int(1, 2) : 0;
    const addL = (d) => {
      const opts = (d.o.mods || []).flatMap((k) => (chance(0.7) ? tmpl[k].groups.map((g) => { const o2 = g.opts[Math.floor(r() * g.opts.length)]; return { group: g.name, name: o2.name, price: o2.price }; }) : []));
      const extra = opts.reduce((s, x) => s + (x.price || 0), 0);
      const key = d.name + JSON.stringify(opts);
      const l = lines.get(key); if (l) l.qty++; else lines.set(key, { dish: d, qty: 1, price: d.price + extra, options: opts });
    };
    for (let i = 0; i < nFood; i++) addL(pickW(comida));
    for (let i = 0; i < nDrink; i++) addL(pickW(bebidas));
    return [...lines.values()];
  };
  const hourFor = (canal, dow) => {
    const x = r();
    let h = x < 0.07 ? int(10, 11) : x < 0.55 ? int(12, 15) : x < 0.63 ? int(16, 18) : int(19, 22);
    if (canal === "tienda" || canal === "apps") h = x < 0.4 ? int(12, 15) : x < 0.5 ? int(16, 18) : int(19, 22);
    if (dow === 0) h = Math.min(h, 16);
    return h;
  };

  function addOrder(o) {
    // o: { d, canal: mesa|retiro|delivery|tienda|ws|apps|wa, cust?, active?: 'mesa'|'preparing'|'ready'|'route'|'pending', app?: bool }
    const dow = dowAgo(o.d);
    let h = hourFor(o.canal, dow), m = int(0, 59);
    let createdAt = chileAt(o.d, h, m);
    if (o.d === 0) {
      if (o.active) createdAt = new Date(now.getTime() - int(o.active === "mesa" ? 8 : 4, o.active === "mesa" ? 55 : 35) * 60000);
      else if (createdAt.getTime() > now.getTime() - 20 * 60000) { const back = int(25, Math.max(30, Math.min(180, nowMin - 9 * 60 - 20))); createdAt = new Date(now.getTime() - back * 60000); }
    }
    const covers = o.canal === "mesa" ? (chance(0.25) ? 1 : chance(0.5) ? 2 : int(3, 6)) : 0;
    const lines = makeLines(o.canal, covers);
    const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const isDel = o.canal === "delivery" || o.canal === "apps" || ((o.canal === "tienda" || o.canal === "ws") && (o.tipo ?? (chance(0.6) ? "delivery" : "pickup")) === "delivery");
    const fee = isDel && o.canal !== "apps" ? pick([1990, 2490, 2990]) : 0;
    const tip = o.canal === "mesa" && chance(0.72) ? round100(sub * 0.1) : 0;
    const cupon = o.canal === "tienda" && chance(0.08) ? (o.cust && o.cust.kind === "nuevo" ? "BIENVENIDA10" : "FUEGO15") : null;
    const disc = cupon ? round100(sub * (cupon === "BIENVENIDA10" ? 0.1 : 0.15)) : 0;
    const total = sub + fee + tip - disc;
    const cust = o.cust || null;
    const canceled = !o.active && chance(0.018);
    const active = o.active || null;
    const paid = active !== "mesa" && active !== "pending" && !canceled;
    const sid = sessionByDay.get(o.d) ?? null;
    const ref = String(++orderNo);
    const prep = int(12, 26), drive = int(9, 24);
    const ready = addMin(createdAt, prep), dispatched = addMin(ready, int(1, 6)), delivered = addMin(dispatched, drive);
    const closeAt = o.canal === "mesa" ? addMin(createdAt, int(35, 95)) : isDel ? delivered : addMin(createdAt, int(10, 25));
    const method = o.canal === "apps" ? "app_pago" : o.canal === "tienda" ? (chance(0.45) ? "webpay" : pick(["transferencia", "efectivo", "tarjeta"])) : o.canal === "ws" || o.canal === "wa" ? pick(["transferencia", "transferencia", "efectivo"]) : o.canal === "delivery" ? pick(["efectivo", "transferencia", "debito"]) : pick(["debito", "debito", "credito", "efectivo", "transferencia"]);
    const nameAnon = o.canal === "mesa" ? "" : o.canal === "retiro" && chance(0.3) ? `Venta rápida #${orderNo % 100}` : `${pick(FIRST)} ${pick(LAST)[0]}.`;
    const name = cust ? cust.name : nameAnon;
    const phone = cust ? cust.phone : o.canal === "mesa" || o.canal === "retiro" ? "" : fakePhone(int(5000, 8999));
    const driver = (o.canal === "delivery" || (isDel && (o.canal === "tienda" || o.canal === "ws"))) ? (active === "route" ? drivers[0] : pick(drivers)) : null;

    // Pedido online (tienda / tomador de pedidos / módulo WhatsApp)
    let ooId = null;
    if (o.canal === "tienda" || o.canal === "ws" || o.canal === "wa") {
      ooId = id("oo");
      const st = canceled ? "CANCELLED" : active === "pending" ? "PENDING" : active === "preparing" ? "PREPARING" : active === "ready" ? "READY" : active === "route" ? "IN_DELIVERY" : "DONE";
      const hist = [{ status: "PENDING", ts: T(createdAt) }];
      if (st !== "PENDING") hist.push({ status: canceled ? "CANCELLED" : "ACCEPTED", ts: T(addMin(createdAt, 2)) });
      if (["PREPARING", "READY", "IN_DELIVERY", "DONE"].includes(st)) hist.push({ status: "PREPARING", ts: T(addMin(createdAt, 3)) });
      if (["READY", "DONE"].includes(st) && !isDel) hist.push({ status: "READY", ts: T(ready) });
      if (["IN_DELIVERY", "DONE"].includes(st) && isDel) hist.push({ status: "IN_DELIVERY", ts: T(dispatched) });
      if (st === "DONE") hist.push({ status: "DONE", ts: T(closeAt) });
      web.push({
        id: ooId, restaurantId: rid, customerName: name, customerPhone: phone || fakePhone(int(5000, 8999)), customerEmail: cust ? cust.email : o.canal === "tienda" ? `cliente${int(1000, 9999)}.fd@example.com` : null,
        orderType: isDel ? "DELIVERY" : "PICKUP", deliveryAddress: isDel ? street() : null, deliveryLat: isDel ? nearLat() : null, deliveryLng: isDel ? nearLng() : null,
        paymentMethod: method, paymentStatus: method === "webpay" ? (canceled ? "failed" : "paid") : st === "DONE" ? "paid" : "pending", paymentGateway: method === "webpay" ? "webpay" : null, paidAt: method === "webpay" && !canceled ? T(addMin(createdAt, 1)) : null,
        items: lines.map((l) => ({ dishId: l.dish.id, dishName: l.dish.name, name: l.dish.name, quantity: l.qty, unit_price: l.price, unitTotal: l.price, options: l.options.map((x) => ({ group: x.group, name: x.name, price: x.price })) })),
        total, deliveryFee: fee, discount: disc, couponCode: cupon, notes: chance(0.12) ? pick(["Sin cebolla por favor", "Tocar el timbre 2 veces", "Dejar en conserjería", "Salsa aparte"]) : null,
        status: st, statusHistory: hist, cancellationReason: canceled ? pick(["Cliente pidió cancelar", "Dirección fuera de la zona de reparto"]) : null,
        source: o.canal === "wa" ? "pedir-online" : "ecommerce", channel: o.canal === "ws" ? "manual" : "online", fromApp: !!o.app, orderNumber: o.canal === "wa" ? null : ++onlineNo,
        createdAt: T(createdAt), updatedAt: T(active ? now : closeAt),
      });
      if (o.canal === "wa" || active === "pending") return; // el módulo WhatsApp y los «por aceptar» no pasan al POS
    }

    const rawPayload = {};
    if (o.canal === "mesa") rawPayload.mesa = { covers, garzon: pick(garzones) };
    if (paid) {
      if (method === "webpay") rawPayload.webPayment = { method: "webpay", at: T(createdAt) };
      else if (o.canal !== "apps") rawPayload.posPayment = { method, parts: [{ method, amount: total, received: method === "efectivo" ? Math.ceil(total / 1000) * 1000 : total, change: method === "efectivo" ? Math.ceil(total / 1000) * 1000 - total : 0 }], received: total, tip, change: 0, at: T(closeAt), by: cajero, origin: "caja", balance: 0, cashSessionId: sid };
    }
    const provider = o.canal === "apps" ? (o.app2 === "pya" ? "pedidosya" : "ubereats") : ooId ? "ecommerce" : "pos";
    const vendor = o.canal === "apps" ? (provider === "ubereats" ? "Uber Eats" : "PedidosYa") : o.canal === "tienda" ? `QC-${BRAND}-${o.app ? "App" : "Web"}` : o.canal === "retiro" && name.startsWith("Venta rápida") ? "" : `QC-${BRAND}`;
    const stage = canceled ? "delivered" : !active ? "delivered" : active === "ready" ? "ready" : active === "route" ? "out_for_delivery" : "preparing";
    const posStatus = canceled ? "canceled" : !active ? "delivered" : active === "ready" ? "ready" : active === "route" ? "on_the_way" : "preparing";
    pos.push({
      id: id("po"), restaurantId: rid, externalId: ooId ? `oo-${ooId}` : `qcdemo-${b.key}-${ref}`, provider, posStatus, opsStage: stage,
      saleType: o.canal === "mesa" ? "dine-in" : isDel ? "delivery" : o.canal === "retiro" && name.startsWith("Venta rápida") ? "quick" : "pickup", isDelivery: isDel,
      tableLabel: o.canal === "mesa" ? (o.mesa || pick(mesaLabels)) : null,
      customerName: name, customerEmail: cust && o.canal !== "apps" ? cust.email : "", customerPhone: phone, addressLine: isDel ? street() : "",
      customerLat: isDel ? nearLat() : null, customerLng: isDel ? nearLng() : null,
      totalAmount: total, paidAmount: paid ? total : 0, tipAmount: tip, deliveryFee: fee, discountAmount: disc, vendorName: vendor || null, orderReference: ref,
      items: lines.map((l) => ({ productName: l.dish.name, quantity: l.qty, unit_price: l.price, options: l.options.map((x) => ({ name: x.name, price: x.price })) })),
      rawPayload, cashSessionId: paid && o.canal !== "apps" ? sid : null,
      assignedDriverId: driver?.id ?? null, assignedTo: driver?.displayName ?? null, isAssigned: !!driver,
      createdAt: T(createdAt), updatedAt: T(active ? now : closeAt),
      completedAt: active || canceled ? null : T(closeAt), opsDeliveredAt: active || canceled ? null : T(closeAt),
      opsReadyForDeliveryAt: active === "preparing" || active === "mesa" ? null : T(ready),
      opsDispatchedAt: isDel && (!active || active === "route") && !canceled ? T(dispatched) : null,
    });
    if (paid && !active && o.canal !== "apps") {
      const ds = daySales.get(o.d) ?? { total: 0, tips: 0, count: 0, by: {} };
      ds.total += total - tip; ds.tips += tip; ds.count++; ds.by[method] = (ds.by[method] ?? 0) + total; daySales.set(o.d, ds);
    }
  }

  // Clientes con nombre de esta sucursal + pedidos anónimos.
  const mine = customers.filter((c) => c.home === bi);
  const custByDay = new Map();
  for (const c of mine) for (const d of c.dates) { const l = custByDay.get(d) ?? []; l.push(c); custByDay.set(d, l); }
  for (let d = DIAS - 1; d >= 0; d--) {
    const wk = [0.8, 0.75, 0.85, 0.95, 1.1, 1.45, 1.3][dowAgo(d)];
    let count = Math.round(34 * b.weight * wk * between(0.85, 1.15) * (0.85 + 0.25 * (1 - d / DIAS)));
    if (d === 0) count = Math.max(2, Math.round(count * Math.min(1, Math.max(0.08, (nowMin - 9.5 * 60) / (13 * 60)))));
    for (const c of custByDay.get(d) ?? []) {
      const x = r();
      const canal = x < 0.5 ? "tienda" : x < 0.62 ? "ws" : x < 0.74 ? "delivery" : x < 0.86 ? "retiro" : "mesa";
      addOrder({ d, canal, cust: c, app: canal === "tienda" && chance(0.35) });
      count--;
    }
    for (let i = 0; i < Math.max(0, count); i++) {
      const x = r();
      const canal = x < 0.48 ? "mesa" : x < 0.6 ? "retiro" : x < 0.68 ? "delivery" : x < 0.8 ? "tienda" : x < 0.84 ? "ws" : "apps";
      addOrder({ d, canal, app: canal === "tienda" && chance(0.3), app2: chance(0.55) ? "uber" : "pya" });
    }
    if (d <= 30 && chance(0.7)) for (let i = 0; i < int(1, 3); i++) addOrder({ d, canal: "wa" }); // módulo Pedidos WhatsApp
  }
  // Ahora mismo: mesas abiertas y pedidos en curso (tablero del POS, cocina, seguimiento).
  const libres = [...mesaLabels].sort(() => r() - 0.5);
  for (let i = 0; i < (bi === 0 ? 4 : 2); i++) addOrder({ d: 0, canal: "mesa", active: "mesa", mesa: libres[i] });
  const loyal = mine.filter((c) => c.kind === "frecuente");
  addOrder({ d: 0, canal: "tienda", cust: loyal[0], active: "preparing", tipo: "delivery" });
  addOrder({ d: 0, canal: "tienda", cust: loyal[1], active: "ready", tipo: "pickup", app: true });
  addOrder({ d: 0, canal: "delivery", cust: loyal[2], active: "route" });
  addOrder({ d: 0, canal: "apps", active: "preparing", app2: "uber" });
  addOrder({ d: 0, canal: "retiro", active: "ready" });
  if (bi === 0) { addOrder({ d: 0, canal: "tienda", active: "pending", tipo: "delivery" }); addOrder({ d: 0, canal: "wa", active: "pending" }); }

  // Totales de cajas cerradas (con algunas diferencias de arqueo).
  for (const c of cajas) {
    const ds = daySales.get(c._d);
    if (!c.isOpen && ds) {
      const exp = { efectivo: 50000 + (ds.by.efectivo ?? 0), debito: ds.by.debito ?? 0, credito: ds.by.credito ?? 0, transferencia: ds.by.transferencia ?? 0, tarjeta: ds.by.tarjeta ?? 0 };
      const diff = chance(0.15) ? pick([-2000, -1000, -500, 500, 1000]) : 0;
      Object.assign(c, { totalSales: ds.total, totalTips: ds.tips, closedAccounts: ds.count, expectedAmounts: exp, countedAmounts: { ...exp, efectivo: exp.efectivo + diff }, difference: diff, note: diff ? (diff < 0 ? "Faltó sencillo" : "Sobró una propina no registrada") : null });
    }
    delete c._d;
  }
  for (const s of shifts) { const c = cajas.find((x) => x.shiftId === s.id); if (c?.totalSales) s.totalSales = c.totalSales; }
  shifts.forEach((x) => add("PosShift", x));
  cajas.forEach((x) => add("PosCashSession", x));
  for (const c of cajas) {
    const d = Math.round((now.getTime() - new Date(c.openedAt).getTime()) / DAY);
    if (d <= 30 && chance(0.4)) add("PosCashMovement", { id: id("cmov"), restaurantId: rid, cashSessionId: c.id, tipo: chance(0.7) ? "retiro" : "ingreso", monto: pick([10000, 15000, 20000, 30000]), motivo: pick(["Pago de hielo", "Compra de pan de emergencia", "Sencillo para la caja", "Propinas al equipo", "Gas"]), registradoPor: cajero, createdAt: T(addMin(new Date(c.openedAt), int(120, 600))) });
  }
  // Distintas mesas para las cuentas abiertas
  web.forEach((x) => add("OnlineOrder", x));
  pos.forEach((x) => add("PosOrder", x));

  // ── Encuestas de satisfacción, reseñas privadas y recuperación ──
  const done = web.filter((w) => w.status === "DONE" && w.source === "ecommerce" && w.customerEmail && new Date(w.createdAt).getTime() > now.getTime() - 75 * DAY);
  const COMENT = ["Llegó rápido y caliente, la Burger Fuego increíble", "Muy rico todo, volveremos a pedir", "El chacarero es el mejor de Santiago", "Se demoró un poco más de lo esperado", "Las papas llegaron un poco frías", "Excelente atención y buena presentación", "Muy buena relación precio-calidad"];
  for (const w of done.filter(() => chance(0.38))) {
    const v = () => (chance(0.68) ? 5 : chance(0.65) ? 4 : int(2, 3));
    add("EcommerceSurveyResponse", { id: id("enc"), restaurantId: rid, orderId: w.id, customerName: w.customerName, ratings: { q_comida: { t: "¿Qué tal la comida?", v: v() }, q_tiempo: { t: "¿Llegó a tiempo?", v: v() }, q_web: { t: "¿Qué tal fue pedir en la web?", v: v() } }, comment: chance(0.35) ? pick(COMENT) : null, createdAt: T(addMin(new Date(w.createdAt), int(180, 300))) });
  }
  const RCOM = ["Excelente atención y la comida increíble", "El lomo vetado en su punto, felicitaciones", "La espera fue un poco larga un sábado", "Muy buen ambiente en la terraza", "Las porciones son generosas", "El pisco sour muy bueno", "La música estaba muy fuerte", "Volveremos con la familia"];
  for (let i = 0; i < (bi === 0 ? 34 : 22); i++) { const rating = chance(0.62) ? 5 : chance(0.6) ? 4 : int(1, 3); add("PrivateReview", { id: id("rev"), restaurantId: rid, rating, comment: chance(0.75) ? pick(RCOM) : null, authorName: pick(FIRST), isRead: chance(0.7), createdAt: T(chileAt(int(0, 88), int(13, 22), int(0, 59))) }); }

  const lostRisk = mine.filter((c) => c.kind === "perdido" || c.kind === "riesgo");
  lostRisk.forEach((c, i) => {
    const last = Math.min(...c.dates);
    const auto = c.kind === "riesgo" ? "at_risk" : i % 3 === 0 ? "abandonment_survey" : "recovery_incentive";
    const sentAgo = Math.max(1, last - (c.kind === "riesgo" ? 21 : 31));
    if (sentAgo >= last) return;
    const conv = auto === "recovery_incentive" && i % 2 === 0 && sentAgo > 3;
    const st = conv ? "converted" : auto === "abandonment_survey" ? "clicked" : chance(0.5) ? "opened" : "sent";
    const cupon = auto === "recovery_incentive" ? `VUELVE-${crypto.randomBytes(3).toString("hex").toUpperCase()}` : null;
    let convOrder = null;
    if (conv) { const dd = Math.max(0, sentAgo - int(1, 3)); c.dates.push(dd); const before = pos.length; addOrder({ d: dd, canal: "tienda", cust: c }); const p = pos.slice(before)[0]; const wnew = web.at(-1); if (wnew) add("OnlineOrder", wnew); if (p) { add("PosOrder", p); convOrder = wnew?.id ?? p.id; } }
    add("RecoveryEnrollment", {
      id: id("rcv"), restaurantId: rid, customerEmail: c.email, customerPhone: c.phone, customerName: c.name, automation: auto, status: st, couponCode: cupon,
      sentAt: T(chileAt(sentAgo, 11, 5)), openedAt: st !== "sent" ? T(chileAt(Math.max(0, sentAgo - 1), 13, 20)) : null, clickedAt: st === "clicked" || conv ? T(chileAt(Math.max(0, sentAgo - 1), 13, 25)) : null,
      convertedAt: conv ? T(chileAt(Math.max(0, sentAgo - 2), 20, 10)) : null, convertedOrderId: convOrder,
      surveyReason: auto === "abandonment_survey" ? pick(["price", "delivery_slow", "no_occasion", "competitor", "quality"]) : null, surveyAnsweredAt: auto === "abandonment_survey" ? T(chileAt(Math.max(0, sentAgo - 1), 13, 30)) : null,
      contextJson: { daysSince: last, orders: c.dates.length }, createdAt: T(chileAt(sentAgo + 1, 9, 0)), updatedAt: T(now),
    });
  });

  // ── Loyalty ──
  const progId = id("loy");
  add("LoyaltyProgram", { id: progId, restaurantId: rid, name: `Tarjeta ${BRAND}`, active: true, cardColorHex: "#1F1A17", stampColorHex: "#E4572E", stampIcon: "🔥", stampGoal: 8, rewards: [{ stamp: 4, reward: "Bebida gratis" }, { stamp: 8, reward: "Burger Clásica gratis" }], description: "Junta sellos con cada visita y gana premios.", heroText: "Cada visita suma un sello", birthdayEnabled: true, birthdayTitle: "¡Feliz cumpleaños!", birthdayMessage: "Hoy te regalamos un postre.", scanEnabled: true, geoEnabled: false, createdAt: T(createdLocal), updatedAt: T(now) });
  const miembros = mine.filter((c) => c.kind !== "nuevo" || chance(0.5));
  const extra = Array.from({ length: bi === 0 ? 14 : 9 }, () => { const c = mkCust("miembro", bi); c.dates = [int(2, 80)]; c.birth = new Date(Date.UTC(int(1978, 2002), int(0, 11), int(1, 28), 12)); return c; });
  const txs = [];
  [...miembros, ...extra].forEach((c) => {
    const mid = id("lm");
    const visitas = c.dates.length || 1;
    const enrolled = Math.max(...c.dates, 1);
    add("LoyaltyMember", { id: mid, programId: progId, restaurantId: rid, name: c.name, email: c.email, phone: c.phone, stamps: visitas % 8, completedCards: Math.floor(visitas / 8), redeemedTiers: visitas % 8 >= 4 && chance(0.5) ? [4] : [], authToken: crypto.randomBytes(16).toString("hex"), enrolledAt: T(chileAt(enrolled, 13, 10)), lastStampAt: T(chileAt(Math.min(...c.dates), 14, 0)), birthDate: T(c.birth), revoked: false, createdAt: T(chileAt(enrolled, 13, 10)), updatedAt: T(now) });
    c.dates.forEach((d, i) => {
      txs.push({ id: id("lt"), memberId: mid, type: "STAMP_ADD", amount: 1, createdAt: T(chileAt(d, 14, int(0, 59))) });
      if ((i + 1) % 8 === 0) { txs.push({ id: id("lt"), memberId: mid, type: "REWARD_EARN", amount: 1, createdAt: T(chileAt(d, 14, 59)) }); if (chance(0.7)) txs.push({ id: id("lt"), memberId: mid, type: "REWARD_REDEEM", amount: 1, note: "Burger Clásica", createdAt: T(chileAt(Math.max(0, d - 2), 13, 30)) }); }
    });
  });
  txs.forEach((x) => add("LoyaltyTransaction", x));
  add("LoyaltyBroadcast", { id: id("lb"), restaurantId: rid, title: "Doble sello este fin de semana", body: "Este viernes y sábado cada visita suma 2 sellos 🔥", recipients: miembros.length, filter: "all", createdAt: T(chileAt(18, 11, 0)) });
  add("LoyaltyBroadcast", { id: id("lb"), restaurantId: rid, title: "Te extrañamos", body: "Vuelve esta semana y te regalamos una bebida.", recipients: Math.round(miembros.length / 3), filter: "inactive", createdAt: T(chileAt(41, 11, 0)) });

  // ── Clientes registrados en la carta (QRUser + RestaurantClient) ──
  const registrados = mine.filter((c, i) => i % 2 === 0);
  const qrIdBy = new Map();
  registrados.forEach((c) => {
    const qid = id("qru");
    qrIdBy.set(c.email, qid);
    add("QRUser", { id: qid, name: c.name, email: c.email, birthDate: T(c.birth), dietType: chance(0.15) ? "VEGETARIAN" : null, restrictions: [], dislikes: [], verifiedAt: T(chileAt(Math.max(...c.dates), 13, 0)), unsubscribedAt: c.kind === "perdido" && chance(0.2) ? T(chileAt(20, 10, 0)) : null, createdAt: T(chileAt(Math.max(...c.dates), 13, 0)), updatedAt: T(now) });
    add("RestaurantClient", { id: id("rc"), qrUserId: qid, restaurantId: rid, source: pick(["carta", "birthday", "genio", "carta"]), isActive: true, registeredAt: T(chileAt(Math.max(...c.dates), 13, 0)), createdAt: T(chileAt(Math.max(...c.dates), 13, 0)), updatedAt: T(now) });
  });

  // ── Menú digital: visitas, platos vistos, búsquedas, llamadas al garzón, fila ──
  const SEARCH0 = ["sushi", "completo", "sin gluten", "vegano postre", "michelada", "empanada de pino"];
  for (let d = 59; d >= 0; d--) {
    const wk = [0.8, 0.75, 0.85, 0.95, 1.1, 1.45, 1.3][dowAgo(d)];
    let n = Math.round(30 * b.weight * wk * between(0.75, 1.25));
    if (d === 0) n = Math.round(n * Math.min(1, Math.max(0.1, (nowMin - 9.5 * 60) / (13 * 60))));
    for (let k = 0; k < n; k++) {
      const gid = id("g"), sId = id("se");
      let startedAt = chileAt(d, chance(0.55) ? int(12, 15) : int(19, 22), int(0, 59));
      if (startedAt > now) startedAt = new Date(now.getTime() - int(5, 90) * 60000);
      const reg = chance(0.12) ? pick(registrados) : null;
      const views = int(1, 6);
      const vistos = Array.from({ length: views }, () => ({ dishId: pickW(vendibles).id, detailMs: chance(0.7) ? int(2000, 25000) : 0 }));
      add("GuestProfile", { id: gid, createdAt: T(startedAt), lastSeenAt: T(startedAt), visitCount: chance(0.3) ? int(2, 6) : 1, totalSessions: 1, deviceType: chance(0.88) ? "mobile" : "desktop", linkedQrUserId: reg ? qrIdBy.get(reg.email) : null });
      add("Session", { id: sId, guestId: gid, qrUserId: reg ? qrIdBy.get(reg.email) : null, restaurantId: rid, startedAt: T(startedAt), endedAt: T(addMin(startedAt, views)), durationMs: views * int(20000, 70000), isQrScan: chance(0.75), deviceType: "mobile", cartaLang: chance(0.9) ? "es" : chance(0.6) ? "en" : "pt", language: "es", viewUsed: "premium", isReturningVisitor: chance(0.3), dishesViewed: vistos, isBot: false, searchesCount: 0 });
      add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: "SESSION_START", sessionId: sId, dbSessionId: sId, guestId: gid, createdAt: T(startedAt) });
      vistos.forEach((v, i) => add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: "DISH_VIEW", sessionId: sId, dbSessionId: sId, guestId: gid, dishId: v.dishId, createdAt: T(new Date(startedAt.getTime() + (i + 1) * 25000)) }));
      if (chance(0.06)) add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: "SEARCH_PERFORMED", sessionId: sId, dbSessionId: sId, guestId: gid, query: pick(SEARCH0), resultsCount: 0, createdAt: T(startedAt) });
      if (chance(0.05)) add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: "SEARCH_PERFORMED", sessionId: sId, dbSessionId: sId, guestId: gid, query: pick(["burger", "pisco", "vegano", "lomo"]), resultsCount: int(1, 5), createdAt: T(startedAt) });
      if (chance(0.08)) add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: "FILTER_APPLIED", sessionId: sId, dbSessionId: sId, guestId: gid, query: pick(["vegano", "sin gluten", "picante"]), createdAt: T(startedAt) });
    }
    // Llamadas al garzón
    const calls = d <= 30 ? int(1, 4) : 0;
    for (let i = 0; i < calls; i++) { const at = d === 0 ? new Date(now.getTime() - int(3, 100) * 60000) : chileAt(d, pick([13, 14, 20, 21]), int(0, 59)); add("WaiterCall", { id: id("wc"), restaurantId: rid, tableName: pick(mesaLabels), calledAt: T(at), answeredAt: d === 0 && i < 2 ? null : T(addMin(at, int(1, 5))), createdAt: T(at) }); }
  }
  // Fila de espera de hoy
  [["Familia Rojas", 5, "WAITING"], ["Paula M.", 2, "WAITING"], ["Grupo oficina", 8, "NEAR"], ["Tomás", 3, "DONE"], ["Carolina", 2, "CANCELLED"]].forEach(([n, p, st], i) => add("QueueEntry", { id: id("q"), restaurantId: rid, number: i + 1, name: n, phone: fakePhone(7000 + i + bi * 10), partySize: p, status: st, source: i % 2 ? "public" : "staff", createdAt: T(new Date(now.getTime() - (50 - i * 8) * 60000)), updatedAt: T(now), calledAt: st === "DONE" ? T(new Date(now.getTime() - 30 * 60000)) : null }));

  // Embudo de la tienda online (últimos 60 días)
  const tiendaPorDia = new Map();
  web.filter((w) => w.source === "ecommerce" && w.channel === "online").forEach((w) => { const d = Math.floor((now.getTime() - new Date(w.createdAt).getTime()) / DAY); tiendaPorDia.set(d, (tiendaPorDia.get(d) || 0) + 1); });
  for (let d = 59; d >= 0; d--) {
    const pedidos = tiendaPorDia.get(d) || 0;
    const visitas = Math.round(pedidos * between(5, 8) + int(4, 10) * b.weight);
    for (let k = 0; k < visitas; k++) {
      const s = id("st");
      let t = chileAt(d, chance(0.5) ? int(12, 14) : int(19, 21), int(0, 59)); if (t > now) t = new Date(now.getTime() - int(5, 60) * 60000);
      const ev = (type, extra = {}, min = 0) => add("StatEvent", { id: id("ev"), restaurantId: rid, eventType: type, sessionId: s, createdAt: T(addMin(t, min)), ...extra });
      ev("STORE_VIEW");
      const compra = k < pedidos;
      if (compra || chance(0.65)) ev("STORE_DISH_VIEW", { dishId: pickW(vendibles).id }, 1);
      if (compra || chance(0.32)) ev("STORE_CART_ADD", { dishId: pickW(vendibles).id }, 2);
      if (compra || chance(0.12)) ev("STORE_CHECKOUT_START", {}, 4);
      if (compra) ev("STORE_ORDER_PLACED", {}, 7);
      else if (chance(0.07)) { const it = pickW(comida); ev("STORE_CHECKOUT_ABANDON", { metadata: { cartItems: [{ name: it.name, price: it.price, quantity: int(1, 2) }] } }, 6); }
      if (chance(0.015)) ev("STORE_COUPON_ATTEMPT", { metadata: { code: pick(["GRATIS", "DESCUENTO20", "PRIMERACOMPRA"]), success: false } }, 5);
    }
  }

  // ── App (dispositivos ficticios: tokens inválidos, nunca llegan a un teléfono) ──
  for (let i = 0; i < (bi === 0 ? 140 : 85); i++) { const at = chileAt(int(0, 88), int(10, 22), int(0, 59)); add("AppDevice", { id: id("app"), restaurantId: rid, platform: chance(0.58) ? "ios" : "android", token: `qcdemo-token-falso-${crypto.randomBytes(12).toString("hex")}`, customerPhone: chance(0.4) ? fakePhone(int(1, 79)) : null, optedIn: chance(0.82), lastSeenAt: T(new Date(Math.min(now.getTime(), at.getTime() + int(0, 30) * DAY))), createdAt: T(at) }); }
  [["Lunes de burger 🍔", "Hoy la Burger Clásica a $7.900. ¡Pídela en la app!", 20], ["Nuevo en la carta", "Llegó la Burger Fuego, con jalapeños y chipotle 🔥", 9], ["Happy hour", "De 18 a 20 h, 30% en pisco sour y cervezas", 3]].forEach(([t, bd, d]) => { const tot = bi === 0 ? 110 : 70; add("AppPushLog", { id: id("push"), restaurantId: rid, title: t, body: bd, sent: tot - int(2, 8), failed: int(2, 8), total: tot, createdAt: T(chileAt(d, 12, 0)) }); });

  // ── Finanzas ──
  const DEF = [
    ["Carnes y Pescados", "EXPENSE", "Proveedores", "🥩", "#ef4444"], ["Verduras y Frutas", "EXPENSE", "Proveedores", "🥦", "#22c55e"], ["Lácteos y Huevos", "EXPENSE", "Proveedores", "🥛", "#f59e0b"], ["Abarrotes y Secos", "EXPENSE", "Proveedores", "🫙", "#a78bfa"], ["Bebidas y Licores", "EXPENSE", "Proveedores", "🍷", "#8b5cf6"],
    ["Luz y Gas", "EXPENSE", "Operaciones", "⚡", "#f59e0b"], ["Agua", "EXPENSE", "Operaciones", "💧", "#3b82f6"], ["Arriendo", "EXPENSE", "Operaciones", "🏠", "#64748b"], ["Reparaciones y Mantención", "EXPENSE", "Operaciones", "🔧", "#94a3b8"], ["Aseo y Limpieza", "EXPENSE", "Operaciones", "🧹", "#06b6d4"], ["Packaging y Desechables", "EXPENSE", "Operaciones", "📦", "#84cc16"],
    ["Sueldos", "EXPENSE", "Personal", "👥", "#6366f1"], ["Movilización", "EXPENSE", "Personal", "🚌", "#0ea5e9"], ["Colación", "EXPENSE", "Personal", "🍱", "#f97316"],
    ["Comisiones Transbank", "EXPENSE", "Administración", "💳", "#1d4ed8"], ["Planes y Software", "EXPENSE", "Administración", "📱", "#7c3aed"], ["Contabilidad", "EXPENSE", "Administración", "🧾", "#475569"], ["Impuestos y Patentes", "EXPENSE", "Administración", "🏛️", "#374151"],
    ["Publicidad Digital", "EXPENSE", "Marketing", "📣", "#f43f5e"], ["Material Gráfico", "EXPENSE", "Marketing", "🎨", "#ec4899"],
    ["Ventas Efectivo", "INCOME", "Ventas", "💵", "#22c55e"], ["Ventas Transbank", "INCOME", "Ventas", "💳", "#16a34a"], ["Ventas App / Delivery", "INCOME", "Ventas", "📱", "#15803d"], ["Otros Ingresos", "INCOME", null, "💰", "#4ade80"],
  ];
  const cat = {};
  DEF.forEach(([n, t, g, ic, col], i) => { cat[n] = id("fc"); add("FinancialCategory", { id: cat[n], restaurantId: rid, name: n, type: t, group: g, icon: ic, color: col, position: i, isActive: true, createdAt: T(createdLocal) }); });
  const fe = (catName, amount, date, description, source = "MANUAL") => add("FinancialEntry", { id: id("fe"), restaurantId: rid, categoryId: cat[catName], amount: Math.round(amount), type: DEF.find((x) => x[0] === catName)[1], date: T(date), description, source, createdAt: T(date), updatedAt: T(date) });
  // Ingresos semanales a partir de las ventas generadas.
  const semana = new Map();
  for (const p of pos) { if (p.posStatus === "canceled" || p.paidAmount === 0) continue; const d = Math.floor((now.getTime() - new Date(p.createdAt).getTime()) / DAY); const w = Math.floor(d / 7); const k = p.provider === "ubereats" || p.provider === "pedidosya" || p.provider === "ecommerce" ? "app" : p.rawPayload?.posPayment?.method === "efectivo" ? "ef" : "tb"; const s = semana.get(w) || { ef: 0, tb: 0, app: 0 }; s[k] += p.totalAmount; semana.set(w, s); }
  for (const [w, s] of semana) { if (w === 0) continue; const f = chileAt(w * 7, 10, 0); fe("Ventas Efectivo", s.ef, f, "Depósito ventas en efectivo de la semana"); fe("Ventas Transbank", s.tb * 0.97, f, "Abono Transbank semanal"); fe("Ventas App / Delivery", s.app * 0.82, f, "Liquidación tienda online y apps de delivery"); }
  for (const mAgo of [3, 2, 1, 0]) {
    const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - mAgo, 1, 15));
    const dia = (n) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), n, 15));
    const ok = (dt) => dt <= now && dt >= chileAt(DIAS + 5, 0);
    const k = b.weight;
    const gastos = [["Arriendo", 3200000 * k, 5, "Arriendo del local"], ["Sueldos", 9800000 * k, 30, "Remuneraciones del mes"], ["Luz y Gas", 620000 * k, 12, "Boleta Enel + Metrogas"], ["Agua", 95000 * k, 14, "Boleta Aguas Andinas"], ["Comisiones Transbank", 310000 * k, 8, "Comisiones del mes anterior"], ["Planes y Software", 89000, 3, "QuieroComer y otros"], ["Contabilidad", 180000, 10, "Honorarios contador"], ["Publicidad Digital", 250000 * k, 15, "Instagram y Meta Ads"], ["Aseo y Limpieza", 85000 * k, 20, "Insumos de aseo"], ["Colación", 140000 * k, 28, "Colaciones del equipo"], ["Reparaciones y Mantención", int(40000, 180000), 22, "Mantención de la campana"], ["Impuestos y Patentes", 150000 * k, 25, "PPM y patente"]];
    for (const [c2, monto, dd, desc] of gastos) { const dt = dia(dd); if (ok(dt)) fe(c2, monto * between(0.95, 1.05), dt, desc); }
  }
  const CAT_PROV = { carnes: "Carnes y Pescados", verduras: "Verduras y Frutas", lacteos: "Lácteos y Huevos", abarrotes: "Abarrotes y Secos", bebidas: "Bebidas y Licores", pan: "Abarrotes y Secos" };
  for (const { c } of compras) { const k = Object.entries(provIds).find(([, v]) => v === c.proveedorId)?.[0]; if (c.estadoPago === "pagado") fe(CAT_PROV[k], c.totalDeclarado, new Date(c.fecha), `Factura ${c.documentoFolio} · ${c.proveedorNombre}`); }
  // Movimientos bancarios recientes por conciliar.
  let saldo = 18500000 * b.weight;
  for (let d = 16; d >= 1; d--) {
    for (let j = 0; j < int(1, 3); j++) {
      const credit = chance(0.45) ? round100(between(250000, 1900000) * b.weight) : null;
      const debit = credit ? null : round100(between(35000, 900000) * b.weight);
      saldo += (credit || 0) - (debit || 0);
      const desc = credit ? pick(["ABONO TRANSBANK", "TRANSFERENCIA DE CLIENTE", "ABONO APP DELIVERY", "DEPOSITO EFECTIVO"]) : pick(["PAGO PROVEEDOR CARNES DEL SUR", "TRANSF A VERDULERIA LA VEGA", "PAC ENEL", "PAGO TARJETA", "COMPRA LIDER", "TRANSF A DISTRIBUIDORA CENTRAL"]);
      add("BankMovement", { id: id("bm"), restaurantId: rid, date: T(chileAt(d, 10, int(0, 59))), description: desc, credit, debit, balance: Math.round(saldo), source: "BCI_XLSX", externalKey: `qcdemo-${b.key}-${d}-${j}`, status: d > 9 ? "RECONCILED" : chance(0.5) ? "SUGGESTED" : "PENDING", suggestedCatId: debit ? cat[desc.includes("CARNES") ? "Carnes y Pescados" : desc.includes("VEGA") ? "Verduras y Frutas" : "Abarrotes y Secos"] : cat["Ventas Transbank"], createdAt: T(now) });
    }
  }

  // ── Saldo de delivery (ledger ficticio; saldo final 0 para que no se pueda pedir un courier real) ──
  add("DeliveryWalletTxn", { id: id("wal"), restaurantId: rid, amount: 30000, type: "topup", description: "Recarga de ejemplo (ficticia)", balanceAfter: 30000, createdBy: "demo", createdAt: T(chileAt(40, 11, 0)) });
  add("DeliveryWalletTxn", { id: id("wal"), restaurantId: rid, amount: -18500, type: "charge", description: "Courier externo (ejemplo)", balanceAfter: 11500, createdBy: "demo", createdAt: T(chileAt(33, 20, 10)) });
  add("DeliveryWalletTxn", { id: id("wal"), restaurantId: rid, amount: -11500, type: "charge", description: "Courier externo (ejemplo)", balanceAfter: 0, createdBy: "demo", createdAt: T(chileAt(21, 21, 5)) });

  // ── Restaurante ──
  const cupones = [
    { id: "qcdbien", code: "BIENVENIDA10", type: "discount", label: "10% en tu primer pedido", appOnly: false, startDate: null, endDate: null, startTime: null, endTime: null, maxUses: null, isEnabled: true, daysOfWeek: [], discountType: "percent", appliesPickup: true, discountValue: 10, freeProductId: null, maxUsesPerUser: 1, minOrderAmount: 10000, appliesDelivery: true, maxDiscountAmount: 5000, discountIncludesDelivery: false },
    { id: "qcdfu15", code: "FUEGO15", type: "discount", label: "15% fines de semana", appOnly: false, startDate: null, endDate: null, startTime: null, endTime: null, maxUses: 500, isEnabled: true, daysOfWeek: ["V", "S", "D"], discountType: "percent", appliesPickup: true, discountValue: 15, freeProductId: null, maxUsesPerUser: 4, minOrderAmount: 15000, appliesDelivery: true, maxDiscountAmount: 8000, discountIncludesDelivery: false },
    { id: "qcdapp", code: "APPFUEGO", type: "discount", label: "Solo en la app", appOnly: true, startDate: null, endDate: null, startTime: null, endTime: null, maxUses: null, isEnabled: true, daysOfWeek: [], discountType: "fixed", appliesPickup: true, discountValue: 2000, freeProductId: null, maxUsesPerUser: 2, minOrderAmount: 12000, appliesDelivery: true, maxDiscountAmount: null, discountIncludesDelivery: false },
    { id: "qcdsep", code: "FIESTAS18", type: "discount", label: "Fiestas Patrias (vencido)", appOnly: false, startDate: "2026-09-15", endDate: "2026-09-21", startTime: "10:00", endTime: "23:30", maxUses: 200, isEnabled: false, daysOfWeek: [], discountType: "percent", appliesPickup: true, discountValue: 18, freeProductId: null, maxUsesPerUser: 2, minOrderAmount: 15000, appliesDelivery: true, maxDiscountAmount: 10000, discountIncludesDelivery: false },
  ];
  const restaurant = {
    id: rid, slug: b.slug, name: BRAND, description: "Parrilla, sándwiches y hamburguesas a fuego vivo. Local de demostración de QuieroComer: todos los datos son ficticios.",
    phone: "+56 2 0000 0000", whatsapp: "+56 9 0000 0000", address: b.address, commune: b.commune, communeSlug: null, lat: b.lat, lng: b.lng, cartaTheme: "PREMIUM", cartaColorMode: "LIGHT", cartaAccentColor: COLOR,
    isActive: false, ownerId, brandSlug: BRAND_SLUG, dietType: "OMNIVORE", enabledLangs: ["es", "en", "pt"], profileType: "RESTAURANT",
    plan: "PREMIUM", subscriptionStatus: "ACTIVE", currentPeriodEnd: "2099-12-31T00:00:00.000Z", lastPaymentAt: T(chileAt(4, 10, 0)), billingExempt: true,
    loyaltyStatus: "ACTIVE", loyaltyPeriodEnd: "2099-12-31T00:00:00.000Z", isDemo: false, demoOnboardingDone: true, menuImported: true,
    weeklyEmailEnabled: false, weeklyInsightsEnabled: false, birthdayEmailEnabled: false, birthdayPerk: "Postre gratis el día de tu cumpleaños", birthdayPerkConditions: "Mostrando tu carnet, consumo mínimo $10.000.",
    multiMenuEnabled: true, controlEnabled: true, orderingEnabled: true, orderingNavHidden: false, orderingMode: "whatsapp", orderingPhone: "+56900000000", orderingDelivery: "BOTH", orderingMinAmount: 8000, orderingWaitTime: "30-40 min", orderingNote: "Local de demostración: los pedidos no se preparan.", orderingPaymentMethods: "efectivo,transferencia",
    orderingBusinessHours: HORAS_DIAS, scheduleJson: { v: 2, dias: HORAS_DIAS, propio: { tienda: false, whatsapp: false } },
    reviewMode: "private", reviewReward: "10% de descuento en tu próxima visita", financialEnabled: true,
    ecommerceEnabled: true, ecommerceConfig: null, ecommerceStoreConfig: storeConfig(b), ecommerceDeliveryZones: [], ecommerceDeliveryConfig: { mode: "distance", origin: { lat: b.lat, lng: b.lng }, originAddress: b.address, basePrice: 1490, pricePerKm: 500, roundingMult: 100, maxKm: 6 },
    ecommerceHours: { enabled: true, days: HORAS_DIAS, closures: [{ id: "qcdcierre", from: "2026-12-25T00:00", to: "2026-12-25T23:59", reason: "Navidad", affectsDelivery: true, affectsPickup: true }] },
    ecommerceCoupons: cupones, ecommerceAccompaniments: { items: [{ name: "Servilletas", qtyPer: 2, minOrder: 0, perAmount: 10000 }, { name: "Pebre extra", qtyPer: 1, minOrder: 15000, perAmount: 20000 }], rules: [], groups: [], perAmountEnabled: true, perProductEnabled: false },
    bodegaEnabled: true, bodegaId, centroPedidosEnabled: true, deliveryBalance: 0,
    centroPedidosConfig: { boardView: "list", uberEnabled: false, pedidosyaEnabled: false, posTablesEnabled: true, posCashEnabled: true, posChargesEnabled: true, posSendToToteat: false, mesaReadyButton: true, quickSaleAskName: true, autoDeliverPickup: false, alertOpenOrdersOnClose: true, prepAlertMinutes: 45, readyAlertMinutes: 20,
      paymentMethods: [{ key: "efectivo", label: "Efectivo", emitsFiscal: false }, { key: "debito", label: "Débito", emitsFiscal: false }, { key: "credito", label: "Crédito", emitsFiscal: false }, { key: "transferencia", label: "Transferencia", emitsFiscal: false }] },
    posEnabled: true, posFloorConfig: floor, appEnabled: true, queueEnabled: true, queuePhoneRequired: true, waiterPanelActive: true, qrActivatedAt: T(createdLocal), genioFabEnabled: false, filterBarEnabled: true,
    sharkposEnabled: false, facturaEnabled: false, orderSeq: onlineNo, viewerSections: null, createdAt: T(createdLocal), updatedAt: T(now),
  };
  rows.Restaurant = [...(rows.Restaurant || []), restaurant];
  // Suscripción: todo activo, a $0 y exento de cobro (como Kojo / Hand Roll en docs/decisions/006 §8).
  [["pos-expande", "plan", "__plans"], ["tienda-alto", "plan", "tienda-online"], ["carta-qr", "addon", null], ["pedidos-wa", "addon", null], ["loyalty", "addon", null], ["repartidores", "addon", null], ["apps-delivery", "addon", null], ["mesas", "addon", null], ["recuperacion", "addon", null], ["finanzas", "addon", null]]
    .forEach(([itemId, itemType, categoryId]) => add("billing_subscription", { id: id("bill"), restaurantId: rid, itemId, itemType, categoryId, status: "ACTIVE", priceOverride: 0, activatedAt: T(createdLocal), createdAt: T(createdLocal), updatedAt: T(now) }));
}

// ════════════════════════════════════════════════════════════════════════════════════
//  ESCRITURA
// ════════════════════════════════════════════════════════════════════════════════════
const ORDEN = [
  "RestaurantOwner", "Bodega", "Restaurant", "billing_subscription", "PosSector", "PosTable", "PosStaff", "TeamMember", "Driver", "DeliveryResponsible",
  "MenuGroup", "ModifierTemplate", "ModifierTemplateGroup", "ModifierTemplateOption", "Category", "Dish", "_DishToModifierTemplate", "ProductoCanal", "Promotion", "HappyHour", "Announcement", "EcommercePage",
  "Proveedor", "FamiliaConfig", "Insumo", "Compra", "CompraLinea", "InsumoLote", "MovimientoInsumo", "Conteo", "ConteoLinea", "Preparacion", "Receta", "RecetaLinea",
  "PosShift", "PosCashSession", "PosCashMovement", "OnlineOrder", "PosOrder", "EcommerceSurveyResponse", "PrivateReview", "RecoveryEnrollment",
  "LoyaltyProgram", "LoyaltyMember", "LoyaltyTransaction", "LoyaltyBroadcast", "QRUser", "RestaurantClient", "GuestProfile", "Session", "StatEvent", "WaiterCall", "QueueEntry",
  "AppDevice", "AppPushLog", "FinancialCategory", "FinancialEntry", "BankMovement", "DeliveryWalletTxn",
];
rows.RestaurantOwner = [owner];
// Quitar duplicados exactos (pedidos de clientes recuperados que se agregaron dos veces).
for (const t of ["OnlineOrder", "PosOrder"]) { const seen = new Set(); rows[t] = rows[t].filter((x) => (seen.has(x.id) ? false : seen.add(x.id))); }
const faltan = Object.keys(rows).filter((t) => !ORDEN.includes(t));
if (faltan.length) throw new Error("Tablas sin orden: " + faltan.join(", "));

console.log(`Local demo «${BRAND}» — ${BRANCHES.map((b) => b.slug).join(", ")}`);
for (const t of ORDEN) if (rows[t]?.length) console.log(`  ${t.padEnd(26)} ${rows[t].length}`);
const totalFilas = Object.values(rows).reduce((s, x) => s + x.length, 0);
console.log(`  TOTAL ${totalFilas} filas`);

if (DRY) {
  const out = process.env.DRY_OUT;
  if (out) fs.writeFileSync(out, JSON.stringify(rows));
  console.log("(--dry: no se escribió nada)");
  process.exit(0);
}

// Verificaciones previas: no pisar nada existente.
const yaOwner = await rest("GET", `RestaurantOwner?email=eq.${OWNER_EMAIL}&select=id`);
if (yaOwner.length) throw new Error(`Ya existe un owner con email «${OWNER_EMAIL}» (${yaOwner[0].id}). Me detengo.`);
for (const b of BRANCHES) { const x = await rest("GET", `Restaurant?slug=eq.${b.slug}&select=id`); if (x.length) throw new Error(`Ya existe el slug ${b.slug}. Me detengo.`); }
const marca = await rest("GET", `Restaurant?brandSlug=eq.${BRAND_SLUG}&select=id`); if (marca.length) throw new Error(`Ya existe la marca ${BRAND_SLUG}. Me detengo.`);
const emails = rows.QRUser.map((q) => q.email);
for (let i = 0; i < emails.length; i += 80) { const x = await rest("GET", `QRUser?email=in.(${emails.slice(i, i + 80).map((e) => `"${e}"`).join(",")})&select=email`); if (x.length) throw new Error(`QRUser ya existe: ${x.map((y) => y.email).join(", ")}`); }

for (const t of ORDEN) if (rows[t]?.length) await insertar(t, rows[t], t === "_DishToModifierTemplate" ? "A,B" : "id");
manifiesto.terminadoEn = new Date().toISOString();
manifiesto.resumen = { ownerId, restaurantes: restIds, slugs: BRANCHES.map((b) => b.slug), brandSlug: BRAND_SLUG, conteos: Object.fromEntries(ORDEN.filter((t) => rows[t]?.length).map((t) => [t, rows[t].length])) };
guardarManifiesto();
console.log("Listo. Manifiesto en", MANIFIESTO);
