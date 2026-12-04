import crypto from "crypto";

// Seguridad (dic 2026): sin AUTO_LOGIN_SECRET ya no se usa una clave escrita en el código (cualquiera podía
// fabricar links); se deriva de DATABASE_URL, que es secreta y solo vive en el servidor.
const SECRET = process.env.AUTO_LOGIN_SECRET || crypto.createHash("sha256").update(`qc-auto-login|${process.env.DATABASE_URL || crypto.randomUUID()}`).digest("hex");

/** Generate a signed auto-login URL for an owner */
export function buildAutoLoginUrl(baseUrl: string, ownerId: string): string {
  const t = Date.now().toString();
  const sig = crypto
    .createHmac("sha256", SECRET)
    .update(`${ownerId}:${t}`)
    .digest("hex")
    .slice(0, 16);
  return `${baseUrl}/api/panel/auto-login?oid=${ownerId}&sig=${sig}&t=${t}`;
}
