// Seguridad (dic 2026): la carta QR le pasa el local completo a componentes del navegador, así que todo lo que venga
// en ese objeto queda visible en el HTML público. Antes viajaban tokens de Toteat/SharkPOS, llaves de Flow, el token de
// Meta Ads, datos de facturación y miles de correos de clientes importados. Aquí se quitan antes de guardar en caché.
// Solo se borran datos privados: nada de esto lo usa la carta (el pago, Toteat y Flow corren en el servidor con su
// propia consulta a la base).

/** Columnas del local que nunca deben llegar al navegador. */
const PRIVADOS = new Set([
  "ownerId", "qrToken", "ownerViewToken",
  "toteatApiToken", "toteatWebhookSecret", "toteatRestaurantId",
  "sharkposTenantId", "sharkposApiKey", "sharkposTenantEnv", "sharkposTenantRut", "sharkposTenantName",
  "flowCustomerId", "flowPlanId", "flowSubscriptionId", "flowRegisterToken", "pendingFlowPlanId", "loyaltyFlowRegisterToken",
  "mpCustomerId", "mpPlanId", "mpSubscriptionId", "pendingMpPlanId", "mpPayerEmail",
  "fintocAccountId", "fintocLinkToken",
  "billingAddress", "billingCity", "billingCompanyName", "billingContactName", "billingEmail", "billingGiro", "billingPhone", "billingRut", "billingDiscountType",
  "ecommerceCoupons", "centroPedidosConfig", "posFloorConfig",
]);

/** Dentro de las configuraciones JSON: llaves secretas y listas de clientes. */
const LLAVE_SECRETA = /token|secret|apikey|api_key|password|passwd|privatekey|accesskey|webhook|credential/i;
const LLAVE_CLIENTES = /^(recoveryImportedClients|importedClients|clients|clientes|emails|correos)$/i;

function limpiar(v: unknown, prof = 0): unknown {
  if (prof > 12 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => limpiar(x, prof + 1));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (LLAVE_SECRETA.test(k) || LLAVE_CLIENTES.test(k)) continue;
    out[k] = limpiar(x, prof + 1);
  }
  return out;
}

/** Copia del local sin datos privados (no modifica el original). */
export function restaurantePublico<T extends Record<string, unknown>>(r: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (PRIVADOS.has(k)) continue;
    // Solo las columnas JSON del local (configuraciones); las relaciones (platos, categorías…) quedan tal cual.
    out[k] = v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? limpiar(v) : v;
  }
  return out as T;
}
