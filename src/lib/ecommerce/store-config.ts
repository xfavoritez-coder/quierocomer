// ═══════════════════════════════════════════════════════════
//  Configuración de la tienda del Ecommerce (owner-editable):
//  colores de marca, métodos de pago visibles y notas del cliente.
//  Vive en Restaurant.ecommerceStoreConfig (JSON).
// ═══════════════════════════════════════════════════════════

import { storeFontById, DEFAULT_BG_VEIL } from "./storeFonts";

export const ALL_PAYMENT_METHODS = ["webpay", "flow", "mercadopago", "tuu", "efectivo", "transferencia", "tarjeta"] as const;
export type PaymentMethod = (typeof ALL_PAYMENT_METHODS)[number];

export const DEFAULT_PRIMARY = "#e63946";
export const DEFAULT_HEADER_BG = "#ffffff";
// Fondo de la página de la tienda, por tema. El tema "modern" nació con el
// beige #f5f3ee; "base" usaba gris claro (gray-50) e "impact" es oscuro. El
// default depende del tema para no cambiar el aspecto de las tiendas actuales.
export const DEFAULT_PAGE_BG_MODERN = "#f5f3ee";
export const DEFAULT_PAGE_BG_BASE = "#f9fafb";
export const DEFAULT_PAGE_BG_IMPACT = "#0b0b0b";
export function defaultPageBg(theme: "base" | "impact" | "modern"): string {
  return theme === "modern" ? DEFAULT_PAGE_BG_MODERN : theme === "impact" ? DEFAULT_PAGE_BG_IMPACT : DEFAULT_PAGE_BG_BASE;
}

export interface EcommerceStoreConfig {
  primaryColor: string; // color principal (botones, precios, acentos)
  headerBgColor: string; // fondo del header (detrás del logo)
  pageBgColor: string; // fondo de la página de la tienda (área de productos). Default por tema (modern=beige #f5f3ee). Aplica a temas claros (base/modern); el tema impact es oscuro fijo.
  categoryColor: string; // color de los títulos de categoría (= principal si no se define)
  paymentMethods: string[]; // métodos de pago que se muestran al cliente
  notesEnabled: boolean; // mostrar el campo de notas (opcional) en el checkout
  itemNotesEnabled: boolean; // permitir una nota por producto (ej: «sin cebolla» en una hamburguesa). OFF por defecto
  posShowDescriptions: boolean; // mostrar la descripción de los productos en "Tomar pedidos"
  pickupEnabled: boolean; // aceptar pedidos para retiro en local
  deliveryEnabled: boolean; // aceptar pedidos con delivery
  minOrderPickup: number; // monto mínimo de compra para retiro (0 = sin mínimo)
  minOrderDelivery: number; // monto mínimo de compra para delivery (0 = sin mínimo)
  waitTimePickup: string; // tiempo estimado de retiro (ej: "20-30")
  waitTimeDelivery: string; // tiempo estimado de delivery (ej: "40-60")
  waitTimeDriver: string; // tiempo estimado para el repartidor (ej: "15-20"); se incluye en el JSON de pedidos
  scheduledOrdersEnabled: boolean; // permitir que el cliente programe pedidos para más tarde
  scheduleMaxDaysAhead: number; // hasta cuántos días hacia adelante se puede programar (0 = solo hoy, 1 = hasta mañana, N = N días)
  autoCancelAfterHours: boolean; // anular + reembolsar automáticamente (solo Webpay) un pedido cuyo pago se confirma con la tienda ya CERRADA (según el horario semanal). El cliente recibe un correo de anulación y reembolso; el pedido solo aparece en el historial del POS.
  showTableMenu: boolean; // mostrar "Carta mesa" en el menú del storefront (link a /qr/<slug>)
  posRetryEnabled: boolean; // reintentar automáticamente el envío al POS (Toteat) si falla (p. ej. caja cerrada)
  duplicateGuardMinutes: number; // candado anti-doble-pedido: bloquea un pedido idéntico del mismo cliente dentro de N min (0 = desactivado)
  favoritesEnabled: boolean; // permitir que el cliente marque favoritos
  theme: "base" | "impact" | "modern"; // tema visual del storefront ("base" claro | "impact" oscuro | "modern" moderno)
  bannerProductIds: string[]; // hasta 5 productos destacados en el banner del tema impact
  customDomain: string | null; // dominio propio (ej: "haruna.cl"); null = quierocomer.com/ecommerce/<slug>
  brandSlug: string | null; // marca multisucursal: varias tiendas con el mismo brandSlug son sucursales de una misma marca (entrada /ecommerce/marca/<brandSlug>)
  brandDomain: string | null; // dominio propio de la MARCA (ej: "kojo.cl"): sirve la página de marca (elige sucursal al pedir), no una sola tienda
  branchName: string | null; // nombre de esta sucursal dentro de la marca (ej: "Providencia")
  fulfillmentRestaurantId: string | null; // POS que PREPARA los pedidos ecommerce/online de esta marca: si apunta a OTRO local del mismo dueño, los PosOrder se crean en el board de ese local (con pill de marca de origen). null/este local = cada uno prepara lo suyo. No afecta mesas.
  storeLogoUrl: string | null; // logo propio de la tienda ecommerce (null = usa el logo del local en configuración)
  faviconUrl: string | null; // favicon de la tienda y de la web de seguimiento (null = usa el logo)
  bannerUrl: string | null; // imagen de banner/hero de la tienda (tema base); null = sin banner
  storeFont: string | null; // tipografía elegida (ver storeFonts.ts); null = la del tema
  pageBgImageUrl: string | null; // foto de fondo de la tienda (temas claros), con velo del color de fondo
  pageBgImageVeil: number; // cuánto cubre el velo la foto (0.4-0.97; 0.9 = suave)
  gtmId: string | null; // Google Tag Manager container id (ej: "GTM-XXXXXX"); null = sin GTM
  metaPixelId: string | null; // Meta (Facebook) Pixel ID (solo dígitos, 15-16 cifras); null = sin Pixel
  pageTitle: string | null; // <title> personalizado en Google (null = "{Nombre} · Pedir online")
  metaDescription: string | null; // meta description para Google (null = texto genérico)
  // Contacto que muestra la página de Política de Privacidad (/privacidad). null = usa el del local.
  privacyEmail: string | null;
  privacyPhone: string | null;
  privacyAddress: string | null;
  orderNotifyEmail: string | null; // correo del local que recibe aviso de cada pedido nuevo
  survey: SurveyConfig; // encuestas de satisfacción (envío automático tras la entrega)
  recovery: RecoveryConfig; // recuperación inteligente de clientes
  printTransport: "agent" | "imin"; // cómo imprime: agente Windows (ESC/POS) | impresora integrada iMin (SDK web Android)
  printMode: "off" | "manual" | "auto"; // impresión de comandas: off | botón manual | automática al llegar
  printPaperWidth: 58 | 80; // ancho del papel térmico en mm
  printCopies: 1 | 2; // cuántas copias de la comanda imprimir por pedido (1 o 2)
  kitchenComanda: boolean; // imprimir además una comanda de cocina (letra grande, sin precios) por pedido
  comprobanteAlCobrar: boolean; // POS: al cobrar en caja imprime un comprobante de pago (no válido como boleta) con descuento, propina y vuelto
  autoPreparingOnTrack: boolean; // al abrir el seguimiento, el pedido pasa solo de ACCEPTED a PREPARING
  trackingEmailEnabled: boolean; // enviar al cliente el correo de seguimiento del pedido (ON por defecto)
  printToken: string | null; // token del agente de impresión local (ESC/POS); null = sin agente
  printTokenAt: string | null; // ISO: cuándo se generó el token (el agente solo imprime pedidos posteriores)
  printTestAt: string | null; // ISO: solicitud de impresión de prueba pendiente (el agente la imprime en su próximo sondeo)
  printTestAckAt: string | null; // ISO: cuándo el agente confirmó la última prueba (para no repetirla)
  printTarget: "default" | "name" | "ip"; // a qué impresora imprime el agente: predeterminada de Windows | por nombre | por IP directa (:9100)
  printerName: string | null; // nombre exacto de la impresora de Windows (cuando printTarget = "name")
  printerIp: string | null; // IP (o IP:puerto) de la impresora de red para ESC/POS directo (cuando printTarget = "ip"); puerto por defecto 9100
  // Impresora de COCINA (opcional): si el local tiene 2 impresoras, la comanda de
  // cocina sale por esta y la comanda normal (caja) por la de arriba. "same" = usa
  // la misma de caja (una sola impresora).
  kitchenPrintTarget: "same" | "name" | "ip"; // a qué impresora va la comanda de cocina
  kitchenPrinterName: string | null; // nombre exacto de la impresora de cocina (cuando kitchenPrintTarget = "name")
  kitchenPrinterIp: string | null; // IP (o IP:puerto) de la impresora de cocina (cuando kitchenPrintTarget = "ip")
  showWhatsApp: boolean; // mostrar botón flotante de WhatsApp en la tienda
  showPhone: boolean; // mostrar teléfono de contacto en la tienda
  hiddenBranch: boolean; // sucursal oculta: no aparece en selector de sucursales, sitemap ni listados públicos, pero funciona normalmente por URL directa
  hideTrackingAddress: boolean; // ocultar la dirección del local en el link de seguimiento (/pedido)
}

/** Normaliza un email; null si no tiene forma válida. */
export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}

/** Normaliza un ID de Google Tag Manager ("GTM-XXXXXX"); null si no es válido. */
export function normalizeGtmId(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const id = v.trim().toUpperCase();
  return /^GTM-[A-Z0-9]{4,12}$/.test(id) ? id : null;
}

// ── Recuperación Inteligente ──
export interface RecoveryConfig {
  enabled: boolean;
  firstBuyer: { enabled: boolean; daysAfter: number };
  atRisk: { enabled: boolean };
  abandonmentSurvey: { enabled: boolean; daysInactive: number };
  recoveryIncentive: { enabled: boolean; daysInactive: number; couponPercent: number };
  maxEmailsPerMonth: number;
  cooldownDays: number; // días mínimos entre emails de recuperación al mismo cliente
}

const DEFAULT_RECOVERY: RecoveryConfig = {
  enabled: false,
  firstBuyer: { enabled: true, daysAfter: 7 },
  atRisk: { enabled: true },
  abandonmentSurvey: { enabled: true, daysInactive: 30 },
  recoveryIncentive: { enabled: true, daysInactive: 60, couponPercent: 15 },
  maxEmailsPerMonth: 2,
  cooldownDays: 3,
};

function parseRecovery(raw: unknown): RecoveryConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const fb = (key: string) => (o[key] && typeof o[key] === "object" ? o[key] as Record<string, unknown> : {});
  return {
    enabled: o.enabled === true,
    firstBuyer: { enabled: fb("firstBuyer").enabled !== false, daysAfter: nonNegInt(fb("firstBuyer").daysAfter, DEFAULT_RECOVERY.firstBuyer.daysAfter) || DEFAULT_RECOVERY.firstBuyer.daysAfter },
    atRisk: { enabled: fb("atRisk").enabled !== false },
    abandonmentSurvey: { enabled: fb("abandonmentSurvey").enabled !== false, daysInactive: nonNegInt(fb("abandonmentSurvey").daysInactive, DEFAULT_RECOVERY.abandonmentSurvey.daysInactive) || DEFAULT_RECOVERY.abandonmentSurvey.daysInactive },
    recoveryIncentive: { enabled: fb("recoveryIncentive").enabled !== false, daysInactive: nonNegInt(fb("recoveryIncentive").daysInactive, DEFAULT_RECOVERY.recoveryIncentive.daysInactive) || DEFAULT_RECOVERY.recoveryIncentive.daysInactive, couponPercent: Math.min(50, Math.max(5, nonNegInt(fb("recoveryIncentive").couponPercent, DEFAULT_RECOVERY.recoveryIncentive.couponPercent) || DEFAULT_RECOVERY.recoveryIncentive.couponPercent)) },
    maxEmailsPerMonth: Math.min(5, Math.max(1, nonNegInt(o.maxEmailsPerMonth, DEFAULT_RECOVERY.maxEmailsPerMonth) || DEFAULT_RECOVERY.maxEmailsPerMonth)),
    cooldownDays: Math.min(60, Math.max(7, nonNegInt(o.cooldownDays, DEFAULT_RECOVERY.cooldownDays) || DEFAULT_RECOVERY.cooldownDays)),
  };
}

// ── Encuestas de satisfacción ──
export interface SurveyQuestion {
  id: string;
  text: string;
  active: boolean;
}
export interface SurveyConfig {
  enabled: boolean; // enviar encuestas automáticamente
  hoursAfter: number; // horas después de que el pedido queda Entregado (DONE)
  subject: string; // asunto del correo (admite {nombre} y {local})
  intro: string; // texto de introducción (admite {nombre} y {local})
  thankYou: string; // mensaje tras responder
  questions: SurveyQuestion[]; // preguntas (orden = orden del array); escala 1-5
}

// Encuesta por defecto = la de Kojo Sushi (dueño, dic 2026): una sola pregunta, 3 h después de entregado.
export const DEFAULT_SURVEY_QUESTIONS: SurveyQuestion[] = [
  { id: "q_exp", text: "¿Cómo calificarías tu experiencia?", active: true },
];

// Toda tienda que nunca configuró la encuesta la tiene ACTIVADA (dueño, dic 2026). Si el local la apagó
// (survey.enabled = false guardado), se respeta.
const DEFAULT_SURVEY: SurveyConfig = {
  enabled: true,
  hoursAfter: 3,
  subject: "{nombre}, ¿cómo estuvo tu pedido?",
  intro: "Nos encantaría conocer tu opinión. Califica tu experiencia del 1 al 5.",
  thankYou: "¡Gracias por tu respuesta!",
  questions: DEFAULT_SURVEY_QUESTIONS,
};

function parseSurvey(raw: unknown): SurveyConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const hasSurvey = Object.keys(o).length > 0;
  const questions = Array.isArray(o.questions)
    ? (o.questions as unknown[])
        .map((q) => (q && typeof q === "object" ? (q as Record<string, unknown>) : {}))
        .map((q) => ({
          id: typeof q.id === "string" && q.id ? q.id : `s_${Math.random().toString(36).slice(2, 10)}`,
          text: typeof q.text === "string" ? q.text.trim().slice(0, 160) : "",
          active: q.active !== false,
        }))
        .filter((q) => q.text)
        .slice(0, 12)
    : DEFAULT_SURVEY_QUESTIONS;
  return {
    enabled: hasSurvey ? o.enabled === true : DEFAULT_SURVEY.enabled,
    hoursAfter: nonNegInt(o.hoursAfter, DEFAULT_SURVEY.hoursAfter) || DEFAULT_SURVEY.hoursAfter,
    subject: typeof o.subject === "string" && o.subject.trim() ? o.subject.trim().slice(0, 160) : DEFAULT_SURVEY.subject,
    intro: typeof o.intro === "string" && o.intro.trim() ? o.intro.trim().slice(0, 400) : DEFAULT_SURVEY.intro,
    thankYou: typeof o.thankYou === "string" && o.thankYou.trim() ? o.thankYou.trim().slice(0, 200) : DEFAULT_SURVEY.thankYou,
    // Si nunca se configuró, usa las preguntas por defecto; si ya hay config, respeta la lista guardada.
    questions: hasSurvey && Array.isArray(o.questions) ? questions : DEFAULT_SURVEY_QUESTIONS,
  };
}

export type StoreTheme = EcommerceStoreConfig["theme"];

interface Fallback {
  accent?: string | null;
  paymentMethods?: string[];
  minOrder?: number | null; // mínimo legacy (orderingMinAmount) para sembrar defaults
  waitTime?: string | null; // waitTime legacy (orderingWaitTime) para sembrar defaults
}

function isHex(v: unknown): v is string {
  return typeof v === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}

/** Normaliza el JSON crudo a una config concreta, resolviendo defaults/fallbacks. */
export function parseStoreConfig(raw: unknown, fb: Fallback = {}): EcommerceStoreConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const primary = isHex(o.primaryColor) ? o.primaryColor.trim() : isHex(fb.accent) ? (fb.accent as string) : DEFAULT_PRIMARY;
  const methods = Array.isArray(o.paymentMethods)
    ? (o.paymentMethods as unknown[]).map(String).filter((m) => (ALL_PAYMENT_METHODS as readonly string[]).includes(m))
    : fb.paymentMethods ?? [];
  const fbMin = Math.max(0, Math.round(Number(fb.minOrder) || 0));
  const theme = o.theme === "impact" ? "impact" : o.theme === "base" ? "base" : "modern";
  return {
    primaryColor: primary,
    headerBgColor: isHex(o.headerBgColor) ? o.headerBgColor.trim() : DEFAULT_HEADER_BG,
    pageBgColor: isHex(o.pageBgColor) ? o.pageBgColor.trim() : defaultPageBg(theme),
    categoryColor: isHex(o.categoryColor) ? o.categoryColor.trim() : primary,
    paymentMethods: methods,
    notesEnabled: o.notesEnabled !== false,
    itemNotesEnabled: o.itemNotesEnabled === true,
    posShowDescriptions: o.posShowDescriptions === true,
    pickupEnabled: o.pickupEnabled !== false,
    deliveryEnabled: o.deliveryEnabled !== false,
    minOrderPickup: nonNegInt(o.minOrderPickup, fbMin),
    minOrderDelivery: nonNegInt(o.minOrderDelivery, fbMin),
    waitTimePickup: typeof o.waitTimePickup === "string" ? o.waitTimePickup : (fb.waitTime ?? ""),
    waitTimeDelivery: typeof o.waitTimeDelivery === "string" ? o.waitTimeDelivery : (fb.waitTime ?? ""),
    waitTimeDriver: typeof o.waitTimeDriver === "string" ? o.waitTimeDriver : "",
    scheduledOrdersEnabled: o.scheduledOrdersEnabled === true,
    scheduleMaxDaysAhead: nonNegInt(o.scheduleMaxDaysAhead, 0),
    autoCancelAfterHours: o.autoCancelAfterHours === true, // OFF por defecto (mueve dinero real)
    showTableMenu: o.showTableMenu === true,
    posRetryEnabled: o.posRetryEnabled === true,
    duplicateGuardMinutes: nonNegInt(o.duplicateGuardMinutes, 0), // OFF por defecto (0); el local lo activa (ej. 10 min) desde Config → Pedidos
    favoritesEnabled: o.favoritesEnabled !== false, // ON por defecto en todos los locales (se apaga explícitamente)
    // Modern es el diseño por defecto; "base" (clásico) solo si el local lo eligió.
    theme,
    bannerProductIds: Array.isArray(o.bannerProductIds)
      ? (o.bannerProductIds as unknown[]).map(String).filter(Boolean).slice(0, 5)
      : [],
    customDomain: normalizeDomain(o.customDomain),
    brandSlug: typeof o.brandSlug === "string" && o.brandSlug.trim() ? o.brandSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || null : null,
    brandDomain: normalizeDomain(o.brandDomain),
    branchName: typeof o.branchName === "string" && o.branchName.trim() ? o.branchName.trim().slice(0, 60) : null,
    fulfillmentRestaurantId: typeof o.fulfillmentRestaurantId === "string" && o.fulfillmentRestaurantId.trim() ? o.fulfillmentRestaurantId.trim() : null,
    storeLogoUrl: typeof o.storeLogoUrl === "string" && o.storeLogoUrl.trim() ? o.storeLogoUrl.trim() : null,
    faviconUrl: typeof o.faviconUrl === "string" && o.faviconUrl.trim() ? o.faviconUrl.trim() : null,
    bannerUrl: typeof o.bannerUrl === "string" && o.bannerUrl.trim() ? o.bannerUrl.trim() : null,
    storeFont: storeFontById(typeof o.storeFont === "string" ? o.storeFont : null)?.id ?? null,
    pageBgImageUrl: typeof o.pageBgImageUrl === "string" && /^https?:\/\//.test(o.pageBgImageUrl.trim()) ? o.pageBgImageUrl.trim() : null,
    pageBgImageVeil: typeof o.pageBgImageVeil === "number" && o.pageBgImageVeil >= 0.4 && o.pageBgImageVeil <= 0.97 ? o.pageBgImageVeil : DEFAULT_BG_VEIL,
    gtmId: normalizeGtmId(o.gtmId),
    metaPixelId: typeof o.metaPixelId === "string" && o.metaPixelId.trim() ? o.metaPixelId.trim().replace(/\D/g, "").slice(0, 20) || null : null,
    pageTitle: typeof o.pageTitle === "string" && o.pageTitle.trim() ? o.pageTitle.trim().slice(0, 120) : null,
    metaDescription: typeof o.metaDescription === "string" && o.metaDescription.trim() ? o.metaDescription.trim().slice(0, 300) : null,
    privacyEmail: typeof o.privacyEmail === "string" && o.privacyEmail.trim() ? o.privacyEmail.trim() : null,
    privacyPhone: typeof o.privacyPhone === "string" && o.privacyPhone.trim() ? o.privacyPhone.trim() : null,
    privacyAddress: typeof o.privacyAddress === "string" && o.privacyAddress.trim() ? o.privacyAddress.trim() : null,
    orderNotifyEmail: normalizeEmail(o.orderNotifyEmail),
    survey: parseSurvey(o.survey),
    recovery: parseRecovery(o.recovery),
    printTransport: o.printTransport === "imin" ? "imin" : "agent",
    printMode: o.printMode === "auto" ? "auto" : o.printMode === "off" ? "off" : "manual",
    printPaperWidth: Number(o.printPaperWidth) === 58 ? 58 : 80,
    printCopies: Number(o.printCopies) === 2 ? 2 : 1,
    kitchenComanda: o.kitchenComanda === true,
    comprobanteAlCobrar: o.comprobanteAlCobrar === true,
    autoPreparingOnTrack: o.autoPreparingOnTrack === true,
    trackingEmailEnabled: o.trackingEmailEnabled !== false, // ON por defecto
    printToken: typeof o.printToken === "string" && o.printToken.trim() ? o.printToken.trim() : null,
    printTokenAt: typeof o.printTokenAt === "string" && o.printTokenAt.trim() ? o.printTokenAt.trim() : null,
    printTestAt: typeof o.printTestAt === "string" && o.printTestAt.trim() ? o.printTestAt.trim() : null,
    printTestAckAt: typeof o.printTestAckAt === "string" && o.printTestAckAt.trim() ? o.printTestAckAt.trim() : null,
    printTarget: o.printTarget === "name" ? "name" : o.printTarget === "ip" ? "ip" : "default",
    printerName: typeof o.printerName === "string" && o.printerName.trim() ? o.printerName.trim() : null,
    printerIp: typeof o.printerIp === "string" && o.printerIp.trim() ? o.printerIp.trim() : null,
    kitchenPrintTarget: o.kitchenPrintTarget === "name" ? "name" : o.kitchenPrintTarget === "ip" ? "ip" : "same",
    kitchenPrinterName: typeof o.kitchenPrinterName === "string" && o.kitchenPrinterName.trim() ? o.kitchenPrinterName.trim() : null,
    kitchenPrinterIp: typeof o.kitchenPrinterIp === "string" && o.kitchenPrinterIp.trim() ? o.kitchenPrinterIp.trim() : null,
    showWhatsApp: o.showWhatsApp !== false, // default true
    showPhone: o.showPhone !== false, // default true
    hiddenBranch: o.hiddenBranch === true,
    hideTrackingAddress: o.hideTrackingAddress === true,
  };
}

/** Nombre completo con sucursal para listados/reportes: "Marca · Sucursal" si hay
 *  branchName configurado (y distinto del nombre), si no solo el nombre del local.
 *  Sirve para distinguir sucursales de una misma marca (ej. "Kojo Sushi · Recoleta"). */
export function branchFullName(r: { name: string; ecommerceStoreConfig?: unknown }): string {
  const b = parseStoreConfig(r.ecommerceStoreConfig).branchName?.trim();
  return b && b !== r.name ? `${r.name} · ${b}` : r.name;
}

/** Normaliza un dominio: minúsculas, sin protocolo, sin "www.", sin ruta ni espacios.
 *  Devuelve null si no parece un dominio válido. */
export function normalizeDomain(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  return d && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

/** Ruta base de la tienda según el host de la request:
 *  - dominio propio (host === customDomain) → "" (URLs limpias: haruna.cl/checkout)
 *  - dominio de marca (host === brandDomain) → "" (kojo.cl/checkout)
 *  - dominio principal → "/ecommerce/<slug>" (quierocomer.com/ecommerce/haruna) */
export function storeBasePath(opts: { host?: string | null; slug: string; customDomain?: string | null; brandDomain?: string | null }): string {
  const host = (opts.host || "").split(":")[0].toLowerCase().replace(/^www\./, "");
  if (opts.customDomain && host === opts.customDomain) return "";
  if (opts.brandDomain && host === opts.brandDomain) return "";
  return `/ecommerce/${opts.slug}`;
}

// Entero ≥ 0 o el fallback si el valor no es válido.
function nonNegInt(v: unknown, fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
