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
  if (out?.pos?.fudo?.clientSecret) {
    out = { ...out, pos: { ...out.pos, fudo: { ...out.pos.fudo, clientSecret: encryptSecret(out.pos.fudo.clientSecret) } } };
  }
  if (out?.pos?.fudo?.integratorToken) {
    out = { ...out, pos: { ...out.pos, fudo: { ...out.pos.fudo, integratorToken: encryptSecret(out.pos.fudo.integratorToken) } } };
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
  if (out.pos?.fudo?.clientSecret) {
    out = { ...out, pos: { ...out.pos, fudo: { ...out.pos.fudo, clientSecret: decryptSecret(out.pos.fudo.clientSecret) } } };
  }
  if (out.pos?.fudo?.integratorToken) {
    out = { ...out, pos: { ...out.pos, fudo: { ...out.pos.fudo, integratorToken: decryptSecret(out.pos.fudo.integratorToken) } } };
  }
  return out as T;
}
