// ═══════════════════════════════════════════════════════════
//  Ecommerce — configuración de credenciales por restaurante
//  Vive en Restaurant.ecommerceConfig (JSON). Solo el superadmin
//  la edita. Aquí definimos el shape y helpers de estado.
// ═══════════════════════════════════════════════════════════

export interface WebpayCreds {
  env?: "integration" | "production";
  commerceCode?: string; // solo producción
  apiKey?: string; // solo producción
}

export interface FlowCreds {
  env?: "sandbox" | "production";
  apiKey?: string;
  secretKey?: string;
  // ID del medio de pago de Flow (payment/create). "9" = todos los medios (default).
  // Un ID específico lleva al cliente directo a ese medio (ej. "147" = Flow Pay = tarjetas + Apple/Google Pay).
  paymentMethod?: string;
}

/** TUU (Haulmer) Pago Online: pasarela de pagos por internet con página alojada.
 *  Autenticación por firma HMAC-SHA256 con la llave secreta (server-side). */
export interface TuuCreds {
  env?: "sandbox" | "production";
  accountId?: string;  // x_account_id (proporcionado por TUU)
  secretKey?: string;  // llave secreta para firmar/verificar (cifrada en reposo)
}

export interface MercadoPagoCreds {
  env?: "sandbox" | "production";
  accessToken?: string; // Access Token (secreto, server-side)
  publicKey?: string; // Public Key (opcional)
}

export interface UberDirectCreds {
  customerId?: string; // Uber Direct customer id
  clientId?: string;
  clientSecret?: string;
  signingKey?: string; // clave de firma de webhooks (X-Uber-Signature)
}

export interface PedidosYaCreds {
  env?: "sandbox" | "production";
  clientId?: string;
  clientSecret?: string;
}

/** Google Maps: autocompletado de direcciones, geocoding y (futuro) zonas por mapa. */
export interface GoogleMapsCreds {
  apiKey?: string;
}

/** Twilio WhatsApp: avisa al cliente cuando su pedido entra al Centro de pedidos.
 *  Usa una plantilla aprobada (Content SID) por requisito de WhatsApp para
 *  mensajes iniciados por el negocio. */
export interface TwilioCreds {
  enabled?: boolean;
  accountSid?: string;   // AC...
  authToken?: string;    // token secreto
  from?: string;         // número WhatsApp remitente, ej "+14155238886" (se antepone whatsapp:)
  messagingServiceSid?: string; // alternativa a "from" (MG...)
  contentSid?: string;   // plantilla aprobada de WhatsApp (HX...)
}

/** Credenciales del POS Toteat para inyectar pedidos (estilo Servio / deliveryhandroll). */
export interface ToteatPosCreds {
  apiUrl?: string; // default https://api.toteat.com/mw/or/1.0
  xir?: string; // Restaurant ID
  xil?: string; // Local ID
  xiu?: string; // User ID (por defecto = xil)
  token?: string; // xapitoken
  discountCode?: string; // código de producto Toteat para la línea de descuento (default "DESCUENTO")
  // Formas de pago: ID numérico de Toteat por método de QuieroComer (webpay→5000 "Web Pay",
  // efectivo→1000, etc.). Override para locales con medios de pago customizados. Si el
  // método no está mapeado, se usa paymentTypeDefault; si tampoco, no se manda el pago.
  paymentTypeIds?: Record<string, number>;
  paymentTypeDefault?: number;
}

/** Credenciales del POS Fudo (https://dev.fu.do/integrations-api) para inyectar
 *  pedidos. A diferencia de Toteat (creds por request), Fudo usa OAuth: con
 *  `clientId`+`clientSecret` (de la "Aplicación externa" dada de alta en Fudo:
 *  Administración → Aplicaciones externas) se obtiene un token Bearer que dura
 *  24 h (se cachea y renueva). Además, cada request lleva un `integratorToken`
 *  de partner (header `Fudo-Integrator-Token`), normalmente el mismo para toda
 *  la plataforma → si falta aquí se usa el env `FUDO_INTEGRATOR_TOKEN`. */
export interface FudoPosCreds {
  apiUrl?: string;          // default https://integrations.fu.do/fudo
  clientId?: string;        // de la app externa en Fudo (público)
  clientSecret?: string;    // de la app externa (CIFRADO en reposo)
  integratorToken?: string; // token de partner; si falta usa env FUDO_INTEGRATOR_TOKEN
  // Id del medio de pago en Fudo (de su catálogo de medios) que se reporta en el
  // pedido. Si falta, el pedido se manda sin medio de pago (Fudo lo deja abierto).
  paymentMethodId?: number;
}

export type PosProvider = "none" | "toteat" | "fudo";

/** A qué POS se envían los pedidos del ecommerce (ninguno, Toteat o Fudo). */
export interface PosConfig {
  provider?: PosProvider;
  toteat?: ToteatPosCreds;
  fudo?: FudoPosCreds;
}

/** Sincronización de estado + ubicación del repartidor desde deliveryhandroll.cl.
 *  Solo los locales que el superadmin habilite aquí reciben los status. El vname que
 *  espera DH se arma como "QC-" + vendorName (ej: vendorName "Haruna" → "QC-Haruna"). */
export interface DeliveryHandrollCreds {
  enabled?: boolean;
  vendorName?: string;
}

/** Integración directa con Uber Eats (Marketplace/Orders API) por local, para
 *  recibir los pedidos de Uber Eats en el POS sin pasar por Toteat. La app de
 *  integración es UNA sola a nivel plataforma (env UBEREATS_CLIENT_ID /
 *  UBEREATS_CLIENT_SECRET); cada local solo aporta su `storeId` (id de su tienda
 *  en Uber Eats = store_id del webhook). Requiere partner aprobado + tienda
 *  vinculada a la app. */
export interface UberEatsCreds {
  enabled?: boolean;
  storeId?: string;
  /** Aceptar automáticamente los pedidos al recibirlos (default true). */
  autoAccept?: boolean;
}

/** Credenciales del panel de Delifast del local, para enriquecer el seguimiento
 *  del reparto en el POS (repartidor, estado en vivo, ETA, PIN, ubicación y
 *  timeline). Se consulta admin.delifast.cl con esta sesión (login por email/clave).
 *  `plataforma` es el dominio de la plataforma Delifast del local (ej "quierosushi.cl"). */
export interface DelifastCreds {
  enabled?: boolean;
  email?: string;
  password?: string;
  plataforma?: string;
  /** Id del local en Delifast (el que viaja en el webhook como `local`). Permite
   *  mapear local→restaurante sin tocar la env var DELIFAST_LOCAL_MAP de Vercel:
   *  el webhook /api/pos/delivery-status resuelve el restaurante buscando el local
   *  que tenga este id guardado (fallback a la env var). Se guarda como texto. */
  localId?: string;
  /** ISO de cuándo el panel rechazó las credenciales (contraseña cambiada en Delifast).
   *  Lo setea el worker al fallar el login y lo limpia al reconectar o al guardar una
   *  clave nueva. El POS lo lee para avisarle al local. */
  authErrorAt?: string | null;
}

/** Credenciales de la API oficial de WhatsApp (Cloud API de Meta) del local, para
 *  la bandeja CRM donde los cajeros atienden pedidos entrantes. El webhook global
 *  (/api/whatsapp/webhook) rutea por `phoneNumberId`. `accessToken` se cifra en
 *  reposo. Ver WHATSAPP_CRM_PLAN.md. */
export interface WhatsAppCreds {
  enabled?: boolean;
  phoneNumberId?: string; // id del número en la API (metadata.phone_number_id del webhook)
  wabaId?: string;        // WhatsApp Business Account id
  accessToken?: string;   // token del system user / permanente (CIFRADO en reposo)
  displayPhone?: string;  // número legible, informativo (ej. +56 9 1234 5678)
}

/** Meta (Facebook) Conversions API: token server-side para mandar eventos (Purchase)
 *  al Pixel. El Pixel ID (público) vive en ecommerceStoreConfig.metaPixelId; el token
 *  (secreto) vive aquí, CIFRADO, y NUNCA se envía al cliente. Se genera en Events
 *  Manager → Pixel → Configuración → API de conversiones → Generar token de acceso. */
export interface MetaCreds {
  capiToken?: string;
  // Sync de Custom Audiences (ads_management). adsToken opcional por-local (cifrado);
  // si falta, se usa el env global META_ADS_TOKEN. adAccountId = cuenta publicitaria
  // (solo dígitos). audiences = IDs de las audiencias ya creadas (los rellena el sync).
  adsToken?: string;
  adAccountId?: string;
  audiencesEnabled?: boolean;
  audiences?: { buyers?: string; lapsed?: string; top?: string };
}

/** Administración de los widgets nativos (Home Screen) de la app del local.
 *  Vive en Restaurant.ecommerceConfig.widget. Lo lee GET /api/widget/offers para
 *  armar los mensajes dinámicos y elegir qué ofertas mostrar. Lo edita el dueño en
 *  el panel → Mi app → Widget. Todos los textos son opcionales: si faltan, se usan
 *  los defaults de abajo (los mismos que estaban hardcodeados). */
export interface WidgetMessages {
  antesAbrir: string;  // antes de abrir — admite {hora} = hora de apertura
  almuerzo: string;    // franja de almuerzo (abierto, temprano)
  mediaTarde: string;  // media tarde (abierto)
  cena: string;        // hora de cenar (abierto, tarde)
  cerrado: string;     // local cerrado — admite {hora} = apertura del próximo día
  reorder: string;     // botón "volver a pedir" del cliente frecuente (lo usa /mine)
}

export interface WidgetConfig {
  messages?: Partial<WidgetMessages>;
  /** Franja de almuerzo: hora de Chile < X → mensaje de almuerzo (default 15). */
  almuerzoHasta?: number;
  /** Media tarde: hora < X → media tarde; a partir de X → cena (default 19). */
  mediaTardeHasta?: number;
  /** Qué productos salen en oferta en el widget: "auto" (ofertas del día → carta)
   *  o "manual" (solo los platos elegidos en manualDishIds). */
  offerMode?: "auto" | "manual";
  /** Ids de los platos elegidos cuando offerMode = "manual" (en orden de preferencia). */
  manualDishIds?: string[];
}

export const DEFAULT_WIDGET_MESSAGES: WidgetMessages = {
  antesAbrir: "Hoy abrimos a las {hora}",
  almuerzo: "Promoción de almuerzo",
  mediaTarde: "¿Antojo de sushi?",
  cena: "Promoción destacada del día",
  cerrado: "Descubre las promos de mañana",
  reorder: "Vuelve a pedir tu favorito",
};

export interface ResolvedWidgetConfig {
  messages: WidgetMessages;
  almuerzoHasta: number;
  mediaTardeHasta: number;
  offerMode: "auto" | "manual";
  manualDishIds: string[];
}

export const DEFAULT_WIDGET_CONFIG: ResolvedWidgetConfig = {
  messages: DEFAULT_WIDGET_MESSAGES,
  almuerzoHasta: 15,
  mediaTardeHasta: 19,
  offerMode: "auto",
  manualDishIds: [],
};

/** Normaliza y satura la config del widget desde el JSON crudo, aplicando defaults.
 *  Siempre devuelve un objeto completo y seguro (sin huecos). */
export function parseWidgetConfig(raw: unknown): ResolvedWidgetConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as WidgetConfig;
  const msgRaw = (o.messages && typeof o.messages === "object" ? o.messages : {}) as Partial<WidgetMessages>;
  const txt = (v: unknown, def: string) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : def;
  const hora = (v: unknown, def: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(24, Math.max(0, Math.round(v))) : def;
  return {
    messages: {
      antesAbrir: txt(msgRaw.antesAbrir, DEFAULT_WIDGET_MESSAGES.antesAbrir),
      almuerzo: txt(msgRaw.almuerzo, DEFAULT_WIDGET_MESSAGES.almuerzo),
      mediaTarde: txt(msgRaw.mediaTarde, DEFAULT_WIDGET_MESSAGES.mediaTarde),
      cena: txt(msgRaw.cena, DEFAULT_WIDGET_MESSAGES.cena),
      cerrado: txt(msgRaw.cerrado, DEFAULT_WIDGET_MESSAGES.cerrado),
      reorder: txt(msgRaw.reorder, DEFAULT_WIDGET_MESSAGES.reorder),
    },
    almuerzoHasta: hora(o.almuerzoHasta, DEFAULT_WIDGET_CONFIG.almuerzoHasta),
    mediaTardeHasta: hora(o.mediaTardeHasta, DEFAULT_WIDGET_CONFIG.mediaTardeHasta),
    offerMode: o.offerMode === "manual" ? "manual" : "auto",
    manualDishIds: Array.isArray(o.manualDishIds)
      ? o.manualDishIds.filter((x): x is string => typeof x === "string" && !!x).slice(0, 12)
      : [],
  };
}

export interface EcommerceConfig {
  widget?: WidgetConfig;
  meta?: MetaCreds;
  webpay?: WebpayCreds;
  flow?: FlowCreds;
  tuu?: TuuCreds;
  mercadopago?: MercadoPagoCreds;
  uberDirect?: UberDirectCreds;
  pedidosya?: PedidosYaCreds;
  googleMaps?: GoogleMapsCreds;
  twilio?: TwilioCreds;
  pos?: PosConfig;
  deliveryHandroll?: DeliveryHandrollCreds;
  delifast?: DelifastCreds;
  whatsapp?: WhatsAppCreds;
  ubereats?: UberEatsCreds;
  showWebpayToken?: boolean; // mostrar el token de la transacción en Pedidos → Historial (para certificación Transbank)
  deliveryWalletExempt?: boolean; // "No requiere saldo": el local paga los couriers directo; no se le exige ni cobra el saldo prepago.
}

/** Ajustes del pilar Centro de pedidos (Restaurant.centroPedidosConfig, JSON). */
export interface CentroPedidosConfig {
  /** Pedidos de retiro: pasarlos automáticamente a "Entregado" al marcarlos "Listo". */
  autoDeliverPickup?: boolean;
  /** Venta rápida del POS: mostrar un campo (opcional) para el nombre del cliente.
   *  Si queda vacío, el pedido se nombra "Venta rápida #N" como hasta ahora. Default: off. */
  quickSaleAskName?: boolean;
  /** Diccionario de mesas de Toteat: ID de mesa (string numérico) → nombre visible
   *  en el POS (ej. {"10":"S-1","20":"S-2"}). Autoadministrable en Config → Integración Toteat. */
  toteatTableMap?: Record<string, string>;
  /** Este local TAMBIÉN vende la carta de otro local del mismo dueño: id de ese local.
   *  En "Nuevo pedido"/Mesa aparece un selector de carta (este local / el compartido). */
  sellsMenuFromRestaurantId?: string | null;
  /** Atribución de las ventas de productos de la carta compartida: true = cuentan en el
   *  reporte del local DUEÑO de la carta; false (default) = cuentan en ESTE local. */
  crossMenuAttributeToOwner?: boolean;
  /** Gestionar todos los pedidos del POS (Toteat). Si está activo, el board se
   *  alimenta SOLO de los pedidos que envía el POS y NO se espejan los de
   *  ecommerce/tomar-pedidos (evita duplicados). Si está inactivo, los pedidos de
   *  ecommerce y manuales sí aparecen en el Centro de pedidos.
   *  Si no está definido, el valor efectivo es: ¿tiene POS Toteat configurado? */
  posMode?: boolean;
  /** Mostrar el botón para solicitar Uber Direct en las tarjetas (default: sí). */
  uberEnabled?: boolean;
  /** Mostrar el botón para solicitar PedidosYa en las tarjetas (default: sí). */
  pedidosyaEnabled?: boolean;
  /** En delivery, el cargo de servicio de la plataforma lo paga el CLIENTE (se suma
   *  a su despacho) en vez de descontarse del saldo del restaurante (default: no). */
  customerAbsorbsSurcharge?: boolean;
  /** Minutos que un pedido de RETIRO puede estar "En preparación" antes de que el
   *  POS avise con un modal. 0 = desactivado. Sin definir = 60. */
  prepAlertMinutes?: number;
  /** Minutos que un pedido de RETIRO puede estar "Listo" sin ser retirado antes de
   *  que el POS avise (sugiere llamar al cliente). 0 = desactivado. Sin definir = 30. */
  readyAlertMinutes?: number;
  /** Si está activo, al CERRAR LA CAJA el POS avisa si hay pedidos abiertos (no
   *  entregados) y deja entregarlos ahí mismo antes de cerrar. Default: off. */
  alertOpenOrdersOnClose?: boolean;
  /** Mostrar el botón "Listo" en las tarjetas de MESA del board (señal a cocina;
   *  NO cambia el estado de la mesa, que se cierra al cobrar). Default: off —
   *  las mesas no muestran el botón salvo que se active aquí. */
  mesaReadyButton?: boolean;
  /** Auto-aceptar los pedidos de Uber Eats al recibirlos (default: true). Si se
   *  apaga, los pedidos de Uber llegan "por aceptar" y el POS muestra Aceptar/Rechazar. */
  uberEatsAutoAccept?: boolean;
  /** Vista del tablero del POS: 'list' = todos los pedidos corridos en una sola
   *  lista (default); 'grouped' = agrupados por estado (aceptado / preparación /
   *  listo / reparto) con las mesas activas arriba. */
  boardView?: 'list' | 'grouped';
  /** El TOMADOR del POS ("Nuevo pedido") puede PROGRAMAR pedidos de delivery/retiro
   *  para más tarde (independiente de la programación del ecommerce para clientes).
   *  Default: true (se puede programar). */
  scheduledOrdersEnabled?: boolean;
  /** Hasta cuántos días hacia adelante puede programar el tomador del POS: 0 = solo
   *  hoy, 1 = hasta mañana, N = N días. Sin definir = hereda el del ecommerce
   *  (ecommerceStoreConfig.scheduleMaxDaysAhead). */
  scheduleMaxDaysAhead?: number;
  /** Métodos de pago de la caja. Si no está definido, se usan los 5 por defecto.
   *  `emitsFiscal` = al cobrar con este método se emite boleta (requiere además que
   *  el local tenga SharkPOS habilitado). */
  paymentMethods?: PaymentMethodConfig[];
  /** Datos del emisor para la boleta impresa (el RUT sale del timbre, no de aquí). */
  sharkposEmisor?: SharkposEmisor;
  /** Flag UNIFICADO del "POS operativo completo" (mesas + arqueo de caja + cobros).
   *  Reemplaza a los tres flags individuales de abajo:
   *   - true / sin definir → POS completo (mesas, caja y cobros activos).
   *   - false → "solo tablero": SIN mesas, SIN arqueo y SIN cobros. Es el modo de
   *     Hand Roll, que delega caja/cobro/fiscal a su POS externo (Toteat).
   *  Si está definido, manda sobre los tres flags legacy. Ver posFeatures(). */
  posRegisterEnabled?: boolean;
  /** @deprecated Flags individuales previos al unificado posRegisterEnabled. Se leen
   *  solo como compatibilidad cuando posRegisterEnabled no está definido. */
  posTablesEnabled?: boolean;    // Mesas (tablero de mesas / dine-in)
  posCashEnabled?: boolean;      // Arqueo de caja (apertura/cierre de turno y caja)
  posChargesEnabled?: boolean;   // Cobros de pedidos (cobrar/pagar en el POS)
  /** Modo híbrido Toteat: los pedidos creados en el POS nativo (tomador) TAMBIÉN se
   *  envían a Toteat (además de aparecer en el board). Requiere pos.provider="toteat"
   *  y que los productos tengan su toteat_code. Default false. */
  posSendToToteat?: boolean;
  /** Cuentas por cliente en mesas: permite comandar cada producto a un cliente
   *  (nº o nombre) dentro de la mesa y, al imprimir precuenta de garzón, separar las
   *  cuentas por cliente o por productos. Default false (apagado para todos los
   *  locales); se activa manualmente por local en Config → POS. */
  posPerClientEnabled?: boolean;
}

/** Features del POS por local (default TODAS activas). El superadmin puede apagar
 *  Mesas, Arqueo de caja y/o Cobros aunque el local tenga el pilar POS encendido. */
export interface PosFeatures { tables: boolean; cash: boolean; charges: boolean }
export function posFeatures(centro: CentroPedidosConfig | null | undefined): PosFeatures {
  const c = centro || {};
  // Flag unificado: si está definido, gobierna mesas+caja+cobros en bloque.
  if (typeof c.posRegisterEnabled === "boolean") {
    const full = c.posRegisterEnabled;
    return { tables: full, cash: full, charges: full };
  }
  // Compat (data previa al flag unificado): flags individuales, default activado.
  return {
    tables: c.posTablesEnabled !== false,
    cash: c.posCashEnabled !== false,
    charges: c.posChargesEnabled !== false,
  };
}

/** ¿El local tiene el "POS operativo completo" (mesas+caja+cobros)? Equivale a que
 *  los tres features estén activos. false = modo "solo tablero" (como Hand Roll). */
export function posRegisterOn(centro: CentroPedidosConfig | null | undefined): boolean {
  const f = posFeatures(centro);
  return f.tables && f.cash && f.charges;
}

export interface SharkposEmisor {
  /** Razón social (encabezado de la boleta). */
  razonSocial?: string;
  /** Giro comercial. */
  giro?: string;
  /** Dirección de la casa matriz. */
  direccion?: string;
  /** Unidad del SII (ej: "S.I.I. - Santiago Oriente"). */
  siiOffice?: string;
  /** Resolución de boleta electrónica (ej: "Res. 80 de 2014"). */
  resolucion?: string;
}

export interface PaymentMethodConfig {
  /** Identificador estable (ej: "efectivo", "mercadopago"). No cambia aunque cambie el label. */
  key: string;
  /** Texto que ve la caja. */
  label: string;
  /** Si al cobrar con este método se emite documento fiscal (boleta). */
  emitsFiscal: boolean;
}

/** Métodos por defecto (los que existían antes de poder configurarlos). Todos emiten. */
export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  { key: "efectivo", label: "Efectivo", emitsFiscal: true },
  { key: "debito", label: "Débito", emitsFiscal: true },
  { key: "credito", label: "Crédito", emitsFiscal: true },
  { key: "transferencia", label: "Transferencia", emitsFiscal: true },
  { key: "webpay", label: "Webpay", emitsFiscal: true },
];

/** Normaliza una key de método (minúsculas, sin acentos/espacios → guion bajo). */
export function normalizePaymentKey(s: string): string {
  return (s || "")
    .trim().toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** Lista efectiva de métodos de pago de un local (configurados, o los 5 por defecto). */
export function effectivePaymentMethods(cfg: CentroPedidosConfig): PaymentMethodConfig[] {
  const raw = Array.isArray(cfg.paymentMethods) ? cfg.paymentMethods : [];
  const seen = new Set<string>();
  const clean: PaymentMethodConfig[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const key = normalizePaymentKey(String((m as PaymentMethodConfig).key || ""));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push({
      key,
      label: String((m as PaymentMethodConfig).label || key).trim().slice(0, 40) || key,
      emitsFiscal: (m as PaymentMethodConfig).emitsFiscal !== false,
    });
  }
  return clean.length ? clean : DEFAULT_PAYMENT_METHODS;
}

/** Etiqueta legible para una key de método de pago (web o caja). */
export function paymentMethodLabel(key: string): string {
  const k = normalizePaymentKey(key);
  const map: Record<string, string> = {
    efectivo: "Efectivo", debito: "Débito", credito: "Crédito",
    transferencia: "Transferencia", webpay: "Webpay", flow: "Flow",
    mercadopago: "MercadoPago", mercado_pago: "MercadoPago", tuu: "TUU",
    tarjeta: "Tarjeta", getnet: "Getnet", khipu: "Khipu", transbank: "Webpay",
  };
  if (map[k]) return map[k];
  return k ? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " ") : key;
}

/** Lista de métodos de pago para la config del POS: los efectivos (caja) MÁS los
 *  medios que el local ofrece en la web (orderingPaymentMethods: webpay/flow/
 *  mercadopago/efectivo/…), cada uno como fila propia identificada por su key.
 *  Preserva el toggle emitsFiscal ya guardado; los medios nuevos entran con emite=true. */
export function mergeConfiguredPaymentMethods(cfg: CentroPedidosConfig, orderingPaymentMethods?: string | null): PaymentMethodConfig[] {
  const list = [...effectivePaymentMethods(cfg)];
  const seen = new Set(list.map((m) => m.key));
  for (const tok of String(orderingPaymentMethods || "").split(",")) {
    const key = normalizePaymentKey(tok);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({ key, label: paymentMethodLabel(key), emitsFiscal: true });
  }
  return list;
}

/** Resumen legible del/los medio(s) de pago usados en un PosOrder, leído de
 *  rawPayload: `posPayment` (cobro en caja, puede traer varias partes) o
 *  `webPayment` (pago online). Devuelve null si no hay info de pago. */
export function paymentSummaryFromRaw(rawPayload: unknown): string | null {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) return null;
  const r = rawPayload as Record<string, unknown>;
  const pp = r.posPayment as { method?: string; parts?: { method?: string }[] } | undefined;
  const wp = r.webPayment as { method?: string } | undefined;
  if (pp) {
    const parts = Array.isArray(pp.parts) ? (pp.parts.map((p) => p?.method).filter(Boolean) as string[]) : [];
    const uniq = [...new Set(parts)];
    if (uniq.length > 1) return uniq.map((m) => paymentMethodLabel(m)).join(" + ");
    if (uniq.length === 1) return paymentMethodLabel(uniq[0]);
    if (pp.method && pp.method !== "mixto") return paymentMethodLabel(pp.method);
    return null;
  }
  if (wp?.method) return paymentMethodLabel(wp.method);
  return null;
}

export function parseCentroPedidosConfig(raw: unknown): CentroPedidosConfig {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as CentroPedidosConfig;
  return {};
}

/** Días de anticipación por defecto para programar en el POS cuando el local no
 *  definió uno propio (conserva el comportamiento previo del tomador: ~1 semana). */
export const POS_SCHEDULE_DEFAULT_DAYS = 7;

/** Config efectiva de programación del TOMADOR del POS. `enabled` default true;
 *  `maxDaysAhead` usa el valor propio del POS, o POS_SCHEDULE_DEFAULT_DAYS si no hay. */
export function posScheduleSettings(centro: CentroPedidosConfig): { enabled: boolean; maxDaysAhead: number } {
  const enabled = centro.scheduledOrdersEnabled !== false;
  const raw = typeof centro.scheduleMaxDaysAhead === "number" && Number.isFinite(centro.scheduleMaxDaysAhead)
    ? centro.scheduleMaxDaysAhead
    : POS_SCHEDULE_DEFAULT_DAYS;
  const maxDaysAhead = Math.min(60, Math.max(0, Math.round(raw)));
  return { enabled, maxDaysAhead };
}

/** Modo POS efectivo: explícito si está definido; si no, depende de si hay POS
 *  externo configurado (Toteat o Fudo). */
export function effectivePosMode(centro: CentroPedidosConfig, ecommerce: EcommerceConfig): boolean {
  if (typeof centro.posMode === "boolean") return centro.posMode;
  return ecommerce.pos?.provider === "toteat" || ecommerce.pos?.provider === "fudo";
}

export const TOTEAT_DEFAULT_API_URL = "https://api.toteat.com/mw/or/1.0";
export const FUDO_DEFAULT_API_URL = "https://integrations.fu.do/fudo";

/** Normaliza el JSON crudo de la DB a un EcommerceConfig seguro. */
export function parseEcommerceConfig(raw: unknown): EcommerceConfig {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as EcommerceConfig;
  return {};
}

/** Booleans de "está configurada" por integración (sin exponer secretos). */
export function integrationStatus(cfg: EcommerceConfig) {
  const w = cfg.webpay;
  return {
    // Webpay se considera CONFIGURADO solo en producción con credenciales reales.
    // El modo integración/prueba funciona con las creds del SDK, pero no cuenta como configurado.
    webpay: !!(w?.env === "production" && w.commerceCode && w.apiKey),
    // Flow: igual que Webpay, solo cuenta como configurado en producción. En
    // sandbox (pruebas) NO se muestra como "Configurada".
    flow: !!(cfg.flow?.env === "production" && cfg.flow?.apiKey && cfg.flow?.secretKey),
    // TUU: solo cuenta como configurado en producción con cuenta + llave secreta.
    tuu: !!(cfg.tuu?.env === "production" && cfg.tuu?.accountId && cfg.tuu?.secretKey),
    mercadopago: !!cfg.mercadopago?.accessToken,
    uberDirect: !!(cfg.uberDirect?.customerId && cfg.uberDirect?.clientId && cfg.uberDirect?.clientSecret),
    pedidosya: !!(cfg.pedidosya?.clientId && cfg.pedidosya?.clientSecret),
    googleMaps: !!cfg.googleMaps?.apiKey,
    // Twilio WhatsApp: activo con creds + remitente + plantilla.
    twilio: !!(cfg.twilio?.enabled && cfg.twilio?.accountSid && cfg.twilio?.authToken && (cfg.twilio?.from || cfg.twilio?.messagingServiceSid) && cfg.twilio?.contentSid),
    // POS: configurado si hay un proveedor seleccionado con sus credenciales mínimas.
    pos:
      cfg.pos?.provider === "toteat"
        ? !!(cfg.pos.toteat?.xir && cfg.pos.toteat?.xil && cfg.pos.toteat?.token)
        : cfg.pos?.provider === "fudo"
          ? !!(cfg.pos.fudo?.clientId && cfg.pos.fudo?.clientSecret)
          : false,
    // Delifast: seguimiento enriquecido del reparto (requiere login del panel).
    delifast: !!(cfg.delifast?.enabled && cfg.delifast?.email && cfg.delifast?.password && cfg.delifast?.plataforma),
    // WhatsApp CRM: API oficial activa con número + token.
    whatsapp: !!(cfg.whatsapp?.enabled && cfg.whatsapp?.phoneNumberId && cfg.whatsapp?.accessToken),
    // Uber Eats: integración directa de pedidos (el local activa + su storeId;
    // las credenciales de la app son globales por env).
    ubereats: !!(cfg.ubereats?.enabled && cfg.ubereats?.storeId),
  };
}

export type IntegrationKey = keyof ReturnType<typeof integrationStatus>;
