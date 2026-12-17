// Reservas › importar desde resOS (u otro sistema) por planilla CSV. El navegador lee el archivo y manda las filas
// por partes; aquí se reconocen las columnas solas (inglés o español, export o plantilla de resOS) y se guardan:
//  · Reservas: cada fila es una reserva pasada o futura (origen «import»). No se repiten: cada una tiene un id
//    externo (el de resOS o uno armado con fecha+hora+nombre+correo). Las pasadas que quedaron «aprobadas» cuentan
//    como visita (en resOS casi nadie marca la llegada).
//  · Clientes: nombre, correo, teléfono y notas. Nunca borra lo que ya existe; solo completa.
// Solo servidor.
import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, claveDe, enChile, instanteChile, nuevoCodigo, nuevoId, nuevoToken, type Estado } from "@/lib/reservas/db";

type Fila = Record<string, unknown>;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");

const CAMPOS: Record<string, string[]> = {
  id: ["id", "_id", "bookingid", "reservationid", "idreserva"],
  nombre: ["name", "guestname", "guestfullname", "fullname", "nombre", "cliente", "customer", "customername"],
  nombre1: ["firstname", "guestfirstname", "nombrepila"],
  apellido: ["lastname", "guestlastname", "apellido", "apellidos"],
  email: ["email", "guestemail", "mail", "correo", "correoelectronico", "emailaddress"],
  telefono: ["phone", "guestphonenumber", "guestphone", "phonenumber", "telefono", "celular", "movil", "mobile", "whatsapp"],
  fecha: ["date", "fecha", "datetime", "bookingdate", "dia", "start", "startdate"],
  hora: ["time", "hora", "bookingtime", "starttime"],
  personas: ["people", "peoplecovers", "covers", "guests", "personas", "pax", "comensales", "partysize", "numberofpeople"],
  estado: ["status", "estado", "bookingstatus"],
  comentario: ["comment", "guestcomment", "comentario", "comentarios", "message", "mensaje"],
  nota: ["internalnote", "note", "notes", "nota", "notainterna", "note1", "note2", "note3", "guestnote"],
  duracion: ["duration", "duracion", "durationminutes"],
  marketing: ["newsletter", "marketing", "acceptsmarketing", "acceptsnewsletter", "optin", "marketingoptin"],
};

/** Encuentra cada campo en una fila (por el nombre de la columna). */
function campo(f: Fila, k: keyof typeof CAMPOS): string {
  const want = CAMPOS[k];
  for (const [col, val] of Object.entries(f)) {
    if (val == null || val === "") continue;
    if (want.includes(norm(col))) return String(val).trim();
  }
  // Columnas anidadas del export de resOS («guest.email» ya cae arriba al normalizar; esto cubre objetos).
  const g = f.guest as Record<string, unknown> | undefined;
  if (g && typeof g === "object") for (const [col, val] of Object.entries(g)) if (val && want.includes(norm(col))) return String(val).trim();
  return "";
}
function notas(f: Fila): string {
  const out: string[] = [];
  for (const [col, val] of Object.entries(f)) if (val && CAMPOS.nota.includes(norm(col))) out.push(String(val).trim());
  return [...new Set(out)].join(" · ").slice(0, 500);
}

/** Fecha y hora de Chile a partir de lo que venga: «2025-03-14», «14/03/2025», «2025-03-14T22:00:00Z», «7:30 PM»… */
function fechaHora(fRaw: string, hRaw: string): [string, string] | null {
  let fecha = "", hora = "";
  if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(fRaw)) {
    const d = new Date(fRaw);
    if (!isNaN(+d)) { if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(fRaw)) [fecha, hora] = enChile(d); else { fecha = fRaw.slice(0, 10); hora = fRaw.slice(11, 16); } }
  }
  if (!fecha) {
    let m = fRaw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) fecha = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    else if ((m = fRaw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) {
      const y = m[3].length === 2 ? `20${m[3]}` : m[3];
      fecha = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; // día/mes/año (Chile)
    }
    const t = fRaw.match(/\b(\d{1,2}):(\d{2})/);
    if (t && !hRaw) hRaw = fRaw.slice(fRaw.indexOf(t[0]));
  }
  if (!hora && hRaw) {
    const t = hRaw.match(/(\d{1,2})[:.h](\d{2})\s*([ap]\.?\s?m\.?)?/i);
    if (t) {
      let h = Number(t[1]);
      const pm = t[3] && /p/i.test(t[3]), am = t[3] && /a/i.test(t[3]);
      if (pm && h < 12) h += 12;
      if (am && h === 12) h = 0;
      hora = `${String(h % 24).padStart(2, "0")}:${t[2]}`;
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(+new Date(`${fecha}T12:00:00Z`))) return null;
  return [fecha, /^\d{2}:\d{2}$/.test(hora) ? hora : "20:00"];
}

function estadoDe(raw: string, pasada: boolean): Estado {
  const s = norm(raw);
  if (/noshow|nollego|noasistio/.test(s)) return "no_llego";
  if (/cancel|declin|rechaz|delet|borr|anul/.test(s)) return s.startsWith("declin") || s.startsWith("rechaz") ? "rechazada" : "cancelada";
  if (/arriv|seat|left|lleg|sentad|termin|finish|complet|done/.test(s)) return "termino";
  if (/request|pend|solicit|waitlist|espera/.test(s)) return pasada ? "cancelada" : "solicitada";
  return pasada ? "termino" : "reservada";
}

const si = (v: string) => /^(1|true|yes|si|sí|x|y)$/i.test(v.trim());

export type ResultadoImport = { leidas: number; guardadas: number; repetidas: number; malas: number; ejemplosMalos: string[] };

export async function importarReservas(rid: string, filas: Fila[]): Promise<ResultadoImport> {
  await asegurarTablas();
  const [hoy] = enChile();
  const out: ResultadoImport = { leidas: filas.length, guardadas: 0, repetidas: 0, malas: 0, ejemplosMalos: [] };
  const valores: Prisma.Sql[] = [];
  const clientes = new Map<string, { nombre: string; email: string; telefono: string; marketing: boolean }>();
  for (const f of filas.slice(0, 1000)) {
    const fh = fechaHora(campo(f, "fecha"), campo(f, "hora"));
    let nombre = campo(f, "nombre") || [campo(f, "nombre1"), campo(f, "apellido")].filter(Boolean).join(" ");
    const email = campo(f, "email").toLowerCase(), telefono = campo(f, "telefono").slice(0, 30);
    if (!nombre) nombre = email.split("@")[0] || "";
    if (!fh || !nombre) { out.malas++; if (out.ejemplosMalos.length < 3) out.ejemplosMalos.push(Object.values(f).slice(0, 4).join(", ").slice(0, 80)); continue; }
    const [fecha, hora] = fh;
    const personas = Math.max(1, Math.min(200, Math.round(Number(campo(f, "personas").replace(/[^\d]/g, "")) || 2)));
    const estado = estadoDe(campo(f, "estado"), fecha < hoy);
    const dur = Math.max(30, Math.min(480, Math.round(Number(campo(f, "duracion")) || (personas <= 2 ? 90 : 120))));
    const ext = campo(f, "id") || crypto.createHash("sha1").update(`${fecha}|${hora}|${nombre.toLowerCase()}|${email}|${personas}`).digest("hex").slice(0, 20);
    const clave = claveDe(email, telefono);
    const ahora = new Date();
    const visita = ["termino"].includes(estado) ? instanteChile(fecha, hora) : null;
    valores.push(Prisma.sql`(${nuevoId()}, ${rid}, ${nuevoCodigo()}, ${nuevoToken()}, ${clave}, ${nombre.slice(0, 80)}, ${email.slice(0, 120)}, ${telefono}, ${personas}, ${fecha}, ${hora}, ${instanteChile(fecha, hora)}, ${dur}, ${estado}, 'import', ${campo(f, "comentario").slice(0, 500)}, ${notas(f)}, ${si(campo(f, "marketing"))}, ${visita}::timestamp(3), ${visita}::timestamp(3), ${estado === "cancelada" ? ahora : null}::timestamp(3), ${"imp:" + ext.slice(0, 80)})`);
    if (clave) {
      const prev = clientes.get(clave);
      clientes.set(clave, { nombre: nombre.slice(0, 80) || prev?.nombre || "", email: email || prev?.email || "", telefono: telefono || prev?.telefono || "", marketing: (prev?.marketing || false) || si(campo(f, "marketing")) });
    }
  }
  for (let i = 0; i < valores.length; i += 200) {
    const lote = valores.slice(i, i + 200);
    const n = await prisma.$executeRaw`INSERT INTO "Reserva" ("id","restaurantId","codigo","token","clave","nombre","email","telefono","personas","fecha","hora","inicio","duracionMin","estado","origen","comentario","notaInterna","marketing","llegoAt","terminoAt","canceladaAt","extId")
      VALUES ${Prisma.join(lote)} ON CONFLICT ("restaurantId","extId") DO NOTHING`;
    out.guardadas += n;
    out.repetidas += lote.length - n;
  }
  await guardarClientes(rid, [...clientes.entries()].map(([clave, c]) => ({ clave, ...c, notas: "" })), "import");
  return out;
}

export async function importarClientes(rid: string, filas: Fila[]): Promise<ResultadoImport> {
  await asegurarTablas();
  const out: ResultadoImport = { leidas: filas.length, guardadas: 0, repetidas: 0, malas: 0, ejemplosMalos: [] };
  const lista = new Map<string, { clave: string; nombre: string; email: string; telefono: string; marketing: boolean; notas: string }>();
  for (const f of filas.slice(0, 1000)) {
    const email = campo(f, "email").toLowerCase(), telefono = campo(f, "telefono").slice(0, 30);
    const nombre = (campo(f, "nombre") || [campo(f, "nombre1"), campo(f, "apellido")].filter(Boolean).join(" ")).slice(0, 80);
    const clave = claveDe(email, telefono);
    if (!clave) { out.malas++; if (out.ejemplosMalos.length < 3) out.ejemplosMalos.push(Object.values(f).slice(0, 3).join(", ").slice(0, 80)); continue; }
    if (lista.has(clave)) out.repetidas++;
    lista.set(clave, { clave, nombre, email, telefono, marketing: si(campo(f, "marketing")), notas: notas(f) });
  }
  out.guardadas = await guardarClientes(rid, [...lista.values()], "import");
  return out;
}

async function guardarClientes(rid: string, cs: { clave: string; nombre: string; email: string; telefono: string; marketing: boolean; notas: string }[], origen: string): Promise<number> {
  let n = 0;
  for (let i = 0; i < cs.length; i += 200) {
    const lote = cs.slice(i, i + 200).map((c) => Prisma.sql`(${nuevoId("rc")}, ${rid}, ${c.clave}, ${c.nombre}, ${c.email}, ${c.telefono}, ${c.notas}, ${c.marketing}, ${origen})`);
    n += await prisma.$executeRaw`INSERT INTO "ReservaCliente" ("id","restaurantId","clave","nombre","email","telefono","notas","marketing","origen") VALUES ${Prisma.join(lote)}
      ON CONFLICT ("restaurantId","clave") DO UPDATE SET
        "nombre" = CASE WHEN "ReservaCliente"."nombre" = '' THEN EXCLUDED."nombre" ELSE "ReservaCliente"."nombre" END,
        "email" = CASE WHEN "ReservaCliente"."email" = '' THEN EXCLUDED."email" ELSE "ReservaCliente"."email" END,
        "telefono" = CASE WHEN "ReservaCliente"."telefono" = '' THEN EXCLUDED."telefono" ELSE "ReservaCliente"."telefono" END,
        "notas" = CASE WHEN "ReservaCliente"."notas" = '' THEN EXCLUDED."notas" ELSE "ReservaCliente"."notas" END,
        "marketing" = "ReservaCliente"."marketing" OR EXCLUDED."marketing",
        "updatedAt" = CURRENT_TIMESTAMP`;
  }
  return n;
}
