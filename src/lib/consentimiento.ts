// Textos del consentimiento (004 «Cliente único» › Privacidad, Ley 21.719 — confirmar redacción con abogado).
// Se usan igual en la pantalla (lo que la persona lee) y en el servidor (lo que se guarda como «texto aceptado»).
// Si se cambia un texto, subir CONSENTIMIENTO_VERSION para saber qué versión aceptó cada persona.
// Archivo sin dependencias del servidor: se puede importar desde componentes de cliente.

export const CONSENTIMIENTO_VERSION = "2026-12-v1";

export type CanalConsentimiento = "menu" | "tienda" | "loyalty" | "whatsapp";
export type Idioma = "es" | "en" | "pt";

const PARA: Record<CanalConsentimiento, Record<Idioma, string>> = {
  menu: { es: "enviarte tu saludo y beneficio de cumpleaños", en: "send you your birthday greeting and perk", pt: "enviar sua mensagem e benefício de aniversário" },
  tienda: { es: "preparar y entregar tu pedido", en: "prepare and deliver your order", pt: "preparar e entregar seu pedido" },
  loyalty: { es: "llevar tu tarjeta de fidelidad", en: "manage your loyalty card", pt: "gerenciar seu cartão fidelidade" },
  whatsapp: { es: "preparar y entregar tu pedido", en: "prepare and deliver your order", pt: "preparar e entregar seu pedido" },
};

/** Aviso de privacidad: se acepta al enviar el formulario. */
export function textoPrivacidad(local: string | null | undefined, canal: CanalConsentimiento, lang: Idioma = "es"): string {
  const l = (local || "").trim() || (lang === "en" ? "the restaurant" : lang === "pt" ? "o restaurante" : "el local");
  const para = PARA[canal][lang];
  if (lang === "en") return `By continuing you agree that ${l} and QuieroComer use your details to ${para} and to recognize you on your next visits. You can ask us to delete them at any time.`;
  if (lang === "pt") return `Ao continuar, você aceita que ${l} e QuieroComer usem seus dados para ${para} e reconhecer você nas próximas visitas. Você pode pedir que os apaguemos quando quiser.`;
  return `Al continuar aceptas que ${l} y QuieroComer usen tus datos para ${para} y reconocerte en tus próximas visitas. Puedes pedir que los borremos cuando quieras.`;
}

/** Casilla de marketing (separada y opcional, parte desmarcada). */
export function textoMarketing(local: string | null | undefined, lang: Idioma = "es"): string {
  const l = (local || "").trim() || (lang === "en" ? "the restaurant" : lang === "pt" ? "o restaurante" : "el local");
  if (lang === "en") return `I want to receive promotions and news from ${l} by email or WhatsApp.`;
  if (lang === "pt") return `Quero receber promoções e novidades de ${l} por e-mail ou WhatsApp.`;
  return `Quiero recibir promociones y novedades de ${l} por correo o WhatsApp.`;
}

/** Lo que manda la pantalla a su API junto con los datos de la persona. */
export type ConsentimientoEnviado = { privacidad: true; marketing: boolean; version: string; lang?: Idioma };

export function consentimientoDe(marketing: boolean, lang: Idioma = "es"): ConsentimientoEnviado {
  return { privacidad: true, marketing, version: CONSENTIMIENTO_VERSION, lang };
}
