// Cifrado/descifrado de los secretos sensibles dentro de EcommerceConfig.
// SERVER-ONLY (usa node:crypto): no importar desde componentes de cliente.
import type { EcommerceConfig } from "./config";
import { encryptSecret, decryptSecret } from "@/lib/crypto/secret";

/** Devuelve una copia del config con los secretos cifrados (para guardar en BD). */
export function encryptEcommerceSecrets(cfg: EcommerceConfig): EcommerceConfig {
  let out = cfg;
  if (out?.delifast?.password) {
    out = { ...out, delifast: { ...out.delifast, password: encryptSecret(out.delifast.password) } };
  }
  if (out?.whatsapp?.accessToken) {
    out = { ...out, whatsapp: { ...out.whatsapp, accessToken: encryptSecret(out.whatsapp.accessToken) } };
  }
  if (out?.meta?.capiToken) {
    out = { ...out, meta: { ...out.meta, capiToken: encryptSecret(out.meta.capiToken) } };
  }
  if (out?.meta?.adsToken) {
    out = { ...out, meta: { ...out.meta, adsToken: encryptSecret(out.meta.adsToken) } };
  }
  if (out?.tuu?.secretKey) {
    out = { ...out, tuu: { ...out.tuu, secretKey: encryptSecret(out.tuu.secretKey) } };
  }
  return out;
}

/** Devuelve una copia del config con los secretos en claro (para usar/mostrar). */
export function decryptEcommerceSecrets<T extends EcommerceConfig | null | undefined>(cfg: T): T {
  if (!cfg || typeof cfg !== "object") return cfg;
  let out = cfg as EcommerceConfig;
  if (out.delifast?.password) {
    out = { ...out, delifast: { ...out.delifast, password: decryptSecret(out.delifast.password) } };
  }
  if (out.whatsapp?.accessToken) {
    out = { ...out, whatsapp: { ...out.whatsapp, accessToken: decryptSecret(out.whatsapp.accessToken) } };
  }
  if (out.meta?.capiToken) {
    out = { ...out, meta: { ...out.meta, capiToken: decryptSecret(out.meta.capiToken) } };
  }
  if (out.meta?.adsToken) {
    out = { ...out, meta: { ...out.meta, adsToken: decryptSecret(out.meta.adsToken) } };
  }
  if (out.tuu?.secretKey) {
    out = { ...out, tuu: { ...out.tuu, secretKey: decryptSecret(out.tuu.secretKey) } };
  }
  return out as T;
}

// ── Enmascarado para quien no es superadmin ─────────────────────────────────
// El dueño/equipo no necesita ver credenciales: solo saber si están cargadas.
// El valor enmascarado sigue siendo un string no vacío (las pantallas usan
// `!!x.password` / `!!out.toteatApiToken` para saber si hay credencial).

const MASK_PREFIX = "••••";

/** Enmascara un secreto: "••••••••" + últimos 4 si es largo (≥16), si no, todo oculto. */
export function maskSecret<T extends string | null | undefined>(v: T): T {
  if (typeof v !== "string" || !v) return v;
  return (MASK_PREFIX + MASK_PREFIX + (v.length >= 16 ? v.slice(-4) : "")) as T;
}

/** true si el valor es un secreto enmascarado (no se debe guardar tal cual). */
export function isMaskedSecret(v: unknown): boolean {
  return typeof v === "string" && v.startsWith(MASK_PREFIX);
}

/** Campos secretos de EcommerceConfig: [sección, campo]. `pos` se trata aparte (pos.toteat.token). */
const ECOMMERCE_SECRET_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ["webpay", "apiKey"],
  ["flow", "apiKey"], ["flow", "secretKey"],
  ["tuu", "secretKey"],
  ["mercadopago", "accessToken"],
  ["uberDirect", "clientSecret"], ["uberDirect", "signingKey"],
  ["pedidosya", "clientSecret"],
  ["googleMaps", "apiKey"],
  ["twilio", "authToken"],
  ["delifast", "password"],
  ["whatsapp", "accessToken"],
  ["meta", "capiToken"], ["meta", "adsToken"],
];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Aplica `fn` a cada secreto presente (string no vacío) y devuelve una copia. */
function mapEcommerceSecrets(cfg: Obj, fn: (val: string, section: string, field: string) => string | undefined): Obj {
  const out: Obj = { ...cfg };
  for (const [section, field] of ECOMMERCE_SECRET_FIELDS) {
    const sec = out[section];
    if (isObj(sec) && typeof sec[field] === "string" && sec[field]) {
      out[section] = { ...(out[section] as Obj), [field]: fn(sec[field] as string, section, field) };
    }
  }
  const pos = out.pos;
  if (isObj(pos) && isObj(pos.toteat) && typeof pos.toteat.token === "string" && pos.toteat.token) {
    out.pos = { ...pos, toteat: { ...pos.toteat, token: fn(pos.toteat.token, "pos.toteat", "token") } };
  }
  return out;
}

/** Copia del config (YA DESCIFRADO) con todos los secretos enmascarados. */
export function maskEcommerceSecrets<T extends EcommerceConfig | null | undefined>(cfg: T): T {
  if (!isObj(cfg)) return cfg;
  return mapEcommerceSecrets(cfg, (v) => maskSecret(v)) as T;
}

/**
 * Si el cliente reenvía un secreto enmascarado (lo recibió así del GET), se
 * reemplaza por el valor real actual para no pisarlo. `current` debe venir
 * descifrado. Si no hay valor actual, el enmascarado se descarta.
 */
export function restoreMaskedEcommerceSecrets(incoming: EcommerceConfig, current: EcommerceConfig | null | undefined): EcommerceConfig {
  if (!isObj(incoming)) return incoming;
  const cur: Obj = isObj(current) ? current : {};
  return mapEcommerceSecrets(incoming, (v, section, field) => {
    if (!isMaskedSecret(v)) return v;
    if (section === "pos.toteat") {
      const p = cur.pos;
      const real = isObj(p) && isObj(p.toteat) ? p.toteat.token : undefined;
      return typeof real === "string" && real ? real : undefined;
    }
    const s = cur[section];
    const real = isObj(s) ? s[field] : undefined;
    return typeof real === "string" && real ? real : undefined;
  }) as EcommerceConfig;
}
