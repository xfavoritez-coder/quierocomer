// Prueba gratis de 7 días desde la landing de quierocomer.com (formulario «Prueba 7 días gratis»).
// Al registrarse: se crea el local con una carta de ejemplo y se envía UN correo con usuario, contraseña y el botón
// para entrar. Ese botón (auto-login firmado) valida el correo y, la primera vez, activa la prueba con todo encendido.
// Solo servidor.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/** Marca del Lead para reconocer el registro de la landing (sellerId queda null: es un lead web). */
export const ORIGEN_LANDING = "landing";
export const DIAS_PRUEBA = 7;

/** Contraseña al azar, fácil de copiar (sin 0/O ni 1/l). Nunca derivada del nombre del local. */
export function claveAlAzar(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = crypto.randomBytes(10);
  let s = "";
  for (let i = 0; i < 10; i++) s += abc[b[i] % abc.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

type Opc = [nombre: string, ajuste: number];
type Grupo = { nombre: string; requerido?: boolean; max?: number; opciones: Opc[] };
const EJEMPLO: { categoria: string; productos: { nombre: string; precio: number; desc: string; foto?: string; grupos?: Grupo[] }[] }[] = [
  { categoria: "Para compartir", productos: [
    { nombre: "Papas rústicas", precio: 4900, desc: "Papas con cáscara, romero y sal de mar.", foto: "papas",
      grupos: [{ nombre: "Salsa", requerido: true, opciones: [["Mayo casera", 0], ["Ketchup", 0], ["Alioli", 500]] }] },
  ] },
  { categoria: "Principales", productos: [
    { nombre: "Hamburguesa de la casa", precio: 9900, desc: "Carne de 180 g, queso, lechuga y tomate en pan brioche.", foto: "burger",
      grupos: [
        { nombre: "Punto de la carne", requerido: true, opciones: [["A punto", 0], ["Tres cuartos", 0], ["Bien cocida", 0]] },
        { nombre: "Agregados", max: 3, opciones: [["Queso cheddar", 1000], ["Tocino", 1500], ["Palta", 1200]] },
      ] },
    { nombre: "Pizza margarita", precio: 10900, desc: "Salsa de tomate, mozzarella y albahaca fresca.", foto: "pizza",
      grupos: [{ nombre: "Tamaño", requerido: true, opciones: [["Individual", 0], ["Mediana", 3000], ["Familiar", 6000]] }] },
    { nombre: "Bowl teriyaki", precio: 9490, desc: "Arroz, pollo glaseado, palta y verduras salteadas.", foto: "bowl" },
  ] },
  { categoria: "Bebidas", productos: [
    { nombre: "Limonada menta jengibre", precio: 3500, desc: "Recién hecha.",
      grupos: [{ nombre: "Endulzante", opciones: [["Azúcar", 0], ["Sin azúcar", 0], ["Stevia", 0]] }] },
  ] },
];

// Si cambias los nombres de esta carta, actualiza src/lib/registro/cartaEjemploNombres.ts (la bienvenida de Mi carta los usa).
/** Local de ejemplo para que el panel no parta vacío y se entienda cómo funciona: 5 productos en 3 categorías,
 *  con modificadores, un salón con 6 mesas y el equipo (Garzón 1, Garzón 2 y Cajero 1). Todo se puede editar o borrar. */
export async function crearCartaEjemplo(restaurantId: string) {
  if (await prisma.category.count({ where: { restaurantId } })) return;
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  for (let ci = 0; ci < EJEMPLO.length; ci++) {
    const c = EJEMPLO[ci];
    const cat = await prisma.category.create({ data: { restaurantId, name: c.categoria, position: ci, scheduleDays: [] }, select: { id: true } });
    for (let di = 0; di < c.productos.length; di++) {
      const d = c.productos[di];
      const plantillas = [];
      for (const g of d.grupos || []) {
        const t = await prisma.modifierTemplate.create({
          data: {
            restaurantId, name: `${d.nombre} · ${g.nombre}`,
            groups: { create: [{ name: g.nombre, required: !!g.requerido, minSelect: g.requerido ? 1 : 0, maxSelect: g.max || 1, position: 0,
              options: { create: g.opciones.map(([name, priceAdjustment], i) => ({ name, priceAdjustment, position: i, isDefault: !!g.requerido && i === 0 })) } }] },
          },
          select: { id: true },
        });
        plantillas.push({ id: t.id });
      }
      await prisma.dish.create({
        data: {
          restaurantId, categoryId: cat.id, name: d.nombre, price: d.precio, description: d.desc, photos: d.foto ? [`${base}/lp/${d.foto}.jpg`] : [], position: di,
          flavorTags: [], tags: [], txDishType: [], txCuisine: [], txMealSlot: [], txIngredient: [], txEstilo: [],
          ...(plantillas.length ? { modifierTemplates: { connect: plantillas } } : {}),
        },
      });
    }
  }
  const k = restaurantId.slice(-8);
  const salon = `ej_${k}_salon`;
  await prisma.posSector.create({ data: { id: salon, restaurantId, name: "Salón", position: 0 } });
  await prisma.posTable.createMany({ data: Array.from({ length: 6 }, (_, i) => ({ id: `ej_${k}_m${i + 1}`, restaurantId, number: i + 1, label: `Mesa ${i + 1}`, sectorId: salon, x: 40 + (i % 3) * 170, y: 40 + Math.floor(i / 3) * 150 })) });
  await prisma.posStaff.createMany({ data: [["Garzón 1", "garzon"], ["Garzón 2", "garzon"], ["Cajero 1", "cajero"]].map(([name, role]) => ({ id: crypto.randomUUID(), restaurantId, name, role, pinHash: "", active: true })) });
}

/** Primera vez que entra desde el correo: el local deja de ser demo. La prueba de 7 días con todos los módulos ya
 *  partió al registrarse (iniciarPruebaCompleta en /api/activar/registrar); si no alcanzó a partir, parte aquí.
 *  Antes (hasta dic 2026) se encendía todo aquí sin fecha de corte. */
export async function activarPruebaLanding(ownerId: string) {
  await prisma.restaurant.updateMany({ where: { ownerId, isDemo: true }, data: { isDemo: false, waiterPanelActive: true } });
  const { iniciarPruebaCompleta } = await import("@/lib/pruebas");
  const rs = await prisma.restaurant.findMany({ where: { ownerId }, select: { id: true } });
  for (const r of rs) await iniciarPruebaCompleta(r.id, { origen: "landing" }).catch((e) => console.error("[pruebaLanding]", e));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Correo único del registro: confirma el correo y trae las credenciales y el acceso al panel. */
export function correoCredencialesHtml(p: { ownerName: string; localName: string; email: string; clave: string; entrarUrl: string; base: string }): string {
  const nombre = esc(p.ownerName.split(" ")[0] || p.ownerName), local = esc(p.localName), email = esc(p.email), clave = esc(p.clave);
  const fila = (k: string, v: string) => `<tr><td style="padding:10px 0;border-bottom:1px solid #EFECE6;font-size:13px;color:#8A857D">${k}</td><td style="padding:10px 0;border-bottom:1px solid #EFECE6;font-size:15px;color:#2A2724;font-weight:600;text-align:right;word-break:break-all">${v}</td></tr>`;
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F5F4F1;font-family:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%">
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:460px;margin:0 auto;padding:28px 16px 36px"><tr><td>
<table cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 18px"><tr>
 <td style="vertical-align:middle;padding-right:6px"><img src="${p.base}/logo.png" alt="" width="24" height="24" style="display:block;width:24px;height:24px"></td>
 <td style="vertical-align:middle;font-size:16px;font-weight:700;color:#2A2724;letter-spacing:-.01em">QuieroComer</td>
</tr></table>
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#ffffff;border-radius:24px;border:1px solid #E8E5DF"><tr><td style="padding:30px 26px 26px">
 <div style="display:inline-block;background:#FFF3DA;color:#8A5A00;font-size:12px;font-weight:700;padding:5px 11px;border-radius:999px">7 días gratis · todo activado</div>
 <h1 style="font-size:24px;line-height:1.2;letter-spacing:-.03em;margin:16px 0 0;color:#2A2724">${nombre}, el panel de ${local} está listo</h1>
 <p style="font-size:15px;line-height:1.55;color:#6E6A64;margin:10px 0 0">Entra con el botón para confirmar tu correo y empezar tu prueba. Te dejamos una carta de ejemplo para que veas cómo funciona todo; después la cambias por la tuya.</p>
 <a href="${p.entrarUrl}" style="display:block;margin:24px 0 0;background:#FEAC01;color:#ffffff;font-size:16px;font-weight:700;text-align:center;text-decoration:none;padding:16px 0;border-radius:14px">Entrar a mi panel →</a>
 <p style="font-size:13px;color:#8A857D;margin:24px 0 2px">Tus datos para entrar cuando quieras:</p>
 <table cellpadding="0" cellspacing="0" border="0" width="100%">
  ${fila("Usuario", email)}
  ${fila("Contraseña", `<span style="font-family:ui-monospace,Menlo,Consolas,monospace;letter-spacing:.02em">${clave}</span>`)}
  ${fila("Panel", `<a href="${p.base}/entrar" style="color:#A86E00;text-decoration:none">quierocomer.com/entrar</a>`)}
 </table>
 <p style="font-size:12px;color:#9A958E;line-height:1.5;margin:20px 0 0">Si no pediste esta prueba, ignora este correo. El botón funciona durante 7 días; después entra con tu usuario y contraseña.</p>
</td></tr></table>
<p style="text-align:center;color:#9A958E;font-size:11px;margin:18px 0 0">QuieroComer · Software para restaurantes, hecho en Chile</p>
</td></tr></table></body></html>`;
}
