/**
 * SimpleFactura API wrapper for Chilean electronic invoicing.
 * Docs: https://documentacion.simplefactura.cl
 */

const BASE_URL = "https://api.simplefactura.cl";
const SUCURSAL = "Casa_Matriz";

// Emisor (QuieroComer / Evolución Gastronómica SpA)
const EMISOR = {
  RUTEmisor: "78123543-1",
  RznSoc: "EVOLUCION GASTRONOMICA SPA",
  GiroEmis: "ACTIVIDADES DE PROGRAMACION INFORMATICA",
  Acteco: [620100],
  DirOrigen: "EMILIO VAISSE 760 DP 2703 TORRE A",
  CmnaOrigen: "Nunoa",
  CiudadOrigen: "Santiago",
  Telefono: [],
  CorreoEmisor: "favoritez@gmail.com",
};

// Ambiente SII: 0 = certificación (pruebas, sin validez tributaria), 1 = producción.
// Se controla con la env SIMPLEFACTURA_AMBIENTE; default 0 (seguro) hasta confirmar
// que el emisor está habilitado en producción y con folios CAF cargados.
const AMBIENTE: 0 | 1 = process.env.SIMPLEFACTURA_AMBIENTE === "1" ? 1 : 0;

/** Ambiente SII configurado: 0=certificación, 1=producción. */
export function siiAmbiente(): 0 | 1 {
  return AMBIENTE;
}
/** true si el wrapper está apuntando a producción SII. */
export function enProduccion(): boolean {
  return AMBIENTE === 1;
}
/** Datos públicos del emisor (razón social QuieroComer). */
export const EMISOR_INFO = { rut: EMISOR.RUTEmisor, razonSocial: EMISOR.RznSoc };

// ── Auth ──

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  // Use static token from env if available
  const staticToken = process.env.SIMPLEFACTURA_TOKEN;
  if (staticToken) return staticToken;

  // Otherwise use JWT flow
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const email = process.env.SIMPLEFACTURA_EMAIL;
  const password = process.env.SIMPLEFACTURA_PASSWORD;
  if (!email || !password) throw new Error("SimpleFactura credentials not configured");

  const res = await fetch(`${BASE_URL}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`SimpleFactura auth failed: ${res.status} ${text}`);
  }

  const data = await res.json();
  cachedToken = {
    token: data.accessToken || data.token,
    expiresAt: new Date(data.expiresAt || Date.now() + 23 * 3600_000).getTime(),
  };
  return cachedToken.token;
}

async function sfFetch(path: string, body: any, method = "POST"): Promise<any> {
  const token = await getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  const contentType = res.headers.get("content-type") || "";

  // PDF endpoint returns binary
  if (contentType.includes("application/pdf") || path.includes("/pdf")) {
    if (!res.ok) throw new Error(`SimpleFactura PDF error: ${res.status}`);
    return { pdf: Buffer.from(await res.arrayBuffer()) };
  }

  const data = await res.json();
  if (!res.ok || data.status >= 400) {
    throw new Error(`SimpleFactura error: ${data.message || JSON.stringify(data.errors || data)}`);
  }
  return data;
}

// ── Date helpers ──

function todayChile(): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Normaliza un RUT al formato EXACTO que exige el SII en el XML del DTE (RUTRecep/RUTEmisor):
 * cuerpo sin puntos + guion + dígito verificador en mayúscula → "76192083-9" / "76192083-K".
 * Acepta cualquier formato de entrada (con/sin puntos, con/sin guion, con espacios): quita todo
 * separador y reinserta el guion antes del DV. NO valida; usar isValidRut antes de emitir.
 */
export function rutSII(rut: string): string {
  const clean = String(rut || "").replace(/[.\s-]/g, "").toUpperCase();
  if (clean.length < 2) return clean; // vacío o solo DV → se deja pasar; la validación lo atrapa
  return `${clean.slice(0, -1)}-${clean.slice(-1)}`;
}
// Alias interno (compat con llamadas previas).
const formatRut = rutSII;

// ── Boleta Electrónica (DTE 39) ──

export interface BoletaInput {
  /** Monto total con IVA incluido */
  montoTotal: number;
  /** Items de la boleta */
  items: { nombre: string; cantidad: number; precioUnitario: number; descripcion?: string }[];
  /** RUT del receptor (opcional, "66666666-6" para anónimo) */
  rutReceptor?: string;
  /** Nombre del receptor */
  nombreReceptor?: string;
  /** Email para enviar la boleta */
  emailReceptor?: string;
  /** Fecha de emisión (default: hoy Chile) */
  fecha?: string;
}

export async function emitirBoleta(input: BoletaInput) {
  const fecha = input.fecha || todayChile();

  const body = {
    Documento: {
      Encabezado: {
        IdDoc: {
          TipoDTE: 39,
          IndServicio: 3,
          FchEmis: fecha,
        },
        Emisor: EMISOR,
        Receptor: {
          RUTRecep: input.rutReceptor ? formatRut(input.rutReceptor) : "66666666-6",
          RznSocRecep: input.nombreReceptor || "Consumidor Final",
          CorreoRecep: input.emailReceptor || undefined,
        },
        Totales: {
          MntTotal: input.montoTotal,
        },
      },
      Detalle: input.items.map((item, i) => ({
        NroLinDet: i + 1,
        NmbItem: item.nombre.slice(0, 80),
        DscItem: item.descripcion?.slice(0, 1000) || undefined,
        QtyItem: item.cantidad,
        PrcItem: item.precioUnitario,
        MontoItem: item.cantidad * item.precioUnitario,
      })),
    },
    Observaciones: "Documento emitido por QuieroComer.cl",
  };

  const result = await sfFetch(`/invoiceV2/${SUCURSAL}`, body);
  return {
    folio: result.data?.folio,
    tipoDTE: 39,
    total: input.montoTotal,
    fecha,
    raw: result,
  };
}

// ── Factura Electrónica (DTE 33) ──

export interface FacturaInput {
  /** Monto neto (sin IVA) */
  montoNeto: number;
  /** Items de la factura */
  items: { nombre: string; cantidad: number; precioUnitarioNeto: number; descripcion?: string }[];
  /** Datos del receptor (obligatorios para factura) */
  receptor: {
    rut: string;
    razonSocial: string;
    giro: string;
    direccion: string;
    comuna: string;
    ciudad?: string;
    email?: string;
  };
  /** Fecha de emisión (default: hoy Chile) */
  fecha?: string;
}

export async function emitirFactura(input: FacturaInput) {
  const fecha = input.fecha || todayChile();
  const iva = Math.round(input.montoNeto * 0.19);
  const total = input.montoNeto + iva;

  const body = {
    Documento: {
      Encabezado: {
        IdDoc: {
          TipoDTE: 33,
          FchEmis: fecha,
          FmaPago: 1, // contado
        },
        Emisor: EMISOR,
        Receptor: {
          RUTRecep: formatRut(input.receptor.rut),
          RznSocRecep: input.receptor.razonSocial,
          GiroRecep: input.receptor.giro,
          DirRecep: input.receptor.direccion,
          CmnaRecep: input.receptor.comuna,
          CiudadRecep: input.receptor.ciudad || input.receptor.comuna,
          CorreoRecep: input.receptor.email || undefined,
        },
        Totales: {
          MntNeto: input.montoNeto,
          TasaIVA: 19,
          IVA: iva,
          MntTotal: total,
        },
      },
      Detalle: input.items.map((item, i) => ({
        NroLinDet: i + 1,
        NmbItem: item.nombre.slice(0, 80),
        DscItem: item.descripcion?.slice(0, 1000) || undefined,
        QtyItem: item.cantidad,
        PrcItem: item.precioUnitarioNeto,
        MontoItem: item.cantidad * item.precioUnitarioNeto,
      })),
    },
    Observaciones: "Documento emitido por QuieroComer.cl",
  };

  const result = await sfFetch(`/invoiceV2/${SUCURSAL}`, body);
  return {
    folio: result.data?.folio,
    tipoDTE: 33,
    montoNeto: input.montoNeto,
    iva,
    total,
    fecha,
    raw: result,
  };
}

// ── Nota de Crédito Electrónica (DTE 61) ──

export interface NotaCreditoInput {
  /** Documento que se corrige/anula (normalmente una factura 33). */
  referencia: {
    folioFactura: number;   // folio del documento referenciado
    fechaFactura: string;   // fecha de emisión del documento referenciado (YYYY-MM-DD)
    tipoDocRef?: number;    // tipo del doc referenciado (default 33 = factura afecta)
    /** 1 = anula · 2 = corrige texto · 3 = corrige montos (CodRef del SII). */
    codigo: 1 | 2 | 3;
    razon: string;          // motivo (RazonRef)
  };
  /** Receptor (debe coincidir con el de la factura referenciada). */
  receptor: {
    rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; ciudad?: string; email?: string;
  };
  /** Monto neto a acreditar (para anulación = neto de la factura; para rebaja = monto rebajado). */
  montoNeto: number;
  items: { nombre: string; cantidad: number; precioUnitarioNeto: number; descripcion?: string }[];
  fecha?: string;           // fecha de emisión de la NC (default hoy Chile)
}

/**
 * Emite una Nota de Crédito Electrónica (DTE 61) referenciando un documento previo.
 * El SII EXIGE la referencia (tipo + folio + fecha del documento original) y un CodRef
 * coherente con el monto. Misma estructura JSON que emitirFactura + bloque Referencia.
 */
export async function emitirNotaCredito(input: NotaCreditoInput) {
  const fecha = input.fecha || todayChile();
  const iva = Math.round(input.montoNeto * 0.19);
  const total = input.montoNeto + iva;
  const tpoDocRef = input.referencia.tipoDocRef ?? 33;

  const body = {
    Documento: {
      Encabezado: {
        IdDoc: {
          TipoDTE: 61,
          FchEmis: fecha,
        },
        Emisor: EMISOR,
        Receptor: {
          RUTRecep: formatRut(input.receptor.rut),
          RznSocRecep: input.receptor.razonSocial,
          GiroRecep: input.receptor.giro,
          DirRecep: input.receptor.direccion,
          CmnaRecep: input.receptor.comuna,
          CiudadRecep: input.receptor.ciudad || input.receptor.comuna,
          CorreoRecep: input.receptor.email || undefined,
        },
        Totales: {
          MntNeto: input.montoNeto,
          TasaIVA: 19,
          IVA: iva,
          MntTotal: total,
        },
      },
      Detalle: input.items.map((item, i) => ({
        NroLinDet: i + 1,
        NmbItem: item.nombre.slice(0, 80),
        DscItem: item.descripcion?.slice(0, 1000) || undefined,
        QtyItem: item.cantidad,
        PrcItem: item.precioUnitarioNeto,
        MontoItem: item.cantidad * item.precioUnitarioNeto,
      })),
      // Referencia obligatoria al documento que se corrige/anula.
      Referencia: [
        {
          NroLinRef: 1,
          TpoDocRef: String(tpoDocRef),
          FolioRef: String(input.referencia.folioFactura),
          FchRef: input.referencia.fechaFactura,
          CodRef: input.referencia.codigo,
          RazonRef: input.referencia.razon.slice(0, 90),
        },
      ],
    },
    Observaciones: "Documento emitido por QuieroComer.cl",
  };

  const result = await sfFetch(`/invoiceV2/${SUCURSAL}`, body);
  return {
    folio: result.data?.folio,
    tipoDTE: 61,
    montoNeto: input.montoNeto,
    iva,
    total,
    fecha,
    raw: result,
  };
}

// ── Descargar PDF ──

export async function descargarPDF(folio: number, tipoDTE: number): Promise<Buffer> {
  const result = await sfFetch("/dte/pdf", {
    credenciales: {
      rutEmisor: EMISOR.RUTEmisor,
      nombreSucursal: "Casa Matriz",
    },
    dteReferenciadoExterno: {
      folio,
      codigoTipoDte: tipoDTE,
      ambiente: AMBIENTE,
    },
  });
  return result.pdf;
}

// ── Enviar por email ──

/**
 * Envía por correo un DTE ya emitido (con PDF y XML adjuntos).
 * Contrato real SimpleFactura (/dte/enviar/mail → EnvioMailInput):
 *   { rutEmpresa, dte:{folio,tipoDTE}, mail:{to:[],ccos:[],ccs:[]}, xml, pdf, comments }
 * OJO: `mail.to` es un ARRAY de correos, no un string.
 */
export async function enviarPorEmail(folio: number, tipoDTE: number, email: string | string[], comments?: string) {
  const to = (Array.isArray(email) ? email : [email]).map((e) => e.trim()).filter(Boolean);
  return sfFetch("/dte/enviar/mail", {
    rutEmpresa: EMISOR.RUTEmisor,
    dte: { folio, tipoDTE },
    mail: { to, ccos: [], ccs: [] },
    xml: true,
    pdf: true,
    comments: comments || "Factura electrónica — QuieroComer",
  });
}

// ── Emitir boleta para suscripción QC ──

export interface SuscripcionInput {
  planNombre: string; // "Gold", "Premium"
  montoTotal: number; // con IVA incluido
  rutCliente?: string;
  nombreCliente: string;
  emailCliente: string;
  periodo?: string; // "junio 2026"
}

export async function emitirBoletaSuscripcion(input: SuscripcionInput) {
  const montoNeto = Math.round(input.montoTotal / 1.19);

  const result = await emitirBoleta({
    montoTotal: input.montoTotal,
    items: [{
      nombre: `Suscripción QuieroComer Plan ${input.planNombre}`,
      cantidad: 1,
      precioUnitario: input.montoTotal,
      descripcion: input.periodo ? `Servicio correspondiente al período ${input.periodo}` : undefined,
    }],
    rutReceptor: input.rutCliente,
    nombreReceptor: input.nombreCliente,
    emailReceptor: input.emailCliente,
  });

  return result;
}

export async function emitirFacturaSuscripcion(input: SuscripcionInput & {
  rutEmpresa: string;
  razonSocial: string;
  giro: string;
  direccion: string;
  comuna: string;
}) {
  const montoNeto = Math.round(input.montoTotal / 1.19);

  const result = await emitirFactura({
    montoNeto,
    items: [{
      nombre: `Suscripción QuieroComer Plan ${input.planNombre}`,
      cantidad: 1,
      precioUnitarioNeto: montoNeto,
      descripcion: input.periodo ? `Servicio correspondiente al período ${input.periodo}` : undefined,
    }],
    receptor: {
      rut: input.rutEmpresa,
      razonSocial: input.razonSocial,
      giro: input.giro,
      direccion: input.direccion,
      comuna: input.comuna,
      email: input.emailCliente,
    },
  });

  return result;
}

// ── Consulta de folios CAF disponibles (diagnóstico) ──

// Extrae un conteo de folios desde respuestas de SimpleFactura con formas variadas:
// número directo, { cantidad }, { foliosDisponibles }, o un arreglo de rangos CAF
// (cada uno con desde/hasta/cantidad/disponibles) que se suma.
function contarFolios(data: unknown): number {
  if (typeof data === "number") return data;
  if (Array.isArray(data)) return data.reduce((s, d) => s + contarFolios(d), 0);
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of ["disponibles", "foliosDisponibles", "cantidad", "cantidadFolios", "foliosRestantes", "total"]) {
      if (typeof o[k] === "number") return o[k] as number;
    }
    // Rango CAF { desde, hasta } → cantidad de folios en el rango.
    if (typeof o.desde === "number" && typeof o.hasta === "number") {
      return Math.max(0, (o.hasta as number) - (o.desde as number) + 1);
    }
  }
  return 0;
}

async function consultarFolios(
  path: "/folios/consultar/disponibles" | "/folios/consultar/sin-uso",
  tipoDTE: number,
  ambiente: 0 | 1,
): Promise<number> {
  const result = await sfFetch(path, {
    rutEmpresa: EMISOR.RUTEmisor,
    tipoDTE,
    ambiente,
  });
  return contarFolios(result?.data);
}

/** Igual que consultarFolios pero devuelve la respuesta cruda (diagnóstico). */
export async function consultarFoliosRaw(
  path: "/folios/consultar/disponibles" | "/folios/consultar/sin-uso",
  tipoDTE: number,
  ambiente: 0 | 1 = AMBIENTE,
): Promise<unknown> {
  return sfFetch(path, { rutEmpresa: EMISOR.RUTEmisor, tipoDTE, ambiente });
}

/**
 * Folios disponibles consultados EN VIVO al SII (requiere certificado del emisor
 * cargado y empresa habilitada). tipoDTE: 33 = factura afecta · 39 = boleta afecta.
 */
export async function consultarFoliosDisponibles(
  tipoDTE: number,
  ambiente: 0 | 1 = AMBIENTE,
): Promise<number> {
  return consultarFolios("/folios/consultar/disponibles", tipoDTE, ambiente);
}

/**
 * Folios ya timbrados y SIN USO cargados en SimpleFactura (lo que realmente
 * permite emitir ahora, sin consultar al SII en vivo).
 */
export async function consultarFoliosSinUso(
  tipoDTE: number,
  ambiente: 0 | 1 = AMBIENTE,
): Promise<number> {
  return consultarFolios("/folios/consultar/sin-uso", tipoDTE, ambiente);
}
