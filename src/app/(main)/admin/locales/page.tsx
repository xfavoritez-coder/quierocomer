"use client";
import { useState, useEffect, useMemo } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import QRGeneratorModal from "@/components/admin/QRGeneratorModal";
import { QRCodeCanvas } from "qrcode.react";
import { norm } from "@/lib/normalize";
import SubirFoto from "@/components/SubirFoto";
import { integrationStatus, TOTEAT_DEFAULT_API_URL, FUDO_DEFAULT_API_URL, type EcommerceConfig } from "@/lib/ecommerce/config";

interface Restaurant {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  instagram: string | null;
  website: string | null;
  dietType: string;
  enabledLangs: string[];
  cartaTheme: string;
  cartaColorMode: string;
  cartaAccentColor: string | null;
  defaultView: string | null;
  qrActivatedAt: string | null;
  qrToken: string | null;
  isActive: boolean;
  ownerId: string | null;
  createdAt: string;
  owner: { id: string; name: string; email: string } | null;
  waiterPanelActive: boolean;
  plan: string;
  subscriptionStatus?: string;
  trialEndsAt?: string | null;
  flowSubscriptionId?: string | null;
  billingExempt?: boolean;
  toteatRestaurantId: string | null;
  toteatLocalId: number | null;
  toteatUserId: number | null;
  toteatApiToken: string | null;
  toteatLastSyncAt: string | null;
  isDemo: boolean;
  isInternal?: boolean;
  ecommerceEnabled?: boolean;
  bodegaEnabled?: boolean;
  centroPedidosEnabled?: boolean;
  posEnabled?: boolean;
  appEnabled?: boolean;
  sharkposEnabled?: boolean;
  sharkposTenantId?: string | null;
  sharkposTenantRut?: string | null;
  sharkposTenantName?: string | null;
  sharkposTenantEnv?: string | null;
  facturaEnabled?: boolean;
  toteatWebhookSecret?: string | null;
  orderingNavHidden?: boolean;
  bodegaId?: string | null;
  ecommerceConfig?: EcommerceConfig | null;
  ecommerceStoreConfig?: { brandSlug?: string | null; branchName?: string | null } | null;
  ecommerceDeliveryZones?: unknown;
  ecommerceDeliveryConfig?: unknown;
  _count: { dishes: number; categories: number; statEvents: number; sessions: number };
}

const F = "var(--font-display)";

type DetailTab = "general" | "pilares" | "credenciales" | "marca" | "avanzado";

// ── Boletas SII (SharkPOS, modo plataforma) ───────────────────────────────
// Da de alta el RUT del local en SharkPOS (una llamada → su propia API key,
// guardada cifrada en el servidor) y habilita la emisión de boletas al cobrar.
const SK = "#a78bfa";
// Regiones de Chile con el nombre oficial (lo que espera SharkPOS en location_region;
// su ejemplo es "Región Metropolitana de Santiago").
const REGIONES_CHILE = [
  "Región de Arica y Parinacota",
  "Región de Tarapacá",
  "Región de Antofagasta",
  "Región de Atacama",
  "Región de Coquimbo",
  "Región de Valparaíso",
  "Región Metropolitana de Santiago",
  "Región del Libertador General Bernardo O'Higgins",
  "Región del Maule",
  "Región de Ñuble",
  "Región del Biobío",
  "Región de La Araucanía",
  "Región de Los Ríos",
  "Región de Los Lagos",
  "Región de Aysén del General Carlos Ibáñez del Campo",
  "Región de Magallanes y de la Antártica Chilena",
];
// ─── Lectura local de certificados SII (.pfx/.p12) con node-forge ───
// Un certificado SII es personal: trae nombre (CN) y RUT del firmante (en el
// serialNumber del subject o en el subjectAltName). Razón social/giro/dirección/
// resolución NO están en el certificado. Todo se lee en el navegador; el archivo
// y la clave no salen de aquí (igual que el alta, que los manda directo a SharkPOS).
function rutDv(num: string): string {
  let sum = 0, mul = 2;
  for (let i = num.length - 1; i >= 0; i--) { sum += parseInt(num[i], 10) * mul; mul = mul === 7 ? 2 : mul + 1; }
  const r = 11 - (sum % 11);
  return r === 11 ? "0" : r === 10 ? "K" : String(r);
}
function normalizeRut(raw: string): string | null {
  const t = raw.replace(/[.\s]/g, "").toUpperCase();
  const m = t.match(/^(\d{1,8})-?([0-9K])$/);
  return m ? `${m[1]}-${m[2]}` : null;
}
function rutValid(r: string): boolean {
  const [num, d] = r.split("-");
  return !!num && !!d && rutDv(num) === d;
}
function extractRutFromCert(cert: any, forge: any): string | null {
  const cands: string[] = [];
  try { const sn = cert.subject.getField({ name: "serialNumber" })?.value; if (sn) cands.push(String(sn)); } catch { /* noop */ }
  try {
    const der: string = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
    const rx = /[0-9][0-9.]{5,10}-[0-9kK]/g; let m: RegExpExecArray | null;
    while ((m = rx.exec(der))) cands.push(m[0]);
  } catch { /* noop */ }
  for (const c of cands) { const n = normalizeRut(c); if (n && rutValid(n)) return n; }
  return null;
}

function SharkposCard({ selected, onUpdate }: { selected: Restaurant; onUpdate: (patch: Partial<Restaurant>) => void }) {
  const [platformReady, setPlatformReady] = useState<boolean | null>(null);
  const [platformEnv, setPlatformEnv] = useState<string>("sandbox");
  const [encReady, setEncReady] = useState<boolean>(true);
  const [rut, setRut] = useState("");
  const [wantsFactura, setWantsFactura] = useState(false);
  const [pf, setPf] = useState<Record<string, string>>({});
  const [cert, setCert] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const setF = (k: string, v: string) => setPf(p => ({ ...p, [k]: v }));
  const [certInfo, setCertInfo] = useState<{ name: string; rut: string | null; issuer: string; validTo: string | null; expired: boolean } | null>(null);
  const [certReading, setCertReading] = useState(false);
  const [certMsg, setCertMsg] = useState<string | null>(null);

  async function leerCertificado() {
    if (!cert) { setCertMsg("Selecciona el archivo .pfx/.p12 primero."); return; }
    const pass = (pf.certificatePassword || "").trim();
    if (!pass) { setCertMsg("Escribe la clave del .pfx para poder abrirlo."); return; }
    setCertReading(true); setCertMsg(null); setCertInfo(null);
    try {
      const mod: any = await import("node-forge");
      const forge: any = mod.default ?? mod;
      const bytes = new Uint8Array(await cert.arrayBuffer());
      let bin = ""; const CH = 0x8000;
      for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH));
      let p12: any;
      try {
        const asn1 = forge.asn1.fromDer(forge.util.createBuffer(bin, "binary"));
        p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, pass);
      } catch {
        setCertMsg("No se pudo abrir: clave incorrecta o el archivo no es un .pfx/.p12 válido.");
        setCertReading(false); return;
      }
      const bags = p12.getBags({ bagType: forge.pki.oids.certBag });
      const certs: any[] = (bags[forge.pki.oids.certBag] || []).map((b: any) => b.cert).filter(Boolean);
      if (!certs.length) { setCertMsg("El archivo no contiene un certificado legible."); setCertReading(false); return; }
      let chosen = certs[0]; let rutFound: string | null = null;
      for (const c of certs) { const r = extractRutFromCert(c, forge); if (r) { chosen = c; rutFound = r; break; } }
      const nameFound = String(chosen.subject.getField("CN")?.value || "").trim();
      const issuer = String(chosen.issuer.getField("CN")?.value || chosen.issuer.getField("O")?.value || "").trim();
      const notAfter: Date | undefined = chosen.validity?.notAfter;
      const expired = notAfter ? notAfter.getTime() < Date.now() : false;
      setCertInfo({ name: nameFound, rut: rutFound, issuer, validTo: notAfter ? notAfter.toLocaleDateString("es-CL") : null, expired });
      setPf((p) => ({ ...p, ...(nameFound ? { signerName: nameFound } : {}), ...(rutFound ? { signerRut: rutFound } : {}) }));
      if (rutFound && !rut.trim()) setRut(rutFound);
      if (!nameFound && !rutFound) setCertMsg("Se abrió el certificado, pero no se encontró nombre ni RUT legibles. Llénalos a mano.");
    } catch {
      setCertMsg("Error al leer el certificado.");
    } finally {
      setCertReading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setErr(null); setRut(""); setPf({}); setCert(null); setCertInfo(null); setCertMsg(null); setCertReading(false);
    fetch(`/api/admin/locales/${selected.id}/sharkpos`)
      .then(r => r.json())
      .then(d => { if (alive) { setPlatformReady(!!d.platformConfigured); setPlatformEnv(d.platformEnv || "sandbox"); setEncReady(d.encryptionKeyConfigured !== false); } })
      .catch(() => { if (alive) setPlatformReady(false); });
    return () => { alive = false; };
  }, [selected.id]);

  const registered = !!selected.sharkposTenantId;
  const enabled = !!selected.sharkposEnabled;
  const isProd = (selected.sharkposTenantEnv || platformEnv) === "production";

  async function darDeAlta() {
    const companyRut = rut.trim();
    if (!companyRut) { setErr("Ingresa el RUT de la empresa"); return; }
    const prod = (platformEnv === "production");
    setBusy(true); setErr(null);
    try {
      let res: Response;
      if (prod) {
        // Producción: todos los datos del SII + certificado .pfx (multipart).
        const req = ["businessName", "businessActivity", "address", "locationRegion", "commune", "city", "resolutionNumber", "resolutionDate", "signerName", "signerRut"];
        const missing = req.filter(k => !(pf[k] || "").trim());
        if (missing.length) { setErr("Faltan datos del SII (completa todos los campos)"); setBusy(false); return; }
        if (!cert) { setErr("Sube el certificado .pfx/.p12"); setBusy(false); return; }
        if (!(pf.certificatePassword || "").trim()) { setErr("Falta la clave del certificado"); setBusy(false); return; }
        const fd = new FormData();
        fd.append("companyRut", companyRut);
        for (const k of [...req, "certificatePassword"]) fd.append(k, (pf[k] || "").trim());
        fd.append("certificate", cert);
        fd.append("factura", wantsFactura ? "true" : "false");
        res = await fetch(`/api/admin/locales/${selected.id}/sharkpos`, { method: "POST", body: fd });
      } else {
        res = await fetch(`/api/admin/locales/${selected.id}/sharkpos`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyRut, factura: wantsFactura }),
        });
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) { setErr(d.error || "No se pudo dar de alta el RUT"); return; }
      onUpdate({ sharkposTenantId: "ok", sharkposTenantRut: d.tenantRut, sharkposTenantName: d.tenantName, sharkposTenantEnv: d.tenantEnv, sharkposEnabled: true, facturaEnabled: wantsFactura });
      setRut(""); setPf({}); setCert(null);
    } catch { setErr("Error de red al dar de alta"); }
    finally { setBusy(false); }
  }

  async function toggleEnabled() {
    const val = !enabled;
    const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sharkposEnabled: val }) });
    if (!res.ok) { setErr("Error al actualizar"); return; }
    onUpdate({ sharkposEnabled: val });
  }

  async function toggleFactura() {
    const val = !selected.facturaEnabled;
    const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ facturaEnabled: val }) });
    if (!res.ok) { setErr("Error al actualizar"); return; }
    onUpdate({ facturaEnabled: val });
  }

  async function desvincular() {
    if (!confirm("¿Desvincular el RUT de este local? Dejará de emitir boletas (no se borra en SharkPOS).")) return;
    setBusy(true);
    const res = await fetch(`/api/admin/locales/${selected.id}/sharkpos`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) { setErr("Error al desvincular"); return; }
    onUpdate({ sharkposTenantId: null, sharkposTenantRut: null, sharkposTenantName: null, sharkposTenantEnv: null, sharkposEnabled: false });
  }

  async function cortarToteat() {
    if (!confirm("¿Cortar la integración Toteat de este local?\n\nToteat dejará de inyectar pedidos (su webhook quedará sin credencial) y se habilita la emisión de boletas por SharkPOS. Los pedidos nuevos deben entrar por el POS nativo.\n\nReversible: se puede reconfigurar Toteat más adelante.")) return;
    setBusy(true); setErr(null);
    try {
      const res = await fetch(`/api/admin/locales/${selected.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toteatWebhookSecret: null, toteatRestaurantId: null, toteatLocalId: null, toteatUserId: null, toteatApiToken: null }),
      });
      if (!res.ok) { setErr("No se pudo cortar Toteat"); setBusy(false); return; }
      onUpdate({ toteatWebhookSecret: null, toteatRestaurantId: null, toteatLocalId: null, toteatUserId: null, toteatApiToken: null });
    } catch { setErr("Error de red al cortar Toteat"); }
    finally { setBusy(false); }
  }

  const usesToteat = !!selected.toteatWebhookSecret;
  const active = registered || enabled;

  return (
    <div style={{ padding: "14px 16px", background: active ? "rgba(167,139,250,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${active ? "rgba(167,139,250,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: active ? SK : "var(--adm-text)", margin: 0 }}>
            🧾 Boletas SII (SharkPOS)
            <span style={{ fontSize: "0.62rem", fontWeight: 700, color: SK, background: "rgba(167,139,250,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 6 }}>{isProd ? "PROD" : "SANDBOX"}</span>
          </p>
          <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
            {registered
              ? `RUT dado de alta${selected.sharkposTenantRut ? ` · ${selected.sharkposTenantRut}` : ""}${selected.sharkposTenantName ? ` · ${selected.sharkposTenantName}` : ""}`
              : "Emite boletas electrónicas de las ventas del POS (solo locales sin Toteat)"}
          </p>
        </div>
        {(registered || enabled) && (
          <button
            onClick={toggleEnabled}
            title={enabled ? "Emitiendo boletas" : "Emisión pausada"}
            style={{ width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative", background: enabled ? SK : "rgba(255,255,255,0.15)", transition: "background 0.2s", flexShrink: 0 }}
          >
            <div style={{ width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3, left: enabled ? 23 : 3, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
          </button>
        )}
      </div>

      {usesToteat && (
        <div style={{ margin: "8px 0 0" }}>
          <p style={{ fontFamily: F, fontSize: "0.66rem", color: "#f59e0b", margin: 0 }}>⚠️ Este local usa Toteat; su fiscal va por ahí. No se emitirán boletas por SharkPOS aunque esté habilitado.</p>
          <button onClick={cortarToteat} disabled={busy} style={{ marginTop: 8, padding: "7px 12px", borderRadius: 8, border: "1px solid rgba(239,68,68,0.4)", background: "transparent", color: "#ef4444", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
            {busy ? "Cortando…" : "Cortar Toteat (desvincular fiscal)"}
          </button>
        </div>
      )}

      {!encReady && platformReady && (
        <p style={{ fontFamily: F, fontSize: "0.66rem", color: "#f87171", margin: "8px 0 0" }}>🔒 Falta <code>SECRET_ENCRYPTION_KEY</code> en el servidor: la api_key del RUT no se guardaría cifrada. Cárgala en Vercel antes de dar de alta.</p>
      )}

      {!registered && (() => {
        const inp = { padding: "8px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-select-bg)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.76rem", width: "100%", boxSizing: "border-box" as const };
        const disabled = busy || platformReady === null;
        if (platformReady === false) {
          return (
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "10px 0 0" }}>
              Falta <code style={{ color: SK }}>SHARKPOS_PLATFORM_KEY</code> en el servidor para dar de alta RUT. {enabled ? "Este local emite con la llave global (piloto)." : ""}
            </p>
          );
        }
        if (!isProd) {
          return (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input value={rut} onChange={(e) => setRut(e.target.value)} placeholder="RUT de la empresa (ej. 76.543.210-K)" disabled={disabled} style={{ ...inp, flex: "1 1 200px", width: "auto", minWidth: 180 }} />
                <button onClick={darDeAlta} disabled={disabled || !rut.trim()} style={{ padding: "8px 14px", borderRadius: 8, border: "none", cursor: busy ? "default" : "pointer", background: SK, color: "#1a1030", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, opacity: busy || !rut.trim() ? 0.6 : 1 }}>{busy ? "Dando de alta…" : "Dar de alta RUT"}</button>
              </div>
              <label style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", display: "flex", alignItems: "center", gap: 8, cursor: "pointer", margin: "8px 0 0" }}>
                <input type="checkbox" checked={wantsFactura} onChange={(e) => setWantsFactura(e.target.checked)} disabled={disabled} />
                Este local también emitirá facturas (33)
              </label>
              <p style={{ fontFamily: F, fontSize: "0.64rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Sandbox: basta el RUT; SharkPOS pone certificado y folios de prueba.</p>
            </div>
          );
        }
        // Producción: formulario SII completo + certificado.
        return (
          <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
            <p style={{ fontFamily: F, fontSize: "0.64rem", color: "#f59e0b", margin: 0 }}>⚠️ Alta REAL ante el SII. El certificado .pfx y su clave viajan a SharkPOS; no se guardan en QuieroComer.</p>
            <input value={rut} onChange={(e) => setRut(e.target.value)} placeholder="RUT de la empresa (ej. 76.543.210-K)" disabled={disabled} style={inp} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input value={pf.businessName || ""} onChange={(e) => setF("businessName", e.target.value)} placeholder="Razón social" disabled={disabled} style={inp} />
              <input value={pf.businessActivity || ""} onChange={(e) => setF("businessActivity", e.target.value)} placeholder="Giro" disabled={disabled} style={inp} />
            </div>
            <input value={pf.address || ""} onChange={(e) => setF("address", e.target.value)} placeholder="Dirección" disabled={disabled} style={inp} />
            <select value={pf.locationRegion || ""} onChange={(e) => setF("locationRegion", e.target.value)} disabled={disabled} style={{ ...inp, color: pf.locationRegion ? "var(--adm-text)" : "var(--adm-text3)" }}>
              <option value="" disabled>Región…</option>
              {REGIONES_CHILE.map((reg) => <option key={reg} value={reg} style={{ color: "var(--adm-text)", background: "var(--adm-select-bg)" }}>{reg}</option>)}
            </select>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input value={pf.commune || ""} onChange={(e) => setF("commune", e.target.value)} placeholder="Comuna" disabled={disabled} style={inp} />
              <input value={pf.city || ""} onChange={(e) => setF("city", e.target.value)} placeholder="Ciudad" disabled={disabled} style={inp} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input value={pf.resolutionNumber || ""} onChange={(e) => setF("resolutionNumber", e.target.value.replace(/[^0-9]/g, ""))} placeholder="N° Resolución SII" inputMode="numeric" disabled={disabled} style={inp} />
              <input value={pf.resolutionDate || ""} onChange={(e) => setF("resolutionDate", e.target.value)} placeholder="Fecha Resolución" type="date" disabled={disabled} style={inp} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input value={pf.signerName || ""} onChange={(e) => setF("signerName", e.target.value)} placeholder="Nombre del firmante" disabled={disabled} style={inp} />
              <input value={pf.signerRut || ""} onChange={(e) => setF("signerRut", e.target.value)} placeholder="RUT del firmante" disabled={disabled} style={inp} />
            </div>
            <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", display: "grid", gap: 4 }}>
              Certificado digital (.pfx / .p12, ≤2 MB)
              <input type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => { setCert(e.target.files?.[0] || null); setCertInfo(null); setCertMsg(null); }} disabled={disabled} style={{ ...inp, padding: 6 }} />
            </label>
            <input value={pf.certificatePassword || ""} onChange={(e) => setF("certificatePassword", e.target.value)} placeholder="Clave del certificado (.pfx — NO la del SII)" type="password" autoComplete="new-password" disabled={disabled} style={inp} />
            <p style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)", margin: "-2px 0 0" }}>Es la contraseña del archivo del certificado digital, no la Clave Tributaria del SII (esa no se necesita).</p>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" onClick={leerCertificado} disabled={disabled || !cert || !(pf.certificatePassword || "").trim() || certReading}
                style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid rgba(96,165,250,0.4)", background: "rgba(96,165,250,0.08)", color: "#60a5fa", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: (disabled || !cert || certReading) ? "default" : "pointer", opacity: (!cert || !(pf.certificatePassword || "").trim()) ? 0.5 : 1 }}>
                {certReading ? "Leyendo…" : "🔎 Leer datos del certificado"}
              </button>
              <span style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)" }}>Rellena firmante y RUT desde el .pfx (local, no se sube).</span>
            </div>
            {certMsg && <p style={{ fontFamily: F, fontSize: "0.66rem", color: "#f87171", margin: 0 }}>⚠️ {certMsg}</p>}
            {certInfo && (
              <div style={{ padding: "9px 11px", background: certInfo.expired ? "rgba(248,113,113,0.08)" : "rgba(74,222,128,0.07)", border: `1px solid ${certInfo.expired ? "rgba(248,113,113,0.35)" : "rgba(74,222,128,0.3)"}`, borderRadius: 9, fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text2)", display: "grid", gap: 2 }}>
                <div style={{ fontWeight: 700, color: certInfo.expired ? "#f87171" : "#4ade80" }}>{certInfo.expired ? "⚠️ Certificado VENCIDO" : "✓ Certificado leído (clave correcta)"}</div>
                {certInfo.name && <div>Firmante: <strong>{certInfo.name}</strong></div>}
                {certInfo.rut && <div>RUT firmante: <strong>{certInfo.rut}</strong></div>}
                {certInfo.issuer && <div>Emisor: {certInfo.issuer}</div>}
                {certInfo.validTo && <div>Vigente hasta: {certInfo.validTo}</div>}
                <div style={{ color: "var(--adm-text3)", marginTop: 2 }}>Completé firmante y RUT. El RUT de la empresa, razón social, giro, dirección y resolución no vienen en el certificado — llénalos a mano.</div>
              </div>
            )}
            <label style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={wantsFactura} onChange={(e) => setWantsFactura(e.target.checked)} disabled={disabled} />
              Este local también emitirá <strong>facturas (33)</strong> — pide folios 33 (requiere que tu contrato las incluya)
            </label>
            <button onClick={darDeAlta} disabled={disabled} style={{ padding: "9px 14px", borderRadius: 8, border: "none", cursor: busy ? "default" : "pointer", background: SK, color: "#1a1030", fontFamily: F, fontSize: "0.78rem", fontWeight: 700, opacity: busy ? 0.6 : 1 }}>{busy ? "Dando de alta ante el SII…" : "Dar de alta RUT (producción)"}</button>
          </div>
        );
      })()}

      {registered && (
        <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <label style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input type="checkbox" checked={!!selected.facturaEnabled} onChange={toggleFactura} />
            Emitir facturas (33) en el POS
          </label>
          <button onClick={desvincular} disabled={busy} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "#d88", fontFamily: F, fontSize: "0.68rem", cursor: "pointer" }}>Desvincular RUT</button>
        </div>
      )}

      {err && <p style={{ fontFamily: F, fontSize: "0.68rem", color: "#f87171", margin: "8px 0 0" }}>{err}</p>}
    </div>
  );
}

export default function AdminLocales() {
  const { isSuper } = useAdminSession();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"todos" | "activos" | "inactivos" | "sin_owner">("todos");
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("general");
  const [bodegaSearch, setBodegaSearch] = useState("");
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [handoffEmail, setHandoffEmail] = useState("");
  const [handoffName, setHandoffName] = useState("");
  const [handoffWhatsapp, setHandoffWhatsapp] = useState("");
  const [handoffPlan, setHandoffPlan] = useState<"FREE" | "GOLD" | "PREMIUM">("PREMIUM");
  const [handoffSubmitting, setHandoffSubmitting] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [handoffResult, setHandoffResult] = useState<null | { ok: boolean; trialEndsAt: string | null; isPaidPlan: boolean; plan: string; emailSent: boolean; emailError: string | null; passwordGenerated: string | null }>(null);

  // Bulk selection
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const toggleBulkItem = (id: string) => {
    setBulkSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleBulkAll = () => {
    if (bulkSelected.size === filtered.length) setBulkSelected(new Set());
    else setBulkSelected(new Set(filtered.map(r => r.id)));
  };

  const bulkDelete = async () => {
    if (bulkSelected.size === 0) return;
    if (!confirm(`¿Eliminar ${bulkSelected.size} local(es)? Se borrarán TODOS sus datos. Esta acción no se puede deshacer.`)) return;
    setBulkDeleting(true);
    try {
      const res = await fetch("/api/admin/locales/bulk-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...bulkSelected] }) });
      const data = await res.json();
      if (res.ok) {
        setRestaurants(prev => prev.filter(r => !bulkSelected.has(r.id)));
        setBulkSelected(new Set());
        setBulkMode(false);
      } else {
        alert(data.error || "Error al eliminar");
      }
    } catch { alert("Error de conexión"); }
    setBulkDeleting(false);
  };

  useEffect(() => {
    fetch("/api/admin/locales").then(r => r.json()).then(d => {
      if (Array.isArray(d)) {
        setRestaurants(d);
        // Deep-link: /admin/locales?id=<restaurantId> abre ese local directo (p.ej. desde Lifecycle).
        const wanted = new URLSearchParams(window.location.search).get("id");
        if (wanted) {
          const match = d.find((r: Restaurant) => r.id === wanted);
          if (match) setSelected(match);
        }
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editWhatsapp, setEditWhatsapp] = useState("");
  const [editInstagram, setEditInstagram] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editDietType, setEditDietType] = useState("OMNIVORE");
  const [editLangs, setEditLangs] = useState<string[]>(["es", "en", "pt"]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Sync form when selected changes
  useEffect(() => {
    if (!selected) return;
    setDetailTab("general");
    setEditName(selected.name);
    setEditDesc(selected.description || "");
    setEditPhone(selected.phone || "");
    setEditWhatsapp(selected.whatsapp || "");
    setEditInstagram(selected.instagram || "");
    setEditWebsite(selected.website || "");
    setEditAddress(selected.address || "");
    setEditDietType(selected.dietType || "OMNIVORE");
    setEditLangs(selected.enabledLangs?.length ? selected.enabledLangs : ["es", "en", "pt"]);
    setSaved(false);
  }, [selected?.id]);

  const saveChanges = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const body = {
        name: editName.trim() || selected.name,
        description: editDesc.trim() || null,
        phone: editPhone.trim() || null,
        whatsapp: editWhatsapp.trim() || null,
        instagram: editInstagram.trim().replace(/^@/, "") || null,
        website: editWebsite.trim() || null,
        address: editAddress.trim() || null,
        dietType: editDietType,
        enabledLangs: editLangs,
      };
      await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const u = { ...selected, ...body };
      setSelected(u);
      setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
    setSaving(false);
  };

  const filtered = useMemo(() => {
    let list = restaurants;
    if (search) {
      const q = norm(search);
      list = list.filter(r => norm(r.name).includes(q) || norm(r.slug).includes(q));
    }
    if (filter === "activos") list = list.filter(r => r.isActive);
    if (filter === "inactivos") list = list.filter(r => !r.isActive);
    if (filter === "sin_owner") list = list.filter(r => !r.ownerId);
    return list;
  }, [restaurants, search, filter]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const deleteRestaurant = async (r: Restaurant) => {
    if (!confirm(`¿Estás seguro de eliminar "${r.name}"? Esto borrará TODOS sus platos, categorías, sesiones y datos. Esta acción no se puede deshacer.`)) return;
    try {
      const res = await fetch(`/api/admin/locales/${r.id}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json(); alert(d.error || "Error"); return; }
      setRestaurants(prev => prev.filter(x => x.id !== r.id));
      setSelected(null as any);
    } catch { alert("Error al eliminar"); }
  };

  const toggleActive = async (r: Restaurant) => {
    await fetch(`/api/admin/locales/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !r.isActive }) });
    setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, isActive: !x.isActive } : x));
  };

  // Local interno/de muestra: se excluye de los reportes del admin, facturación y leads.
  const toggleInternal = async (r: Restaurant) => {
    const val = !r.isInternal;
    await fetch(`/api/admin/locales/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isInternal: val }) });
    setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, isInternal: val } : x));
    setSelected(prev => prev && prev.id === r.id ? { ...prev, isInternal: val } : prev);
  };

  if (loading) return <p style={{ color: "#F4A623", fontFamily: F, padding: 40 }}>Cargando locales...</p>;

  if (selected) return (
    <div style={{ maxWidth: 600 }}>
      <button onClick={() => setSelected(null)} style={{ background: "none", border: "none", color: "#F4A623", fontFamily: F, fontSize: "0.85rem", cursor: "pointer", marginBottom: 20 }}>&larr; Volver a locales</button>
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: 24, boxShadow: "var(--adm-card-shadow)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
          {selected.logoUrl ? (
            <img src={selected.logoUrl} alt="" style={{ width: 48, height: 48, borderRadius: "50%", objectFit: "cover" }} />
          ) : (
            <div style={{ width: 48, height: 48, borderRadius: "50%", background: "#F4A623", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700, color: "#0a0a0a" }}>{selected.name.charAt(0)}</div>
          )}
          <div>
            <h2 style={{ fontFamily: F, fontSize: "1.3rem", color: "var(--adm-text)", margin: 0 }}>{selected.name}</h2>
            <p style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text3)", margin: 0 }}>/{selected.slug}</p>
            {selected.owner && <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", margin: "2px 0 0" }}>{selected.owner.name} · {selected.owner.email}</p>}
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            <span style={{ fontSize: "0.7rem", padding: "3px 10px", borderRadius: 20,
              background: selected.plan === "PREMIUM" ? "rgba(124,58,237,0.1)" : selected.plan === "GOLD" ? "rgba(244,166,35,0.1)" : "rgba(255,255,255,0.06)",
              color: selected.plan === "PREMIUM" ? "#c084fc" : selected.plan === "GOLD" ? "#F4A623" : "var(--adm-text3)",
              border: `1px solid ${selected.plan === "PREMIUM" ? "rgba(124,58,237,0.2)" : selected.plan === "GOLD" ? "rgba(244,166,35,0.2)" : "rgba(255,255,255,0.1)"}`,
            }}>
              {selected.plan === "PREMIUM" ? "Premium" : selected.plan === "GOLD" ? "Gold" : "Free"}
            </span>
            <span style={{ fontSize: "0.7rem", padding: "3px 10px", borderRadius: 20, background: selected.isActive ? "rgba(74,222,128,0.1)" : "rgba(255,100,100,0.1)", color: selected.isActive ? "#4ade80" : "#ff6b6b", border: `1px solid ${selected.isActive ? "rgba(74,222,128,0.2)" : "rgba(255,100,100,0.2)"}` }}>
              {selected.isActive ? "Activo" : "Inactivo"}
            </span>
            <button onClick={() => toggleInternal(selected)} title="Local interno/de muestra: no cuenta en reportes del admin, facturación ni leads"
              style={{ fontSize: "0.7rem", padding: "3px 10px", borderRadius: 20, cursor: "pointer",
                background: selected.isInternal ? "rgba(244,166,35,0.12)" : "transparent",
                color: selected.isInternal ? "#F4A623" : "var(--adm-text3)",
                border: `1px solid ${selected.isInternal ? "rgba(244,166,35,0.3)" : "var(--adm-card-border)"}` }}>
              {selected.isInternal ? "★ Interno" : "Marcar interno"}
            </button>
          </div>
        </div>

        <div className="adm-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 20 }}>
          {[
            { label: "Platos", value: selected._count.dishes },
            { label: "Categorias", value: selected._count.categories },
            { label: "Sesiones", value: selected._count.sessions },
            { label: "Eventos", value: selected._count.statEvents },
          ].map(s => (
            <div key={s.label} style={{ background: "var(--adm-select-bg)", borderRadius: 10, padding: "12px 14px" }}>
              <p style={{ fontFamily: F, fontSize: "1.4rem", color: "#F4A623", margin: 0, fontWeight: 700 }}>{s.value}</p>
              <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0 }}>{s.label}</p>
            </div>
          ))}
        </div>

        {isSuper && selected.owner && (
          <OwnerEditor
            restaurantId={selected.id}
            owner={selected.owner}
            onSaved={(o) => {
              setSelected((s) => (s ? { ...s, owner: o } : s));
              setRestaurants((prev) => prev.map((x) => (x.id === selected.id ? { ...x, owner: o } : x)));
            }}
          />
        )}

        {isSuper && <WalletSection restaurantId={selected.id} />}

        {/* Sucursal / marca a la que pertenece este local */}
        {selected.ecommerceStoreConfig?.branchName && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", marginBottom: 14, background: "rgba(74,222,128,0.06)", border: "1px solid rgba(74,222,128,0.25)", borderRadius: 10 }}>
            <span style={{ fontSize: "0.95rem" }}>🏷️</span>
            <span style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text2)" }}>
              Estás en la sucursal <strong style={{ color: "#4ade80" }}>{selected.ecommerceStoreConfig.branchName}</strong>
              {selected.ecommerceStoreConfig.brandSlug && <span style={{ color: "var(--adm-text3)" }}> · marca {selected.ecommerceStoreConfig.brandSlug}</span>}
            </span>
          </div>
        )}

        {/* Tabs del detalle */}
        {(() => {
          const tabs: { id: DetailTab; label: string; sup?: boolean }[] = [
            { id: "general", label: "General" },
            { id: "pilares", label: "Pilares", sup: true },
            { id: "credenciales", label: "Credenciales", sup: true },
            { id: "marca", label: "Marca y sucursales", sup: true },
            { id: "avanzado", label: "Avanzado" },
          ];
          return (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 18, borderBottom: "1px solid var(--adm-card-border)", paddingBottom: 12 }}>
              {tabs.filter(t => !t.sup || isSuper).map(t => (
                <button key={t.id} onClick={() => setDetailTab(t.id)} style={{
                  padding: "7px 14px", borderRadius: 8, border: "none", cursor: "pointer",
                  fontFamily: F, fontSize: "0.78rem", fontWeight: 700,
                  background: detailTab === t.id ? "#F4A623" : "rgba(255,255,255,0.05)",
                  color: detailTab === t.id ? "#0a0a0a" : "var(--adm-text3)",
                }}>{t.label}</button>
              ))}
            </div>
          );
        })()}

        {/* ═══ TAB: GENERAL ═══ */}
        {detailTab === "general" && (<>
        {/* Editable fields */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Nombre</label>
            <input value={editName} onChange={e => setEditName(e.target.value)} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.88rem", outline: "none", boxSizing: "border-box" }} />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Descripción</label>
            <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={2} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box", resize: "vertical" }} />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 6 }}>Logo</label>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {selected.logoUrl ? (
                <img src={selected.logoUrl} alt="Logo" style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover" }} />
              ) : (
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#F4A623", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 700, color: "#0a0a0a" }}>{selected.name.charAt(0)}</div>
              )}
              <SubirFoto folder="logos" label="Cambiar logo" circular height="56px" preview={selected.logoUrl} onUpload={async (url: string) => {
                await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ logoUrl: url }) });
                const u = { ...selected, logoUrl: url }; setSelected(u); setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }} />
            </div>
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Teléfono</label>
            <input value={editPhone} onChange={e => setEditPhone(e.target.value)} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" }} placeholder="+56 2 1234 5678" />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>WhatsApp</label>
            <input value={editWhatsapp} onChange={e => setEditWhatsapp(e.target.value)} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" }} placeholder="+56 9 1234 5678" />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Instagram</label>
            <div style={{ display: "flex", alignItems: "center" }}>
              <span style={{ padding: "8px 10px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRight: "none", borderRadius: "8px 0 0 8px", color: "var(--adm-text3)", fontFamily: F, fontSize: "0.82rem" }}>@</span>
              <input value={editInstagram} onChange={e => setEditInstagram(e.target.value.replace(/^@/, ""))} style={{ flex: 1, padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: "0 8px 8px 0", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" }} placeholder="tu_usuario" />
            </div>
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Sitio web</label>
            <input value={editWebsite} onChange={e => setEditWebsite(e.target.value)} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" }} placeholder="https://tu-sitio.cl" />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 3 }}>Dirección</label>
            <input value={editAddress} onChange={e => setEditAddress(e.target.value)} style={{ width: "100%", padding: "8px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" }} placeholder="Av. Providencia 1234, Santiago" />
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 6 }}>Tipo de local</label>
            <div style={{ display: "flex", gap: 6 }}>
              {[
                { value: "OMNIVORE", label: "Carnívoro", icon: "🍖" },
                { value: "VEGETARIAN", label: "Vegetariano", icon: "🌱" },
                { value: "VEGAN", label: "Vegano", icon: "🌿" },
              ].map(opt => (
                <button key={opt.value} onClick={() => setEditDietType(opt.value)} style={{
                  flex: 1, padding: "8px 6px", borderRadius: 8, border: "none", cursor: "pointer",
                  fontFamily: F, fontSize: "0.75rem", fontWeight: 600,
                  background: editDietType === opt.value ? (opt.value === "OMNIVORE" ? "rgba(139,90,43,0.2)" : "rgba(74,222,128,0.15)") : "rgba(255,255,255,0.04)",
                  color: editDietType === opt.value ? (opt.value === "OMNIVORE" ? "#c9935a" : "#4ade80") : "var(--adm-text3)",
                }}>
                  {opt.icon} {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 6 }}>Idiomas de la carta</label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                { code: "es", label: "Español", flag: "🇪🇸" },
                { code: "en", label: "Inglés", flag: "🇺🇸" },
                { code: "pt", label: "Portugués", flag: "🇧🇷" },
                { code: "it", label: "Italiano", flag: "🇮🇹" },
              ].map(lang => {
                const isOn = editLangs.includes(lang.code);
                const isEs = lang.code === "es";
                return (
                  <button key={lang.code} disabled={isEs} onClick={() => {
                    if (isEs) return;
                    setEditLangs(prev => isOn ? prev.filter(l => l !== lang.code) : [...prev, lang.code]);
                  }} style={{
                    padding: "8px 12px", borderRadius: 8, border: "none", cursor: isEs ? "default" : "pointer",
                    fontFamily: F, fontSize: "0.75rem", fontWeight: 600,
                    background: isOn ? "rgba(127,191,220,0.15)" : "rgba(255,255,255,0.04)",
                    color: isOn ? "#7fbfdc" : "var(--adm-text3)",
                    opacity: isEs ? 0.7 : 1,
                  }}>
                    {lang.flag} {lang.label}
                  </button>
                );
              })}
            </div>
            <p style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Español siempre activo. Los demás se pueden activar o desactivar.</p>
          </div>
          <button onClick={saveChanges} disabled={saving} style={{ padding: "12px", background: saved ? "rgba(74,222,128,0.15)" : "#F4A623", color: saved ? "#4ade80" : "#0a0a0a", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.88rem", fontWeight: 700, cursor: "pointer", marginTop: 6 }}>
            {saving ? "Guardando..." : saved ? "✓ Guardado" : "Guardar cambios"}
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.85rem", fontFamily: F, color: "var(--adm-text2)" }}>
          <p style={{ margin: 0 }}>Tema: {selected.cartaTheme}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <span>Modo:</span>
            <div style={{ position: "relative", display: "flex", background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: 2, width: 120 }}>
              <div style={{
                position: "absolute", top: 2, left: (selected.cartaColorMode || "LIGHT") === "LIGHT" ? 2 : "50%",
                width: "calc(50% - 2px)", height: "calc(100% - 4px)", borderRadius: 6,
                background: "#F4A623", transition: "left 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
              }} />
              {(["LIGHT", "DARK"] as const).map((m) => (
                <button
                  key={m}
                  onClick={async () => {
                    await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cartaColorMode: m }) });
                    const updated = { ...selected, cartaColorMode: m };
                    setSelected(updated);
                    setRestaurants((prev: any[]) => prev.map((x: any) => x.id === selected.id ? updated : x));
                  }}
                  style={{
                    flex: 1, padding: "4px 0", borderRadius: 6, border: "none", cursor: "pointer",
                    fontFamily: F, fontSize: "0.72rem", fontWeight: 600, position: "relative", zIndex: 1,
                    background: "transparent",
                    color: (selected.cartaColorMode || "LIGHT") === m ? "#0a0a0a" : "var(--adm-text3)",
                    transition: "color 0.2s",
                  }}
                >
                  {m === "LIGHT" ? "☀️ Light" : "🌙 Dark"}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <span>Color:</span>
            <div style={{ display: "flex", gap: 4 }}>
              {[
                { value: null, label: "Amber", color: "#F4A623" },
                { value: "#C50E2C", label: "Rojo", color: "#C50E2C" },
              ].map((c) => (
                <button
                  key={c.label}
                  onClick={async () => {
                    await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cartaAccentColor: c.value }) });
                    const updated = { ...selected, cartaAccentColor: c.value };
                    setSelected(updated);
                    setRestaurants((prev: any[]) => prev.map((x: any) => x.id === selected.id ? updated : x));
                  }}
                  style={{
                    padding: "4px 10px", borderRadius: 6, border: "none", cursor: "pointer",
                    fontFamily: F, fontSize: "0.72rem", fontWeight: 600,
                    background: (selected.cartaAccentColor || null) === c.value ? c.color : "rgba(255,255,255,0.06)",
                    color: (selected.cartaAccentColor || null) === c.value ? "#fff" : "var(--adm-text3)",
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <span>Vista por defecto:</span>
            <div style={{ display: "flex", gap: 4 }}>
              {[
                { value: "lista", label: "Lista" },
                { value: "premium", label: "Galería" },
                { value: "impact", label: "Impact" },
              ].map((v) => (
                <button
                  key={v.value}
                  onClick={async () => {
                    await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaultView: v.value }) });
                    const updated = { ...selected, defaultView: v.value };
                    setSelected(updated);
                    setRestaurants((prev) => prev.map((x) => x.id === selected.id ? updated : x));
                  }}
                  style={{
                    padding: "4px 10px", borderRadius: 6, border: "none", cursor: "pointer",
                    fontFamily: F, fontSize: "0.72rem", fontWeight: 600,
                    background: (selected.defaultView || "premium") === v.value ? "#F4A623" : "rgba(255,255,255,0.06)",
                    color: (selected.defaultView || "premium") === v.value ? "#0a0a0a" : "var(--adm-text3)",
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <span>Plan:</span>
            <div style={{ display: "flex", gap: 4 }}>
              {[
                { value: "FREE", label: "Gratis", color: "#9ca3af", bg: "rgba(156,163,175,0.18)" },
                { value: "GOLD", label: "Gold", color: "#F4A623", bg: "rgba(244,166,35,0.15)" },
                { value: "PREMIUM", label: "Premium", color: "#c084fc", bg: "rgba(192,132,252,0.15)" },
              ].map((p) => (
                <button
                  key={p.value}
                  onClick={async () => {
                    await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: p.value }) });
                    const updated = { ...selected, plan: p.value };
                    setSelected(updated);
                    setRestaurants((prev) => prev.map((x) => x.id === selected.id ? updated : x));
                  }}
                  style={{
                    padding: "4px 10px", borderRadius: 6, border: "none", cursor: "pointer",
                    fontFamily: F, fontSize: "0.72rem", fontWeight: 600,
                    background: (selected.plan || "PREMIUM") === p.value ? p.bg : "rgba(255,255,255,0.06)",
                    color: (selected.plan || "PREMIUM") === p.value ? p.color : "var(--adm-text3)",
                    transition: "all 0.15s ease",
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <p style={{ margin: 0 }}>Owner: {selected.owner ? `${selected.owner.name} (${selected.owner.email})` : <span style={{ color: "var(--adm-text3)" }}>Sin asignar</span>}</p>
          <p style={{ margin: 0 }}>Creado: {new Date(selected.createdAt).toLocaleDateString("es-CL")}</p>
        </div>

        <div className="adm-btn-row" style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
          <a href={`/qr/${selected.slug}`} target="_blank" style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(244,166,35,0.1)", border: "1px solid rgba(244,166,35,0.2)", borderRadius: 10, color: "#F4A623", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, textAlign: "center", textDecoration: "none" }}>Ver carta</a>
          {selected.ownerId && (
            <button onClick={async () => {
              const res = await fetch("/api/admin/impersonate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ownerId: selected.ownerId }) });
              const data = await res.json();
              if (res.ok) window.open("/panel", "_blank");
              else alert(data.error || "Error");
            }} style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(192,132,252,0.1)", border: "1px solid rgba(192,132,252,0.2)", borderRadius: 10, color: "#c084fc", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}>
              🔑 Entrar como owner
            </button>
          )}
          <button onClick={() => { navigator.clipboard.writeText(`https://quierocomer.com/qr/generar/${selected.slug}`); setQrModalOpen(true); }} style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}>📱 Generar QR</button>
          <a href={`/qr/${selected.slug}?mesa=demo&demo=true`} target="_blank" style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(127,191,220,0.1)", border: "1px solid rgba(127,191,220,0.2)", borderRadius: 10, color: "#7fbfdc", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, textAlign: "center", textDecoration: "none" }}>🔔 Demo Garzón</a>
          <a href={`/qr/admin/garzon/${selected.slug}`} target="_blank" style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 10, color: "#4ade80", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, textAlign: "center", textDecoration: "none" }}>📱 Panel Garzón</a>
          <button onClick={() => { toggleActive(selected); setSelected({ ...selected, isActive: !selected.isActive }); }} style={{ flex: 1, padding: "10px", background: selected.isActive ? "rgba(255,100,100,0.1)" : "rgba(74,222,128,0.1)", border: `1px solid ${selected.isActive ? "rgba(255,100,100,0.2)" : "rgba(74,222,128,0.2)"}`, borderRadius: 10, color: selected.isActive ? "#ff6b6b" : "#4ade80", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}>
            {selected.isActive ? "Desactivar" : "Activar"}
          </button>
        </div>

        {/* Inline QR */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--adm-card-border)", borderRadius: 12, marginTop: 16 }}>
          <div style={{ background: "white", borderRadius: 10, padding: 8, flexShrink: 0 }}>
            <QRCodeCanvas value={`https://quierocomer.com/qr/${selected.slug}`} size={80} level="H" />
          </div>
          <div>
            <p style={{ fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 4px" }}>QR de la carta</p>
            <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#F4A623", margin: 0, wordBreak: "break-all" }}>quierocomer.com/qr/{selected.slug}</p>
          </div>
        </div>
        </>)}

        {/* ═══ TAB: CREDENCIALES ═══ */}
        {/* Toteat integration — super-admin only */}
        {isSuper && detailTab === "credenciales" && (
          <ToteatSection
            restaurant={selected}
            onUpdate={(patch) => { const updated = { ...selected, ...patch }; setSelected(updated); setRestaurants((prev) => prev.map((x) => x.id === selected.id ? updated : x)); }}
          />
        )}

        {/* ═══ TAB: PILARES ═══ */}
        {detailTab === "pilares" && (<>
        {/* Toggle garzón */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--adm-card-border)", borderRadius: 12, marginTop: 12 }}>
          <div>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: "var(--adm-text)", margin: 0 }}>🔔 Campanita garzón</p>
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>{selected.waiterPanelActive ? "Visible en la carta" : "Desactivada"}</p>
          </div>
          <button
            onClick={async () => {
              const val = !selected.waiterPanelActive;
              await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ waiterPanelActive: val }) });
              const u = { ...selected, waiterPanelActive: val };
              setSelected(u);
              setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
            }}
            style={{
              width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
              background: selected.waiterPanelActive ? "#4ade80" : "rgba(255,255,255,0.15)",
              transition: "background 0.2s", flexShrink: 0,
            }}
          >
            <div style={{
              width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
              left: selected.waiterPanelActive ? 23 : 3, transition: "left 0.2s",
              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
            }} />
          </button>
        </div>

        {/* Toggle bonificado */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: selected.billingExempt ? "rgba(255,214,0,0.05)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.billingExempt ? "rgba(255,214,0,0.3)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ flex: 1 }}>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.billingExempt ? "#FFD600" : "var(--adm-text)", margin: 0 }}>🎁 Plan bonificado</p>
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
              {selected.billingExempt
                ? "Sin cobro · Disfruta funciones del plan sin pagar"
                : "Pago normal — el dueño paga su plan via Flow"}
            </p>
          </div>
          <button
            onClick={async () => {
              const val = !selected.billingExempt;
              if (val && !confirm(`¿Marcar ${selected.name} como plan bonificado? No se le cobrará nada.`)) return;
              if (!val && !confirm(`¿Quitar el plan bonificado de ${selected.name}? Volverá al flujo normal de cobro.`)) return;
              const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ billingExempt: val }) });
              if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                alert(err.error || "Error al actualizar");
                return;
              }
              const u = { ...selected, billingExempt: val };
              setSelected(u);
              setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
            }}
            style={{
              width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
              background: selected.billingExempt ? "#FFD600" : "rgba(255,255,255,0.15)",
              transition: "background 0.2s", flexShrink: 0,
            }}
          >
            <div style={{
              width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
              left: selected.billingExempt ? 23 : 3, transition: "left 0.2s",
              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
            }} />
          </button>
        </div>

        {/* Toggle demo */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: selected.isDemo ? "rgba(127,191,220,0.05)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.isDemo ? "rgba(127,191,220,0.3)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ flex: 1 }}>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.isDemo ? "#7fbfdc" : "var(--adm-text)", margin: 0 }}>🧪 Local demo</p>
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
              {selected.isDemo
                ? "Este local se muestra como demo · Onboarding activado"
                : "Local normal — sin modo demo"}
            </p>
          </div>
          <button
            onClick={async () => {
              const val = !selected.isDemo;
              const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isDemo: val }) });
              if (!res.ok) { alert("Error al actualizar"); return; }
              const u = { ...selected, isDemo: val };
              setSelected(u);
              setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
            }}
            style={{
              width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
              background: selected.isDemo ? "#7fbfdc" : "rgba(255,255,255,0.15)",
              transition: "background 0.2s", flexShrink: 0,
            }}
          >
            <div style={{
              width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
              left: selected.isDemo ? 23 : 3, transition: "left 0.2s",
              boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
            }} />
          </button>
        </div>

        </>)}

        {/* Toggle Ecommerce (pilar nuevo) — super-admin only */}
        {isSuper && detailTab === "pilares" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: selected.ecommerceEnabled ? "rgba(167,139,250,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.ecommerceEnabled ? "rgba(167,139,250,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.ecommerceEnabled ? "#a78bfa" : "var(--adm-text)", margin: 0 }}>🚀 Ecommerce <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#a78bfa", background: "rgba(167,139,250,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>BETA</span></p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {selected.ecommerceEnabled
                  ? "Pilar activo · el menú Ecommerce aparece en el panel del local"
                  : "Tienda online tipo Servio con pago real y delivery — solo locales de prueba"}
              </p>
            </div>
            {selected.ecommerceEnabled && (
              <a
                href={`/ecommerce/${selected.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "7px 12px", marginRight: 10, background: "rgba(167,139,250,0.12)", border: "1px solid rgba(167,139,250,0.35)", borderRadius: 9, color: "#a78bfa", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0 }}
              >
                Abrir tienda ↗
              </a>
            )}
            <button
              onClick={async () => {
                const val = !selected.ecommerceEnabled;
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ecommerceEnabled: val }) });
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, ecommerceEnabled: val };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: selected.ecommerceEnabled ? "#a78bfa" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: selected.ecommerceEnabled ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
        )}

        {/* ═══ TAB: AVANZADO ═══ */}
        {/* Acciones de propiedad / riesgo */}
        {detailTab === "avanzado" && (
          <div className="adm-btn-row" style={{ display: "flex", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
            {!selected.ownerId && !selected.billingExempt && (
              <button
                onClick={() => {
                  setHandoffEmail(selected.owner?.email || "");
                  setHandoffName(selected.owner?.name || "");
                  setHandoffWhatsapp("");
                  const currentPlan = (selected.plan === "GOLD" || selected.plan === "PREMIUM" || selected.plan === "FREE") ? selected.plan : "PREMIUM";
                  setHandoffPlan(currentPlan as "FREE" | "GOLD" | "PREMIUM");
                  setHandoffError(null);
                  setHandoffResult(null);
                  setHandoffOpen(true);
                }}
                style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(74,222,128,0.12)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 10, color: "#4ade80", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}
              >
                🤝 Entregar al dueño
              </button>
            )}
            {selected.plan === "PREMIUM" && !(selected as any).billingExempt && (
              <button
                onClick={async () => {
                  if (!confirm(`¿Pasar "${selected.name}" a plan FREE?\n\nEl dueño verá el plan Gratis al entrar al panel y podrá activar el trial Gold/Premium cuando quiera.`)) return;
                  const res = await fetch(`/api/admin/locales/${selected.id}`, {
                    method: "PUT", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ plan: "FREE" }),
                  });
                  if (res.ok) {
                    const updated = { ...selected, plan: "FREE" };
                    setSelected(updated);
                    setRestaurants((prev) => prev.map((x) => x.id === selected.id ? updated : x));
                  } else {
                    const d = await res.json().catch(() => ({}));
                    alert(d.error || "Error");
                  }
                }}
                style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 10, color: "#4ade80", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}
              >
                ✅ Entregar al dueño (FREE)
              </button>
            )}
            <button onClick={() => deleteRestaurant(selected)} style={{ flex: 1, minWidth: "45%", padding: "10px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 10, color: "#ef4444", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}>
              🗑 Eliminar local
            </button>
          </div>
        )}

        {/* Eliminar todos los pedidos del ecommerce — super-admin only */}
        {isSuper && detailTab === "avanzado" && (
          <button
            onClick={async () => {
              if (!confirm(`¿Eliminar TODOS los pedidos del ecommerce de "${selected.name}"?\n\nSe borrarán de forma permanente. Esta acción no se puede deshacer.`)) return;
              const res = await fetch(`/api/admin/locales/${selected.id}/ecommerce-orders`, { method: "DELETE" });
              const d = await res.json().catch(() => ({}));
              if (!res.ok) { alert(d.error || "Error al eliminar los pedidos"); return; }
              alert(`Se eliminaron ${d.deleted ?? 0} pedido(s) del ecommerce de "${selected.name}".`);
            }}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, padding: "9px 14px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.4)", borderRadius: 10, color: "#ef4444", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: "pointer" }}
          >
            🗑 Eliminar pedidos del ecommerce
          </button>
        )}

        {/* ═══ TAB: MARCA Y SUCURSALES ═══ */}
        {isSuper && detailTab === "marca" && (
          <>
            <BrandBranchesBox
              restaurant={selected}
              onOpenBranch={(bid) => { const r = restaurants.find(x => x.id === bid); if (r) setSelected(r); }}
            />
            {/* Agregar sucursal (feature de pago) — super-admin only */}
            <AddBranchBox restaurant={selected} />
          </>
        )}

        {/* Toggle Centro de pedidos (pilar de despacho/operación) — super-admin only */}
        {isSuper && detailTab === "pilares" && (
          <div style={{ padding: "14px 16px", background: selected.centroPedidosEnabled ? "rgba(251,146,60,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.centroPedidosEnabled ? "rgba(251,146,60,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.centroPedidosEnabled ? "#fb923c" : "var(--adm-text)", margin: 0 }}>📋 Centro de pedidos <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#fb923c", background: "rgba(251,146,60,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>BETA</span></p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {selected.centroPedidosEnabled
                  ? "Pilar activo · el menú Centro de pedidos aparece en el panel del local"
                  : "Ingesta y gestión de pedidos del POS (Toteat) por etapa"}
              </p>
            </div>
            <button
              onClick={async () => {
                const val = !selected.centroPedidosEnabled;
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ centroPedidosEnabled: val }) });
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, centroPedidosEnabled: val };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: selected.centroPedidosEnabled ? "#fb923c" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: selected.centroPedidosEnabled ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
          </div>
        )}

        {/* Toggle POS / Punto de venta (pilar de caja) — super-admin only */}
        {isSuper && detailTab === "pilares" && (
          <div style={{ padding: "14px 16px", background: selected.posEnabled ? "rgba(59,130,246,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.posEnabled ? "rgba(59,130,246,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.posEnabled ? "#3b82f6" : "var(--adm-text)", margin: 0 }}>🧾 Punto de venta (POS) <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#3b82f6", background: "rgba(59,130,246,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>BETA</span></p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {selected.posEnabled
                  ? "Pilar activo · el acceso al POS aparece en el panel del local"
                  : "Caja en mostrador: mesas, retiros, delivery y cobro"}
              </p>
            </div>
            <button
              onClick={async () => {
                const val = !selected.posEnabled;
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ posEnabled: val }) });
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, posEnabled: val };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: selected.posEnabled ? "#3b82f6" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: selected.posEnabled ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
          </div>
        )}

        {/* Configuración del POS: features que el local puede NO usar aunque tenga
            el POS encendido (Mesas, Arqueo de caja, Cobros). Solo si el POS está activo. */}
        {isSuper && detailTab === "pilares" && selected.posEnabled && (
          <PosFeaturesSection restaurantId={selected.id} />
        )}

        {/* Toggle Módulo APP (panel: Resumen + Notificaciones) — super-admin only. Solo locales con app móvil. */}
        {isSuper && detailTab === "pilares" && (
          <div style={{ padding: "14px 16px", background: selected.appEnabled ? "rgba(99,102,241,0.08)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.appEnabled ? "rgba(99,102,241,0.4)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.appEnabled ? "#818cf8" : "var(--adm-text)", margin: 0 }}>📱 APP <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#818cf8", background: "rgba(99,102,241,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>BETA</span></p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {selected.appEnabled
                  ? "Módulo activo · menú APP (Resumen de KPIs + Notificaciones) en el panel del local"
                  : "Solo para locales con app móvil: KPIs de la app y envío de notificaciones push"}
              </p>
            </div>
            <button
              onClick={async () => {
                const val = !selected.appEnabled;
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appEnabled: val }) });
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, appEnabled: val };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: selected.appEnabled ? "#6366f1" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: selected.appEnabled ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
          </div>
        )}

        {/* Boletas SII vía SharkPOS (modo plataforma) — super-admin only */}
        {isSuper && detailTab === "pilares" && (
          <SharkposCard
            selected={selected}
            onUpdate={(patch) => {
              const u = { ...selected, ...patch };
              setSelected(u);
              setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
            }}
          />
        )}

        {/* Toggle "Pedidos Online" en el sidebar (legacy) — super-admin only. Default: visible. */}
        {isSuper && detailTab === "pilares" && (() => {
          const visible = !selected.orderingNavHidden;
          return (
          <div style={{ padding: "14px 16px", background: visible ? "rgba(99,102,241,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${visible ? "rgba(99,102,241,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: visible ? "#818cf8" : "var(--adm-text)", margin: 0 }}>🛒 Pedidos por WhatsApp (menú)</p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {visible
                  ? "Visible en el sidebar del local (módulo legacy pedir-online)"
                  : "Oculto del sidebar del local"}
              </p>
            </div>
            <button
              onClick={async () => {
                const val = !selected.orderingNavHidden; // true = ocultar
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderingNavHidden: val }) });
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, orderingNavHidden: val };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: visible ? "#6366f1" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: visible ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
          </div>
          );
        })()}

        {/* Toggle Bodega (pilar de inventario) — super-admin only */}
        {isSuper && detailTab === "pilares" && (
          <div style={{ padding: "14px 16px", background: selected.bodegaEnabled ? "rgba(45,212,191,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${selected.bodegaEnabled ? "rgba(45,212,191,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: selected.bodegaEnabled ? "#2dd4bf" : "var(--adm-text)", margin: 0 }}>📦 Bodega <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#2dd4bf", background: "rgba(45,212,191,0.18)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>BETA</span></p>
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
                {selected.bodegaEnabled
                  ? "Pilar activo · el menú Bodega aparece en el panel del local"
                  : "Gestión de inventario e insumos — solo locales de prueba"}
              </p>
            </div>
            <button
              onClick={async () => {
                const val = !selected.bodegaEnabled;
                const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bodegaEnabled: val }) });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) { alert("Error al actualizar"); return; }
                const u = { ...selected, bodegaEnabled: val, bodegaId: data?.bodegaId ?? selected.bodegaId ?? null };
                setSelected(u);
                setRestaurants(prev => prev.map(x => x.id === selected.id ? u : x));
              }}
              style={{
                width: 48, height: 28, borderRadius: 14, border: "none", cursor: "pointer", position: "relative",
                background: selected.bodegaEnabled ? "#2dd4bf" : "rgba(255,255,255,0.15)",
                transition: "background 0.2s", flexShrink: 0,
              }}
            >
              <div style={{
                width: 22, height: 22, borderRadius: "50%", background: "white", position: "absolute", top: 3,
                left: selected.bodegaEnabled ? 23 : 3, transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
              }} />
            </button>
          </div>
          {selected.bodegaEnabled && (() => {
            const others = restaurants.filter(r => r.id !== selected.id);
            const sharedWith = selected.bodegaId ? others.find(s => s.bodegaId === selected.bodegaId) : undefined;
            const q = bodegaSearch.trim().toLowerCase();
            const matches = q
              ? others.filter(r => r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) || (r.ecommerceStoreConfig?.branchName || "").toLowerCase().includes(q) || (r.owner?.email || "").toLowerCase().includes(q)).slice(0, 8)
              : [];
            const share = async (targetId: string | null) => {
              const res = await fetch(`/api/admin/locales/${selected.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bodegaShareWith: targetId }) });
              const data = await res.json();
              if (!res.ok) { alert(data?.error || "Error al asignar la bodega"); return; }
              const newBodegaId = data.bodegaId ?? null;
              const u = { ...selected, bodegaId: newBodegaId };
              setSelected(u);
              setBodegaSearch("");
              setRestaurants(prev => prev.map(x => {
                if (x.id === selected.id) return u;
                if (targetId && x.id === targetId) return { ...x, bodegaId: newBodegaId };
                return x;
              }));
            };
            return (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(45,212,191,0.2)" }}>
                <p style={{ fontFamily: F, fontSize: "0.7rem", fontWeight: 600, color: "var(--adm-text2)", margin: "0 0 6px" }}>Inventario / bodega compartida</p>
                {sharedWith ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: "rgba(45,212,191,0.08)", border: "1px solid rgba(45,212,191,0.3)", borderRadius: 8, padding: "8px 10px" }}>
                    <span style={{ fontFamily: F, fontSize: "0.78rem", color: "#2dd4bf" }}>
                      Comparte bodega con <strong>{sharedWith.name}</strong> — stock único (compras/conteos/mermas afectan el mismo inventario).
                    </span>
                    <button onClick={() => share(null)} style={{ flexShrink: 0, padding: "5px 10px", borderRadius: 7, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>Separar</button>
                  </div>
                ) : (
                  <>
                    <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "0 0 6px", lineHeight: 1.4 }}>
                      Bodega propia. Para compartir stock con otro local, búscalo por nombre o correo del dueño (puede ser de otro dueño):
                    </p>
                    <input
                      value={bodegaSearch}
                      onChange={(e) => setBodegaSearch(e.target.value)}
                      placeholder="Buscar local para compartir bodega…"
                      style={{ width: "100%", padding: "8px 10px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.8rem", outline: "none", boxSizing: "border-box" }}
                    />
                    {q && matches.length > 0 && (
                      <div style={{ marginTop: 6, border: "1px solid var(--adm-card-border)", borderRadius: 8, overflow: "hidden" }}>
                        {matches.map(s => (
                          <button key={s.id} onClick={() => share(s.id)} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", width: "100%", textAlign: "left", padding: "7px 10px", background: "transparent", border: "none", borderBottom: "1px solid var(--adm-card-border)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.78rem", cursor: "pointer" }}>
                            <span style={{ fontWeight: 600 }}>{s.name}{s.ecommerceStoreConfig?.branchName ? ` — ${s.ecommerceStoreConfig.branchName}` : ""}{s.bodegaId ? " · tiene bodega" : ""}</span>
                            <span style={{ fontSize: "0.66rem", color: "var(--adm-text3)" }}>/{s.slug} · {s.owner?.email || "sin dueño"}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {q && matches.length === 0 && (
                      <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Sin resultados para “{bodegaSearch}”.</p>
                    )}
                  </>
                )}
              </div>
            );
          })()}
        </div>
        )}

        {/* Credenciales Ecommerce (pasarelas + couriers) — super-admin only, cuando el pilar está activo */}
        {isSuper && selected.ecommerceEnabled && detailTab === "credenciales" && (
          <EcommerceSection
            restaurant={selected}
            onUpdate={(patch) => { const updated = { ...selected, ...patch }; setSelected(updated); setRestaurants((prev) => prev.map((x) => x.id === selected.id ? updated : x)); }}
          />
        )}

      </div>
      {qrModalOpen && <QRGeneratorModal restaurant={selected} onClose={() => setQrModalOpen(false)} />}

      {handoffOpen && selected && (
        <div onClick={() => !handoffSubmitting && setHandoffOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: 28, boxShadow: "var(--adm-card-shadow)", maxWidth: 460, width: "100%", maxHeight: "90vh", overflowY: "auto" }}>
            {!handoffResult ? (
              <>
                <h2 style={{ fontFamily: F, fontSize: "1.1rem", color: "#4ade80", margin: "0 0 6px" }}>🤝 Entregar al dueño</h2>
                <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "0 0 18px", lineHeight: 1.5 }}>
                  Crea cuenta para el dueño de <strong style={{ color: "var(--adm-text)" }}>{selected.name}</strong> y le manda email con sus credenciales y enlaces.
                </p>

                {handoffError && (
                  <div style={{ background: "rgba(255,100,100,0.1)", border: "1px solid rgba(255,100,100,0.3)", borderRadius: 8, padding: "10px 12px", marginBottom: 14 }}>
                    <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#ff6b6b", margin: 0 }}>{handoffError}</p>
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 18 }}>
                  <div>
                    <label style={{ display: "block", fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Plan que escogió el dueño *</label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                      {(["FREE", "GOLD", "PREMIUM"] as const).map((p) => {
                        const selected = handoffPlan === p;
                        const colors = p === "PREMIUM"
                          ? { bg: selected ? "rgba(124,58,237,0.18)" : "rgba(255,255,255,0.04)", border: selected ? "rgba(124,58,237,0.6)" : "var(--adm-card-border)", text: selected ? "#c4b5fd" : "var(--adm-text3)" }
                          : p === "GOLD"
                            ? { bg: selected ? "rgba(244,166,35,0.18)" : "rgba(255,255,255,0.04)", border: selected ? "rgba(244,166,35,0.6)" : "var(--adm-card-border)", text: selected ? "#F4A623" : "var(--adm-text3)" }
                            : { bg: selected ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.04)", border: selected ? "rgba(255,255,255,0.4)" : "var(--adm-card-border)", text: selected ? "var(--adm-text)" : "var(--adm-text3)" };
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setHandoffPlan(p)}
                            style={{
                              padding: "10px 8px", background: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 8,
                              color: colors.text, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: "pointer",
                              transition: "all 0.15s",
                            }}
                          >
                            {p === "PREMIUM" ? "💎 Premium" : p === "GOLD" ? "⭐ Gold" : "Gratis"}
                          </button>
                        );
                      })}
                    </div>
                    <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", margin: "6px 0 0", lineHeight: 1.4 }}>
                      {handoffPlan === "FREE"
                        ? "Sin trial. Email simple sin urgencia."
                        : `Activa 7 días gratis. Email con instrucciones para inscribir tarjeta antes de que venza.`}
                    </p>
                  </div>
                  <div>
                    <label style={{ display: "block", fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>Email del dueño *</label>
                    <input value={handoffEmail} onChange={(e) => setHandoffEmail(e.target.value)} type="email" placeholder="dueno@restaurante.cl" style={{ width: "100%", padding: "10px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.85rem", outline: "none", boxSizing: "border-box" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>Nombre *</label>
                    <input value={handoffName} onChange={(e) => setHandoffName(e.target.value)} placeholder="Juan Pérez" style={{ width: "100%", padding: "10px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontSize: "0.85rem", outline: "none", boxSizing: "border-box" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>WhatsApp (opcional)</label>
                    <input value={handoffWhatsapp} onChange={(e) => setHandoffWhatsapp(e.target.value)} placeholder="+56 9 1234 5678" style={{ width: "100%", padding: "10px 12px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontSize: "0.85rem", outline: "none", boxSizing: "border-box" }} />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10 }}>
                  <button onClick={() => setHandoffOpen(false)} disabled={handoffSubmitting} style={{ flex: 1, padding: "11px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer" }}>
                    Cancelar
                  </button>
                  <button
                    disabled={handoffSubmitting || !handoffEmail || !handoffName}
                    onClick={async () => {
                      setHandoffSubmitting(true);
                      setHandoffError(null);
                      try {
                        const res = await fetch(`/api/admin/locales/${selected.id}/handoff`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ email: handoffEmail, name: handoffName, whatsapp: handoffWhatsapp || undefined, plan: handoffPlan }),
                        });
                        const data = await res.json();
                        if (!res.ok) {
                          setHandoffError(data.error || "Error al entregar");
                          setHandoffSubmitting(false);
                          return;
                        }
                        setHandoffResult(data);
                        // Refresh local data
                        const updated = { ...selected, ownerId: data.ownerId, plan: data.plan, subscriptionStatus: data.isPaidPlan ? "TRIALING" : "NONE", trialEndsAt: data.trialEndsAt };
                        setSelected(updated);
                        setRestaurants(prev => prev.map(r => r.id === selected.id ? updated : r));
                      } catch (e: any) {
                        setHandoffError(e?.message || "Error de conexión");
                      }
                      setHandoffSubmitting(false);
                    }}
                    style={{ flex: 2, padding: "11px", background: handoffSubmitting ? "#666" : "#4ade80", border: "none", borderRadius: 8, color: "#0a0a0a", fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: handoffSubmitting ? "wait" : "pointer" }}
                  >
                    {handoffSubmitting ? "Entregando..." : "🤝 Entregar y empezar trial"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 style={{ fontFamily: F, fontSize: "1.1rem", color: "#4ade80", margin: "0 0 18px", textAlign: "center" }}>✓ Local entregado</h2>
                <div style={{ background: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.25)", borderRadius: 12, padding: 14, marginBottom: 14 }}>
                  <p style={{ fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text)", margin: "0 0 6px" }}>
                    {handoffResult.isPaidPlan
                      ? `Trial activo · ${handoffResult.plan === "PREMIUM" ? "Premium" : "Gold"}`
                      : "Plan Gratis activado"}
                  </p>
                  {handoffResult.isPaidPlan && handoffResult.trialEndsAt && (
                    <p style={{ fontFamily: F, fontSize: "0.74rem", color: "var(--adm-text2)", margin: 0 }}>
                      Vence: {new Date(handoffResult.trialEndsAt).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}
                    </p>
                  )}
                  {!handoffResult.isPaidPlan && (
                    <p style={{ fontFamily: F, fontSize: "0.74rem", color: "var(--adm-text2)", margin: 0 }}>
                      Sin trial. El dueño puede subir de plan cuando quiera desde su panel.
                    </p>
                  )}
                </div>
                {handoffResult.passwordGenerated && (
                  <div style={{ background: "rgba(255,214,0,0.06)", border: "1px solid rgba(255,214,0,0.2)", borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <p style={{ fontFamily: F, fontSize: "0.7rem", color: "#FFD600", margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.5px" }}>Contraseña generada</p>
                    <p style={{ fontFamily: "monospace", fontSize: "0.92rem", color: "var(--adm-text)", margin: 0, wordBreak: "break-all" }}>{handoffResult.passwordGenerated}</p>
                    <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", margin: "8px 0 0" }}>Se la enviamos por email. Cópiala por si acaso.</p>
                  </div>
                )}
                <div style={{ background: handoffResult.emailSent ? "rgba(74,222,128,0.06)" : "rgba(255,100,100,0.08)", border: `1px solid ${handoffResult.emailSent ? "rgba(74,222,128,0.2)" : "rgba(255,100,100,0.25)"}`, borderRadius: 8, padding: "10px 12px", marginBottom: 18 }}>
                  <p style={{ fontFamily: F, fontSize: "0.78rem", color: handoffResult.emailSent ? "#4ade80" : "#ff6b6b", margin: 0 }}>
                    {handoffResult.emailSent ? "📧 Email enviado al dueño" : `⚠ El email falló: ${handoffResult.emailError}. Mándale las credenciales tú.`}
                  </p>
                </div>
                <button onClick={() => { setHandoffOpen(false); setHandoffResult(null); }} style={{ width: "100%", padding: "11px", background: "#F4A623", border: "none", borderRadius: 8, color: "#0a0a0a", fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: "pointer" }}>
                  Listo
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div style={{ maxWidth: 800 }}>
      <h1 style={{ fontFamily: F, fontSize: "1.4rem", color: "#F4A623", marginBottom: 20 }}>Locales ({filtered.length})</h1>

      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <input
          placeholder="Buscar local..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 0, padding: "10px 14px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }}
        />
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {(["todos", "activos", "inactivos", "sin_owner"] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: "8px 14px", borderRadius: 8, border: "none", cursor: "pointer",
              fontFamily: F, fontSize: "0.75rem", fontWeight: 600,
              background: filter === f ? "#F4A623" : "rgba(255,255,255,0.05)",
              color: filter === f ? "#0a0a0a" : "var(--adm-text3)",
            }}>
              {f === "sin_owner" ? "Sin owner" : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk mode toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <button onClick={() => { setBulkMode(!bulkMode); setBulkSelected(new Set()); }} style={{
          padding: "7px 14px", borderRadius: 8, border: "none", cursor: "pointer",
          fontFamily: F, fontSize: "0.75rem", fontWeight: 600,
          background: bulkMode ? "rgba(239,68,68,0.12)" : "rgba(255,255,255,0.05)",
          color: bulkMode ? "#ef4444" : "var(--adm-text3)",
        }}>
          {bulkMode ? "Cancelar selección" : "Seleccionar"}
        </button>
        {bulkMode && (
          <>
            <button onClick={toggleBulkAll} style={{
              padding: "7px 14px", borderRadius: 8, border: "none", cursor: "pointer",
              fontFamily: F, fontSize: "0.75rem", fontWeight: 600,
              background: "rgba(255,255,255,0.05)", color: "var(--adm-text2)",
            }}>
              {bulkSelected.size === filtered.length ? "Deseleccionar todos" : "Seleccionar todos"}
            </button>
            {bulkSelected.size > 0 && (
              <button onClick={bulkDelete} disabled={bulkDeleting} style={{
                padding: "7px 14px", borderRadius: 8, border: "none", cursor: bulkDeleting ? "wait" : "pointer",
                fontFamily: F, fontSize: "0.75rem", fontWeight: 700,
                background: "rgba(239,68,68,0.15)", color: "#ef4444",
              }}>
                {bulkDeleting ? "Eliminando..." : `Eliminar ${bulkSelected.size} local(es)`}
              </button>
            )}
          </>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {filtered.map(r => (
          <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 0 }}>
            {bulkMode && (
              <button
                onClick={() => toggleBulkItem(r.id)}
                style={{
                  width: 36, height: 36, borderRadius: 8, border: "none", cursor: "pointer",
                  background: bulkSelected.has(r.id) ? "rgba(239,68,68,0.15)" : "rgba(255,255,255,0.04)",
                  color: bulkSelected.has(r.id) ? "#ef4444" : "var(--adm-text3)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "1rem", flexShrink: 0, marginRight: 6,
                  transition: "all 0.15s",
                }}
              >
                {bulkSelected.has(r.id) ? "✓" : "○"}
              </button>
            )}
            <button onClick={() => !bulkMode && setSelected(r)} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "14px 16px",
              background: bulkMode && bulkSelected.has(r.id) ? "rgba(239,68,68,0.04)" : "var(--adm-card)",
              border: `1px solid ${bulkMode && bulkSelected.has(r.id) ? "rgba(239,68,68,0.2)" : "var(--adm-card-border)"}`,
              borderRadius: 12, cursor: bulkMode ? "default" : "pointer",
              width: "100%", textAlign: "left", transition: "border-color 0.2s",
            }}
              onMouseOver={e => !bulkMode && (e.currentTarget.style.borderColor = "rgba(244,166,35,0.3)")}
              onMouseOut={e => (e.currentTarget.style.borderColor = bulkMode && bulkSelected.has(r.id) ? "rgba(239,68,68,0.2)" : "var(--adm-card-border)")}
            >
              {r.logoUrl ? (
                <img src={r.logoUrl} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
              ) : (
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: "rgba(244,166,35,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: "#F4A623", flexShrink: 0 }}>{r.name.charAt(0)}</div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <p style={{ fontFamily: F, fontSize: "0.92rem", color: "var(--adm-text)", fontWeight: 600, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</p>
                  {r.ecommerceStoreConfig?.branchName && <span style={{ fontSize: "0.58rem", padding: "1px 6px", borderRadius: 4, background: "rgba(74,222,128,0.12)", color: "#4ade80", fontFamily: F, fontWeight: 700, flexShrink: 0 }}>🏷️ {r.ecommerceStoreConfig.branchName}</span>}
                  {r.isDemo && <span style={{ fontSize: "0.58rem", padding: "1px 5px", borderRadius: 4, background: "rgba(127,191,220,0.12)", color: "#7fbfdc", fontFamily: F, fontWeight: 600 }}>DEMO</span>}
                </div>
                <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0 }}>/{r.slug} · {r._count.dishes} platos · {r._count.sessions} sesiones</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <span style={{ fontFamily: F, fontSize: "0.6rem", fontWeight: 600, padding: "2px 6px", borderRadius: 4,
                  background: r.plan === "PREMIUM" ? "rgba(124,58,237,0.15)" : r.plan === "GOLD" ? "rgba(244,166,35,0.15)" : "rgba(255,255,255,0.06)",
                  color: r.plan === "PREMIUM" ? "#c084fc" : r.plan === "GOLD" ? "#F4A623" : "var(--adm-text3)",
                }}>
                  {r.plan === "PREMIUM" ? "Premium" : r.plan === "GOLD" ? "Gold" : "Free"}
                </span>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: r.isActive ? "#4ade80" : "#ff6b6b" }} />
              </div>
            </button>
          </div>
        ))}
        {filtered.length === 0 && (
          <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text3)", textAlign: "center", padding: 40 }}>No hay locales que coincidan</p>
        )}
      </div>
    </div>
  );
}

function ToteatSection({ restaurant, onUpdate }: { restaurant: Restaurant; onUpdate: (patch: Partial<Restaurant>) => void }) {
  const isConfigured = !!(restaurant.toteatRestaurantId && restaurant.toteatLocalId !== null && restaurant.toteatUserId !== null && restaurant.toteatApiToken);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [xir, setXir] = useState(restaurant.toteatRestaurantId || "");
  const [xil, setXil] = useState(restaurant.toteatLocalId !== null ? String(restaurant.toteatLocalId) : "");
  const [xiu, setXiu] = useState(restaurant.toteatUserId !== null ? String(restaurant.toteatUserId) : "");
  const [token, setToken] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const hasWebhook = !!restaurant.toteatWebhookSecret;
  const WEBHOOK_URL = "https://quierocomer.com/api/ecommerce/toteat/webhook";
  const copyTo = async (text: string, which: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(null), 1300); } catch { /* noop */ }
  };

  useEffect(() => {
    setXir(restaurant.toteatRestaurantId || "");
    setXil(restaurant.toteatLocalId !== null ? String(restaurant.toteatLocalId) : "");
    setXiu(restaurant.toteatUserId !== null ? String(restaurant.toteatUserId) : "");
    setToken("");
    setEditing(false);
    setMsg(null);
    setShowSecret(false);
    setCopied(null);
  }, [restaurant.id]);

  const save = async () => {
    setBusy(true); setMsg(null);
    const payload: any = {
      toteatRestaurantId: xir.trim() || null,
      toteatLocalId: xil.trim() || null,
      toteatUserId: xiu.trim() || null,
    };
    // Only send token if user actually typed something — empty input means "leave existing token"
    if (token.trim()) payload.toteatApiToken = token.trim();
    try {
      const res = await fetch(`/api/admin/locales/${restaurant.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { setMsg({ type: "err", text: data.error || "Error al guardar" }); setBusy(false); return; }
      onUpdate({
        toteatRestaurantId: payload.toteatRestaurantId,
        toteatLocalId: payload.toteatLocalId === null ? null : Number(payload.toteatLocalId),
        toteatUserId: payload.toteatUserId === null ? null : Number(payload.toteatUserId),
        ...(token.trim() && { toteatApiToken: token.trim() }),
      });
      setMsg({ type: "ok", text: "Configuración guardada" });
      setEditing(false);
      setToken("");
    } catch {
      setMsg({ type: "err", text: "Error de conexión" });
    }
    setBusy(false);
  };

  const disconnect = async () => {
    if (!confirm("¿Desconectar este local de Toteat? Las ventas cacheadas se mantienen pero no se sincronizarán nuevas hasta que reconfigures.")) return;
    setBusy(true);
    try {
      await fetch(`/api/admin/locales/${restaurant.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ toteatRestaurantId: null, toteatLocalId: null, toteatUserId: null, toteatApiToken: null }) });
      onUpdate({ toteatRestaurantId: null, toteatLocalId: null, toteatUserId: null, toteatApiToken: null });
      setXir(""); setXil(""); setXiu(""); setToken("");
      setMsg({ type: "ok", text: "Integración desconectada" });
      setEditing(false);
    } catch { setMsg({ type: "err", text: "Error" }); }
    setBusy(false);
  };

  const triggerSync = async () => {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/admin/toteat/sync-now", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: restaurant.id, days: 7, force: true }) });
      const data = await res.json();
      if (!res.ok) { setMsg({ type: "err", text: data.error || "Error al sincronizar" }); }
      else if (data.skipped) { setMsg({ type: "ok", text: `Sincronización debounced — última corrida hace pocos minutos` }); }
      else { setMsg({ type: "ok", text: `Sincronización OK · ${data.upserted} ventas actualizadas` }); }
    } catch { setMsg({ type: "err", text: "Error" }); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 16, padding: "14px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--adm-card-border)", borderRadius: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <div>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>
            🔌 Integración Toteat {isConfigured ? <span style={{ color: "#4ade80", fontSize: "0.7rem", marginLeft: 6 }}>● Conectado</span> : <span style={{ color: "var(--adm-text3)", fontSize: "0.7rem", marginLeft: 6 }}>○ Sin configurar</span>}{hasWebhook && <span style={{ color: "#60a5fa", fontSize: "0.7rem", marginLeft: 6 }}>● Webhook de ingesta</span>}
          </p>
          {isConfigured && (
            <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>
              {restaurant.toteatLastSyncAt ? `Última sincronización: ${new Date(restaurant.toteatLastSyncAt).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Sin sincronizar aún"}
            </p>
          )}
        </div>
        <span style={{ color: "var(--adm-text3)", fontSize: "0.8rem" }}>{open ? "▲" : "▼"}</span>
      </div>

      {open && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 10 }}>
          {hasWebhook && (() => {
            const codeStyle = { flex: 1, minWidth: 0, fontFamily: "monospace", fontSize: "0.68rem", color: "var(--adm-text2)", background: "var(--adm-select-bg)", padding: "6px 8px", borderRadius: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const };
            const btnStyle = { flexShrink: 0, padding: "6px 10px", borderRadius: 6, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.68rem", fontWeight: 600, cursor: "pointer" };
            const secret = restaurant.toteatWebhookSecret || "";
            const maskedSecret = secret.length > 6 ? `${"•".repeat(Math.max(4, secret.length - 4))}${secret.slice(-4)}` : "••••";
            return (
              <div style={{ padding: "10px 12px", background: "rgba(96,165,250,0.05)", border: "1px solid rgba(96,165,250,0.25)", borderRadius: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <p style={{ fontFamily: F, fontSize: "0.76rem", fontWeight: 700, color: "#cfe3ff", margin: 0 }}>🔑 Webhook de ingesta de pedidos</p>
                  <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>Toteat (o la fuente externa) postea los pedidos a esta URL y autentica con el token. Resuelve el local por el token (es único).</p>
                </div>
                <div>
                  <span style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)" }}>URL del webhook</span>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 3 }}>
                    <code style={codeStyle}>{WEBHOOK_URL}</code>
                    <button onClick={() => copyTo(WEBHOOK_URL, "url")} style={btnStyle}>{copied === "url" ? "✓" : "Copiar"}</button>
                  </div>
                </div>
                <div>
                  <span style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)" }}>Token (header <code>x-webhook-token</code> / <code>Authorization</code> / <code>?token=</code>)</span>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 3 }}>
                    <code style={codeStyle}>{showSecret ? secret : maskedSecret}</code>
                    <button onClick={() => setShowSecret((v) => !v)} style={btnStyle}>{showSecret ? "Ocultar" : "Mostrar"}</button>
                    <button onClick={() => copyTo(secret, "token")} style={btnStyle}>{copied === "token" ? "✓" : "Copiar"}</button>
                  </div>
                </div>
                <p style={{ fontFamily: F, fontSize: "0.62rem", color: "#f59e0b", margin: 0, lineHeight: 1.4 }}>⚠️ No cambies ni borres este token si una fuente externa ya inyecta pedidos con él (p. ej. Hand Roll): se cortaría la entrada de pedidos. El borrado está en Pilares → Boletas SII → "Cortar Toteat".</p>
              </div>
            );
          })()}
          {!editing && isConfigured ? (
            <div style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text2)" }}>
              <p style={{ margin: 0 }}><span style={{ color: "var(--adm-text3)" }}>Restaurant ID (xir):</span> {restaurant.toteatRestaurantId}</p>
              <p style={{ margin: "4px 0 0" }}><span style={{ color: "var(--adm-text3)" }}>Local ID (xil):</span> {restaurant.toteatLocalId}</p>
              <p style={{ margin: "4px 0 0" }}><span style={{ color: "var(--adm-text3)" }}>User ID (xiu):</span> {restaurant.toteatUserId}</p>
              <p style={{ margin: "4px 0 0" }}><span style={{ color: "var(--adm-text3)" }}>Token:</span> ••••••••{restaurant.toteatApiToken?.slice(-4)}</p>
            </div>
          ) : !editing && !isConfigured ? (
            <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: 0 }}>Este local todavía no tiene integración con Toteat. Configura las credenciales para activar el cruce de vistas vs ventas, dashboard live y badges en tiempo real.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Input label="Restaurant ID (xir)" value={xir} onChange={setXir} placeholder="1028812002756304" />
              <Input label="Local ID (xil)" value={xil} onChange={setXil} placeholder="1" type="number" />
              <Input label="User ID API (xiu)" value={xiu} onChange={setXiu} placeholder="1002" type="number" />
              <Input label="Token (xapitoken)" value={token} onChange={setToken} placeholder={isConfigured ? "Dejar vacío para mantener el actual" : "CoN2rv5sTcYAdks..."} type="password" />
            </div>
          )}

          {msg && (
            <p style={{ fontFamily: F, fontSize: "0.74rem", margin: 0, color: msg.type === "ok" ? "#4ade80" : "#ef4444" }}>
              {msg.type === "ok" ? "✓ " : "✗ "}{msg.text}
            </p>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {editing ? (
              <>
                <button onClick={save} disabled={busy} style={{ padding: "8px 14px", background: "#F4A623", color: "#000", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
                  {busy ? "Guardando..." : "Guardar"}
                </button>
                <button onClick={() => { setEditing(false); setMsg(null); }} disabled={busy} style={{ padding: "8px 14px", background: "transparent", color: "var(--adm-text3)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", cursor: "pointer" }}>
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)} disabled={busy} style={{ padding: "8px 14px", background: "rgba(244,166,35,0.1)", color: "#F4A623", border: "1px solid rgba(244,166,35,0.2)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                  {isConfigured ? "Editar credenciales" : "Configurar"}
                </button>
                {isConfigured && (
                  <>
                    <button onClick={triggerSync} disabled={busy} style={{ padding: "8px 14px", background: "rgba(74,222,128,0.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 600, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
                      {busy ? "Sincronizando..." : "Sincronizar ahora"}
                    </button>
                    <button onClick={disconnect} disabled={busy} style={{ padding: "8px 14px", background: "transparent", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                      Desconectar
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Input({ label, value, onChange, placeholder, type = "text" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ padding: "8px 10px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 6, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.78rem", outline: "none" }}
      />
    </label>
  );
}

function EnvSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: "8px 10px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 6, color: "var(--adm-text)", fontFamily: F, fontSize: "0.78rem", outline: "none" }}
      >
        {options.map((o) => <option key={o.value} value={o.value} style={{ background: "var(--adm-card)" }}>{o.label}</option>)}
      </select>
    </label>
  );
}

function IntegrationGroup({ title, sub, ok, children }: { title: string; sub: string; ok: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ background: "rgba(255,255,255,0.02)", border: `1px solid ${open ? "var(--adm-card-border)" : "var(--adm-card-border)"}`, borderRadius: 10, overflow: "hidden" }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "11px 14px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span style={{ fontSize: "0.7rem", color: "var(--adm-text3)", transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s", flexShrink: 0 }}>▶</span>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>{title}</p>
            <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "1px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</p>
          </div>
        </div>
        <span style={{ fontFamily: F, fontSize: "0.66rem", fontWeight: 700, color: ok ? "#4ade80" : "var(--adm-text3)", flexShrink: 0 }}>{ok ? "● Configurada" : "○ Sin configurar"}</span>
      </button>
      {open && <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "0 14px 14px" }}>{children}</div>}
    </div>
  );
}

function EcommerceSection({ restaurant, onUpdate }: { restaurant: Restaurant; onUpdate: (patch: Partial<Restaurant>) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Webpay (Transbank)
  const [wpEnv, setWpEnv] = useState("integration");
  const [wpCode, setWpCode] = useState("");
  const [wpKey, setWpKey] = useState("");
  // Flow.cl
  const [flEnv, setFlEnv] = useState("sandbox");
  const [flKey, setFlKey] = useState("");
  const [flSecret, setFlSecret] = useState("");
  // MercadoPago
  const [mpEnv, setMpEnv] = useState("sandbox");
  const [mpToken, setMpToken] = useState("");
  const [mpPublic, setMpPublic] = useState("");
  // TUU (Haulmer) Pago Online
  const [tuuEnv, setTuuEnv] = useState("sandbox");
  const [tuuAccount, setTuuAccount] = useState("");
  const [tuuSecret, setTuuSecret] = useState("");
  // Uber Direct
  const [ubCustomer, setUbCustomer] = useState("");
  const [ubClient, setUbClient] = useState("");
  const [ubSecret, setUbSecret] = useState("");
  const [ubSigning, setUbSigning] = useState("");
  // PedidosYa
  const [pyEnv, setPyEnv] = useState("sandbox");
  const [pyClient, setPyClient] = useState("");
  const [pySecret, setPySecret] = useState("");
  // Google Maps
  const [gmapsKey, setGmapsKey] = useState("");
  // Twilio WhatsApp (aviso al cliente al entrar el pedido al Centro de pedidos)
  const [twEnabled, setTwEnabled] = useState(false);
  const [twSid, setTwSid] = useState("");
  const [twToken, setTwToken] = useState("");
  const [twFrom, setTwFrom] = useState("");
  const [twMsgSid, setTwMsgSid] = useState("");
  const [twContentSid, setTwContentSid] = useState("");
  // Zonas de reparto (exportar/importar entre locales)
  const [zonesText, setZonesText] = useState("");
  const [zonesCopied, setZonesCopied] = useState(false);
  // POS destino (a qué POS se envían los pedidos)
  const [posProvider, setPosProvider] = useState("none");
  const [posApiUrl, setPosApiUrl] = useState("");
  const [posXir, setPosXir] = useState("");
  const [posXil, setPosXil] = useState("");
  const [posXiu, setPosXiu] = useState("");
  const [posToken, setPosToken] = useState("");
  // Fudo (Integrations API): clientId/clientSecret de la app externa + token de partner
  const [posFudoApiUrl, setPosFudoApiUrl] = useState("");
  const [posFudoClientId, setPosFudoClientId] = useState("");
  const [posFudoSecret, setPosFudoSecret] = useState("");
  const [posFudoIntegrator, setPosFudoIntegrator] = useState("");
  const [posFudoPayMethodId, setPosFudoPayMethodId] = useState("");
  // deliveryhandroll (sincronización de estado + ubicación del repartidor)
  const [dhEnabled, setDhEnabled] = useState(false);
  const [dhVendor, setDhVendor] = useState("");
  // Delifast (seguimiento enriquecido del reparto en el POS)
  const [dfEnabled, setDfEnabled] = useState(false);
  const [dfEmail, setDfEmail] = useState("");
  const [dfPass, setDfPass] = useState("");
  const [dfPlataforma, setDfPlataforma] = useState("");
  const [dfLocalId, setDfLocalId] = useState("");
  // WhatsApp CRM (API oficial de Meta: bandeja para atender pedidos entrantes)
  const [waEnabled, setWaEnabled] = useState(false);
  const [waPhoneNumberId, setWaPhoneNumberId] = useState("");
  const [waWabaId, setWaWabaId] = useState("");
  const [waToken, setWaToken] = useState("");
  const [waDisplayPhone, setWaDisplayPhone] = useState("");
  // Uber Eats (integración directa de pedidos al POS)
  const [ueEnabled, setUeEnabled] = useState(false);
  const [ueStoreId, setUeStoreId] = useState("");
  const [ueAutoAccept, setUeAutoAccept] = useState(true);
  const [ueSyncing, setUeSyncing] = useState(false);
  const [showToken, setShowToken] = useState(false);

  async function syncUberMenu() {
    if (ueSyncing) return;
    setUeSyncing(true); setMsg(null);
    try {
      const res = await fetch("/api/admin/ubereats/sync-menu", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: restaurant.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) setMsg({ type: "ok", text: `Menú sincronizado con Uber Eats: ${d.counts?.categories ?? "?"} categorías, ${d.counts?.items ?? "?"} platos, ${d.counts?.options ?? 0} opciones.` });
      else setMsg({ type: "err", text: d.error || "No se pudo sincronizar el menú" });
    } catch { setMsg({ type: "err", text: "Error de conexión" }); }
    setUeSyncing(false);
  }

  async function setUberStoreStatus(status: "ONLINE" | "PAUSED") {
    if (ueSyncing) return;
    setUeSyncing(true); setMsg(null);
    try {
      const res = await fetch("/api/admin/ubereats/store-status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: restaurant.id, status }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) setMsg({ type: "ok", text: status === "ONLINE" ? "Tienda reactivada en Uber Eats." : "Tienda pausada en Uber Eats." });
      else setMsg({ type: "err", text: d.error || "No se pudo cambiar el estado (¿scope de producción?)" });
    } catch { setMsg({ type: "err", text: "Error de conexión" }); }
    setUeSyncing(false);
  }

  useEffect(() => {
    const c = (restaurant.ecommerceConfig || {}) as EcommerceConfig;
    setWpEnv(c.webpay?.env || "integration"); setWpCode(c.webpay?.commerceCode || ""); setWpKey(c.webpay?.apiKey || "");
    setFlEnv(c.flow?.env || "sandbox"); setFlKey(c.flow?.apiKey || ""); setFlSecret(c.flow?.secretKey || "");
    setMpEnv(c.mercadopago?.env || "sandbox"); setMpToken(c.mercadopago?.accessToken || ""); setMpPublic(c.mercadopago?.publicKey || "");
    setTuuEnv(c.tuu?.env || "sandbox"); setTuuAccount(c.tuu?.accountId || ""); setTuuSecret(c.tuu?.secretKey || "");
    setUbCustomer(c.uberDirect?.customerId || ""); setUbClient(c.uberDirect?.clientId || ""); setUbSecret(c.uberDirect?.clientSecret || ""); setUbSigning(c.uberDirect?.signingKey || "");
    setPyEnv(c.pedidosya?.env || "sandbox"); setPyClient(c.pedidosya?.clientId || ""); setPySecret(c.pedidosya?.clientSecret || "");
    setGmapsKey(c.googleMaps?.apiKey || "");
    setTwEnabled(c.twilio?.enabled === true); setTwSid(c.twilio?.accountSid || ""); setTwToken(c.twilio?.authToken || ""); setTwFrom(c.twilio?.from || ""); setTwMsgSid(c.twilio?.messagingServiceSid || ""); setTwContentSid(c.twilio?.contentSid || "");
    setPosProvider(c.pos?.provider || "none");
    setPosApiUrl(c.pos?.toteat?.apiUrl || ""); setPosXir(c.pos?.toteat?.xir || ""); setPosXil(c.pos?.toteat?.xil || ""); setPosXiu(c.pos?.toteat?.xiu || ""); setPosToken(c.pos?.toteat?.token || "");
    setPosFudoApiUrl(c.pos?.fudo?.apiUrl || ""); setPosFudoClientId(c.pos?.fudo?.clientId || ""); setPosFudoSecret(c.pos?.fudo?.clientSecret || ""); setPosFudoIntegrator(c.pos?.fudo?.integratorToken || ""); setPosFudoPayMethodId(c.pos?.fudo?.paymentMethodId != null ? String(c.pos.fudo.paymentMethodId) : "");
    setDhEnabled(c.deliveryHandroll?.enabled === true); setDhVendor(c.deliveryHandroll?.vendorName || "");
    setDfEnabled(c.delifast?.enabled === true); setDfEmail(c.delifast?.email || ""); setDfPass(c.delifast?.password || ""); setDfPlataforma(c.delifast?.plataforma || ""); setDfLocalId(c.delifast?.localId || "");
    setWaEnabled(c.whatsapp?.enabled === true); setWaPhoneNumberId(c.whatsapp?.phoneNumberId || ""); setWaWabaId(c.whatsapp?.wabaId || ""); setWaToken(c.whatsapp?.accessToken || ""); setWaDisplayPhone(c.whatsapp?.displayPhone || "");
    setUeEnabled(c.ubereats?.enabled === true); setUeStoreId(c.ubereats?.storeId || ""); setUeAutoAccept(c.ubereats?.autoAccept !== false);
    setShowToken(c.showWebpayToken === true);
    setZonesText(JSON.stringify({ deliveryZones: restaurant.ecommerceDeliveryZones ?? [], deliveryConfig: restaurant.ecommerceDeliveryConfig ?? null }, null, 2));
    setZonesCopied(false);
    setMsg(null);
  }, [restaurant.id]);

  const st = integrationStatus((restaurant.ecommerceConfig || {}) as EcommerceConfig);
  const configuredCount = Object.values(st).filter(Boolean).length;
  const totalCount = Object.keys(st).length;

  const save = async () => {
    setBusy(true); setMsg(null);
    const next: EcommerceConfig = {
      webpay: { env: wpEnv as "integration" | "production", commerceCode: wpCode.trim() || undefined, apiKey: wpKey.trim() || undefined },
      flow: { env: flEnv as "sandbox" | "production", apiKey: flKey.trim() || undefined, secretKey: flSecret.trim() || undefined },
      mercadopago: { env: mpEnv as "sandbox" | "production", accessToken: mpToken.trim() || undefined, publicKey: mpPublic.trim() || undefined },
      tuu: { env: tuuEnv as "sandbox" | "production", accountId: tuuAccount.trim() || undefined, secretKey: tuuSecret.trim() || undefined },
      uberDirect: { customerId: ubCustomer.trim() || undefined, clientId: ubClient.trim() || undefined, clientSecret: ubSecret.trim() || undefined, signingKey: ubSigning.trim() || undefined },
      pedidosya: { env: pyEnv as "sandbox" | "production", clientId: pyClient.trim() || undefined, clientSecret: pySecret.trim() || undefined },
      googleMaps: { apiKey: gmapsKey.trim() || undefined },
      twilio: { enabled: twEnabled, accountSid: twSid.trim() || undefined, authToken: twToken.trim() || undefined, from: twFrom.trim() || undefined, messagingServiceSid: twMsgSid.trim() || undefined, contentSid: twContentSid.trim() || undefined },
      pos: posProvider === "toteat"
        ? { provider: "toteat", toteat: { apiUrl: posApiUrl.trim() || undefined, xir: posXir.trim() || undefined, xil: posXil.trim() || undefined, xiu: posXiu.trim() || undefined, token: posToken.trim() || undefined } }
        : posProvider === "fudo"
          ? { provider: "fudo", fudo: { apiUrl: posFudoApiUrl.trim() || undefined, clientId: posFudoClientId.trim() || undefined, clientSecret: posFudoSecret.trim() || undefined, integratorToken: posFudoIntegrator.trim() || undefined, paymentMethodId: posFudoPayMethodId.trim() ? Number(posFudoPayMethodId.trim()) : undefined } }
          : { provider: "none" },
      deliveryHandroll: { enabled: dhEnabled, vendorName: dhVendor.trim() || undefined },
      delifast: { enabled: dfEnabled, email: dfEmail.trim() || undefined, password: dfPass.trim() || undefined, plataforma: dfPlataforma.trim() || undefined, localId: dfLocalId.trim() || undefined },
      whatsapp: { enabled: waEnabled, phoneNumberId: waPhoneNumberId.trim() || undefined, wabaId: waWabaId.trim() || undefined, accessToken: waToken.trim() || undefined, displayPhone: waDisplayPhone.trim() || undefined },
      ubereats: { enabled: ueEnabled, storeId: ueStoreId.trim() || undefined, autoAccept: ueAutoAccept },
      showWebpayToken: showToken,
    };
    // Zonas de reparto: si el textarea trae JSON válido, se guardan junto con las credenciales.
    const bodyOut: Record<string, unknown> = { ecommerceConfig: next };
    let zonesPatch: { ecommerceDeliveryZones?: unknown; ecommerceDeliveryConfig?: unknown } | null = null;
    if (zonesText.trim()) {
      try {
        const parsed = JSON.parse(zonesText);
        if (parsed && typeof parsed === "object" && ("deliveryZones" in parsed || "deliveryConfig" in parsed)) {
          zonesPatch = { ecommerceDeliveryZones: parsed.deliveryZones ?? [], ecommerceDeliveryConfig: parsed.deliveryConfig ?? null };
          Object.assign(bodyOut, zonesPatch);
        } else {
          setMsg({ type: "err", text: "El JSON de zonas no tiene el formato esperado (deliveryZones / deliveryConfig)." }); setBusy(false); return;
        }
      } catch {
        setMsg({ type: "err", text: "El JSON de zonas de reparto no es válido." }); setBusy(false); return;
      }
    }
    try {
      const res = await fetch(`/api/admin/locales/${restaurant.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bodyOut) });
      const data = await res.json();
      if (!res.ok) { setMsg({ type: "err", text: data.error || "Error al guardar" }); setBusy(false); return; }
      onUpdate({ ecommerceConfig: next, ...(zonesPatch || {}) });
      setMsg({ type: "ok", text: "Credenciales y zonas guardadas" });
    } catch { setMsg({ type: "err", text: "Error de conexión" }); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 12, padding: "14px 16px", background: "rgba(167,139,250,0.04)", border: "1px solid rgba(167,139,250,0.25)", borderRadius: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <div>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>
            🛒 Credenciales Ecommerce <span style={{ color: configuredCount > 0 ? "#4ade80" : "var(--adm-text3)", fontSize: "0.7rem", marginLeft: 6 }}>{configuredCount}/{totalCount} configuradas</span>
          </p>
          <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>Webpay · Flow · MercadoPago · Uber Direct · PedidosYa · Google Maps · Twilio · POS</p>
        </div>
        <span style={{ color: "var(--adm-text3)", fontSize: "0.8rem" }}>{open ? "▲" : "▼"}</span>
      </div>

      {open && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(167,139,250,0.2)", display: "flex", flexDirection: "column", gap: 12 }}>
          <IntegrationGroup title="Webpay (Transbank)" sub="Pago online con tarjeta" ok={st.webpay}>
            <EnvSelect label="Ambiente" value={wpEnv} onChange={setWpEnv} options={[{ value: "integration", label: "Integración (pruebas)" }, { value: "production", label: "Producción" }]} />
            {wpEnv === "production" && (
              <>
                <Input label="Commerce Code" value={wpCode} onChange={setWpCode} placeholder="597055555532" />
                <Input label="API Key (secret)" value={wpKey} onChange={setWpKey} placeholder="579B532A7440BB0C9079..." type="password" />
              </>
            )}
            <EnvSelect label="Token en Historial (certificación)" value={showToken ? "on" : "off"} onChange={(v) => setShowToken(v === "on")} options={[{ value: "off", label: "Oculto" }, { value: "on", label: "Mostrar token de cada transacción" }]} />
          </IntegrationGroup>

          <IntegrationGroup title="Flow.cl" sub="Pago online (tarjetas, transferencia)" ok={st.flow}>
            <EnvSelect label="Ambiente" value={flEnv} onChange={setFlEnv} options={[{ value: "sandbox", label: "Sandbox (pruebas)" }, { value: "production", label: "Producción" }]} />
            <Input label="API Key" value={flKey} onChange={setFlKey} placeholder="1F90971E-8276-4713-..." />
            <Input label="Secret Key" value={flSecret} onChange={setFlSecret} placeholder="f8c9d...secret" type="password" />
          </IntegrationGroup>

          <IntegrationGroup title="MercadoPago" sub="Pago online (Checkout Pro)" ok={st.mercadopago}>
            <EnvSelect label="Ambiente" value={mpEnv} onChange={setMpEnv} options={[{ value: "sandbox", label: "Sandbox (pruebas)" }, { value: "production", label: "Producción" }]} />
            <Input label="Access Token" value={mpToken} onChange={setMpToken} placeholder="APP_USR-... o TEST-..." type="password" />
            <Input label="Public Key (opcional)" value={mpPublic} onChange={setMpPublic} placeholder="APP_USR-... o TEST-..." />
          </IntegrationGroup>

          <IntegrationGroup title="TUU (Haulmer)" sub="Pago online con tarjeta" ok={st.tuu}>
            <EnvSelect label="Ambiente" value={tuuEnv} onChange={setTuuEnv} options={[{ value: "sandbox", label: "Sandbox (pruebas)" }, { value: "production", label: "Producción" }]} />
            <Input label="Account ID" value={tuuAccount} onChange={setTuuAccount} placeholder="62224230" />
            <Input label="Llave Secreta" value={tuuSecret} onChange={setTuuSecret} placeholder="llave secreta de TUU" type="password" />
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "4px 0 0", lineHeight: 1.5 }}>Callback (server-to-server) que recibe el resultado:<br /><code style={{ color: "#a78bfa", wordBreak: "break-all" }}>https://quierocomer.com/api/ecommerce/tuu/callback</code></p>
          </IntegrationGroup>

          <IntegrationGroup title="Uber Direct" sub="Delivery con courier bajo demanda" ok={st.uberDirect}>
            <Input label="Customer ID" value={ubCustomer} onChange={setUbCustomer} placeholder="uuid del customer" />
            <Input label="Client ID" value={ubClient} onChange={setUbClient} placeholder="client id" />
            <Input label="Client Secret" value={ubSecret} onChange={setUbSecret} placeholder="client secret" type="password" />
            <Input label="Signing Key (webhooks)" value={ubSigning} onChange={setUbSigning} placeholder="clave de firma de webhooks" type="password" />
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "4px 0 0", lineHeight: 1.5 }}>Webhook a configurar en el dashboard de Uber Direct:<br /><code style={{ color: "#a78bfa", wordBreak: "break-all" }}>https://quierocomer.com/api/ecommerce/uber/webhook</code></p>
          </IntegrationGroup>

          <IntegrationGroup title="PedidosYa Envíos" sub="Delivery con courier bajo demanda" ok={st.pedidosya}>
            <EnvSelect label="Ambiente" value={pyEnv} onChange={setPyEnv} options={[{ value: "sandbox", label: "Sandbox (pruebas)" }, { value: "production", label: "Producción" }]} />
            <Input label="Client ID" value={pyClient} onChange={setPyClient} placeholder="client id" />
            <Input label="Client Secret" value={pySecret} onChange={setPySecret} placeholder="client secret" type="password" />
          </IntegrationGroup>

          <IntegrationGroup title="Google Maps" sub="Autocompletado de direcciones y geocoding" ok={st.googleMaps}>
            <Input label="API Key" value={gmapsKey} onChange={setGmapsKey} placeholder="AIzaSy..." type="password" />
          </IntegrationGroup>

          <IntegrationGroup title="Twilio WhatsApp" sub="Avisa al cliente al entrar su pedido al Centro de pedidos" ok={st.twilio}>
            <EnvSelect label="Estado" value={twEnabled ? "on" : "off"} onChange={(v) => setTwEnabled(v === "on")} options={[{ value: "off", label: "Desactivado" }, { value: "on", label: "Activado" }]} />
            <Input label="Account SID" value={twSid} onChange={setTwSid} placeholder="ACxxxxxxxx..." />
            <Input label="Auth Token" value={twToken} onChange={setTwToken} placeholder="token secreto" type="password" />
            <Input label="Remitente WhatsApp (From)" value={twFrom} onChange={setTwFrom} placeholder="+14155238886" />
            <Input label="Messaging Service SID (opcional)" value={twMsgSid} onChange={setTwMsgSid} placeholder="MGxxxxxxxx... (alternativa a From)" />
            <Input label="Content SID (plantilla aprobada)" value={twContentSid} onChange={setTwContentSid} placeholder="HXxxxxxxxx..." />
            <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "4px 0 0", lineHeight: 1.5 }}>
              La plantilla recibe: <code style={{ color: "#a78bfa" }}>{"{{1}}"}</code> n° de pedido · <code style={{ color: "#a78bfa" }}>{"{{2}}"}</code> nombre del local (marca del pedido) · <code style={{ color: "#a78bfa" }}>{"{{3}}"}</code> nombre del cliente. <b>No pongas el nombre del local fijo en el texto</b>: usa <code style={{ color: "#a78bfa" }}>{"{{2}}"}</code> para que muestre la marca correcta (ej. Haruna). Usa el <b>From</b> o el <b>Messaging Service SID</b> (uno de los dos).
            </p>
          </IntegrationGroup>

          {/* Zonas de reparto — exportar/importar entre locales */}
          <div style={{ padding: "12px 14px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--adm-card-border)", borderRadius: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
              <div>
                <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Zonas de reparto</p>
                <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>Incluye zonas por comuna + polígono de reparto y zonas excluidas. Copia y pega entre locales.</p>
              </div>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(zonesText).then(() => { setZonesCopied(true); setTimeout(() => setZonesCopied(false), 1500); }).catch(() => {}); }}
                style={{ flexShrink: 0, padding: "7px 12px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: zonesCopied ? "rgba(74,222,128,0.12)" : "var(--adm-card)", color: zonesCopied ? "#4ade80" : "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>
                {zonesCopied ? "✓ Copiado" : "Copiar"}
              </button>
            </div>
            <textarea value={zonesText} onChange={(e) => setZonesText(e.target.value)} spellCheck={false} rows={6}
              placeholder='{"deliveryZones":[...],"deliveryConfig":{...}}'
              style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text2)", fontFamily: "monospace", fontSize: "0.72rem", lineHeight: 1.4, outline: "none", resize: "vertical" }} />
            <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Para importar en otro local: pega aquí el JSON y presiona “Guardar cambios”.</p>
          </div>

          <IntegrationGroup title="POS destino" sub="A qué punto de venta se envían los pedidos" ok={st.pos}>
            <EnvSelect label="Proveedor POS" value={posProvider} onChange={setPosProvider} options={[{ value: "none", label: "Ninguno (no enviar a POS)" }, { value: "toteat", label: "Toteat" }, { value: "fudo", label: "Fudo" }]} />
            {posProvider === "toteat" && (
              <>
                <Input label="URL API Toteat" value={posApiUrl} onChange={setPosApiUrl} placeholder={TOTEAT_DEFAULT_API_URL} />
                <Input label="XIR (Restaurant ID)" value={posXir} onChange={setPosXir} placeholder="1028812002756304" />
                <Input label="XIL (Local ID)" value={posXil} onChange={setPosXil} placeholder="1" />
                <Input label="XIU (User ID)" value={posXiu} onChange={setPosXiu} placeholder="por defecto = XIL" />
                <Input label="Token (xapitoken)" value={posToken} onChange={setPosToken} placeholder="CoN2rv5sTcYAdks..." type="password" />
              </>
            )}
            {posProvider === "fudo" && (
              <>
                <Input label="URL API Fudo" value={posFudoApiUrl} onChange={setPosFudoApiUrl} placeholder={FUDO_DEFAULT_API_URL} />
                <Input label="Client ID" value={posFudoClientId} onChange={setPosFudoClientId} placeholder="ABcdEf (app externa de Fudo)" />
                <Input label="Client Secret" value={posFudoSecret} onChange={setPosFudoSecret} placeholder="1234ASDF... (se cifra)" type="password" />
                <Input label="Token de integrador" value={posFudoIntegrator} onChange={setPosFudoIntegrator} placeholder="por defecto = env FUDO_INTEGRATOR_TOKEN" type="password" />
                <Input label="ID medio de pago (opcional)" value={posFudoPayMethodId} onChange={setPosFudoPayMethodId} placeholder="id numérico del medio en Fudo" />
                <p style={{ fontFamily: F, fontSize: "0.62rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>Credenciales de la Aplicación externa en Fudo (Administración → Aplicaciones externas). El token de 24 h se obtiene solo. Falta mapear cada plato a su id de producto Fudo para poder comandar.</p>
              </>
            )}
          </IntegrationGroup>

          <IntegrationGroup title="deliveryhandroll" sub="Sincroniza estado + ubicación del repartidor en vivo desde deliveryhandroll.cl" ok={dhEnabled && !!dhVendor.trim()}>
            <EnvSelect label="Sincronización de estado" value={dhEnabled ? "on" : "off"} onChange={(v) => setDhEnabled(v === "on")} options={[{ value: "off", label: "Desactivada" }, { value: "on", label: "Activada" }]} />
            {dhEnabled && <Input label="Vendor name" value={dhVendor} onChange={setDhVendor} placeholder="Haruna (se consulta como QC-Haruna)" />}
          </IntegrationGroup>

          <IntegrationGroup title="Delifast" sub="Seguimiento del reparto en el POS: repartidor, estado, ETA, PIN, ubicación en vivo y timeline (login del panel de Delifast del local)" ok={st.delifast}>
            <EnvSelect label="Seguimiento Delifast" value={dfEnabled ? "on" : "off"} onChange={(v) => setDfEnabled(v === "on")} options={[{ value: "off", label: "Desactivado" }, { value: "on", label: "Activado" }]} />
            {dfEnabled && <>
              <Input label="Email (login Delifast)" value={dfEmail} onChange={setDfEmail} placeholder="correo@local.cl" />
              <Input label="Clave (login Delifast)" value={dfPass} onChange={setDfPass} placeholder="••••••••" type="password" />
              <Input label="Plataforma (dominio)" value={dfPlataforma} onChange={setDfPlataforma} placeholder="quierosushi.cl" />
              <Input label={'ID de local Delifast (campo "local" del webhook, ej. 799)'} value={dfLocalId} onChange={setDfLocalId} placeholder="ej. 799" />
            </>}
          </IntegrationGroup>

          <IntegrationGroup title="WhatsApp (bandeja CRM)" sub="API oficial de Meta (Cloud API): tus cajeros atienden a clientes que escriben primero y toman pedidos. El webhook es global; se rutea por el ID del número. El token se guarda cifrado." ok={st.whatsapp}>
            <EnvSelect label="Bandeja WhatsApp" value={waEnabled ? "on" : "off"} onChange={(v) => setWaEnabled(v === "on")} options={[{ value: "off", label: "Desactivado" }, { value: "on", label: "Activado" }]} />
            {waEnabled && <>
              <Input label="Phone Number ID (ID del número en la API)" value={waPhoneNumberId} onChange={setWaPhoneNumberId} placeholder="ej. 123456789012345" />
              <Input label="WABA ID (WhatsApp Business Account)" value={waWabaId} onChange={setWaWabaId} placeholder="ej. 987654321098765" />
              <Input label="Access Token (system user / permanente)" value={waToken} onChange={setWaToken} placeholder="EAAG..." type="password" />
              <Input label="Número visible (informativo)" value={waDisplayPhone} onChange={setWaDisplayPhone} placeholder="+56 9 1234 5678" />
            </>}
          </IntegrationGroup>

          <IntegrationGroup title="Uber Eats" sub="Recibe los pedidos de Uber Eats directo en el POS (sin Toteat). Requiere el alta de integración con Uber; la app es global, aquí solo se activa y se pone el Store ID del local." ok={st.ubereats}>
            <EnvSelect label="Pedidos Uber Eats" value={ueEnabled ? "on" : "off"} onChange={(v) => setUeEnabled(v === "on")} options={[{ value: "off", label: "Desactivado" }, { value: "on", label: "Activado" }]} />
            {ueEnabled && <>
              <Input label="Store ID (tienda en Uber Eats)" value={ueStoreId} onChange={setUeStoreId} placeholder="uuid de la tienda" />
              <EnvSelect label="Aceptar automáticamente" value={ueAutoAccept ? "on" : "off"} onChange={(v) => setUeAutoAccept(v === "on")} options={[{ value: "on", label: "Sí (recomendado)" }, { value: "off", label: "No" }]} />
              {ueStoreId.trim() && (
                <button onClick={syncUberMenu} disabled={ueSyncing} style={{ padding: "9px 16px", background: "#16a34a", color: "#fff", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: ueSyncing ? "wait" : "pointer", opacity: ueSyncing ? 0.6 : 1, marginTop: 4 }}>
                  {ueSyncing ? "Sincronizando menú…" : "Sincronizar menú con Uber Eats"}
                </button>
              )}
              {ueStoreId.trim() && (
                <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
                  <button onClick={() => setUberStoreStatus("ONLINE")} disabled={ueSyncing} style={{ padding: "8px 14px", background: "transparent", color: "#22c55e", border: "1px solid #22c55e", borderRadius: 8, fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: ueSyncing ? "wait" : "pointer", opacity: ueSyncing ? 0.6 : 1 }}>Tienda Online</button>
                  <button onClick={() => setUberStoreStatus("PAUSED")} disabled={ueSyncing} style={{ padding: "8px 14px", background: "transparent", color: "#f59e0b", border: "1px solid #f59e0b", borderRadius: 8, fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: ueSyncing ? "wait" : "pointer", opacity: ueSyncing ? 0.6 : 1 }}>Pausar tienda</button>
                </div>
              )}
              <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>Sube la carta actual del local a Uber Eats (categorías, platos y precios). Pausar/reactivar requiere el scope de producción. Guarda primero el Store ID.</p>
            </>}
          </IntegrationGroup>

          {msg && (
            <p style={{ fontFamily: F, fontSize: "0.74rem", margin: 0, color: msg.type === "ok" ? "#4ade80" : "#ef4444" }}>
              {msg.type === "ok" ? "✓ " : "✗ "}{msg.text}
            </p>
          )}

          <div>
            <button onClick={save} disabled={busy} style={{ padding: "9px 16px", background: "#a78bfa", color: "#1a1a1a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
              {busy ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Marca multisucursal: muestra el identificador de marca (brandSlug) del local
// y la lista de sucursales hermanas (mismo dueño + mismo brandSlug).
function BrandBranchesBox({ restaurant, onOpenBranch }: { restaurant: { id: string; name: string }; onOpenBranch?: (id: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [brandSlug, setBrandSlug] = useState<string | null>(null);
  const [branches, setBranches] = useState<{ id: string; name: string; slug: string; isActive: boolean; ecommerceEnabled: boolean; branchName: string | null; self: boolean }[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/admin/locales/${restaurant.id}/branches`)
      .then(r => r.json())
      .then(d => {
        if (!alive) return;
        setBrandSlug(d.brandSlug ?? null);
        const list = Array.isArray(d.branches) ? d.branches : [];
        setBranches(list);
        setDraft(Object.fromEntries(list.map((b: { id: string; branchName: string | null }) => [b.id, b.branchName || ""])));
      })
      .catch(() => { if (alive) { setBrandSlug(null); setBranches([]); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [restaurant.id]);

  const saveName = async (branchId: string) => {
    const branchName = (draft[branchId] || "").trim();
    setSavingId(branchId);
    try {
      const res = await fetch(`/api/admin/locales/${restaurant.id}/branches`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId, branchName: branchName || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { alert(d.error || "No se pudo guardar el nombre"); setSavingId(null); return; }
      setBranches(prev => prev.map(b => b.id === branchId ? { ...b, branchName: branchName || null } : b));
    } catch { alert("Error de conexión"); }
    setSavingId(null);
  };

  return (
    <div style={{ padding: "14px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--adm-card-border)", borderRadius: 12, marginTop: 8 }}>
      <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: "var(--adm-text)", margin: 0 }}>🏷️ Marca</p>
      {loading ? (
        <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0" }}>Cargando…</p>
      ) : !brandSlug ? (
        <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", margin: "6px 0 0", lineHeight: 1.5 }}>
          Este local aún no pertenece a una marca. Al crear la primera sucursal se generará el identificador de marca automáticamente.
        </p>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "6px 0 2px" }}>
            <span style={{ fontFamily: "monospace", fontSize: "0.82rem", color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.25)", borderRadius: 6, padding: "2px 8px" }}>{brandSlug}</span>
            <span style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)" }}>{branches.length} sucursal{branches.length === 1 ? "" : "es"}</span>
          </div>
          <p style={{ fontFamily: F, fontSize: "0.64rem", color: "var(--adm-text3)", margin: "0 0 10px" }}>Entrada pública: quierocomer.com/ecommerce/marca/{brandSlug}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {branches.map(b => {
              const dirty = (draft[b.id] ?? "").trim() !== (b.branchName || "");
              return (
              <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: b.self ? "rgba(244,166,35,0.06)" : "rgba(255,255,255,0.02)", border: `1px solid ${b.self ? "rgba(244,166,35,0.3)" : "var(--adm-card-border)"}`, borderRadius: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: b.isActive ? "#4ade80" : "#ff6b6b", flexShrink: 0 }} title={b.isActive ? "Activo" : "Inactivo"} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "0 0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {b.name}
                    {b.self && <span style={{ fontSize: "0.6rem", fontWeight: 700, color: "#F4A623", marginLeft: 6 }}>(este)</span>}
                    {!b.ecommerceEnabled && <span style={{ fontSize: "0.58rem", color: "var(--adm-text3)", marginLeft: 6 }}>ecommerce off</span>}
                  </p>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      value={draft[b.id] ?? ""}
                      onChange={e => setDraft(prev => ({ ...prev, [b.id]: e.target.value }))}
                      placeholder="Nombre de sucursal (ej: Centro)"
                      maxLength={60}
                      style={{ flex: 1, minWidth: 0, padding: "5px 8px", background: "rgba(255,255,255,0.04)", border: "1px solid var(--adm-card-border)", borderRadius: 6, color: "var(--adm-text)", fontFamily: F, fontSize: "0.74rem", outline: "none" }}
                    />
                    {dirty && (
                      <button onClick={() => saveName(b.id)} disabled={savingId === b.id} style={{ padding: "5px 10px", background: "#4ade80", border: "none", borderRadius: 6, color: "#0a0a0a", fontFamily: F, fontSize: "0.68rem", fontWeight: 700, cursor: savingId === b.id ? "wait" : "pointer", flexShrink: 0 }}>
                        {savingId === b.id ? "…" : "Guardar"}
                      </button>
                    )}
                  </div>
                </div>
                {!b.self && onOpenBranch && (
                  <button onClick={() => onOpenBranch(b.id)} style={{ padding: "4px 10px", background: "rgba(255,255,255,0.05)", border: "1px solid var(--adm-card-border)", borderRadius: 6, color: "var(--adm-text2)", fontFamily: F, fontSize: "0.68rem", fontWeight: 600, cursor: "pointer", flexShrink: 0 }}>Abrir</button>
                )}
              </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// Agregar sucursal (feature de pago) — solo super-admin. Crea un local nuevo
// bajo el mismo dueño y marca, con ecommerce activo y (opcional) la carta copiada.
function AddBranchBox({ restaurant }: { restaurant: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [address, setAddress] = useState("");
  const [copyMenu, setCopyMenu] = useState(true);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const nm = branchName.trim();
    if (!nm) { alert("Escribe el nombre de la sucursal (ej: Providencia)."); return; }
    if (!confirm(`¿Crear la sucursal "${nm}" de ${restaurant.name}?\n\nSe creará un local NUEVO (facturable) bajo el mismo dueño y la misma marca${copyMenu ? ", copiando la carta de este local" : ""}.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/locales/${restaurant.id}/add-branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchName: nm, address: address.trim() || undefined, copyMenu }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { alert(d.error || "No se pudo crear la sucursal."); setBusy(false); return; }
      alert(`✓ Sucursal creada: ${d.branch?.name}${d.dishesCopied ? ` · ${d.dishesCopied} productos copiados` : ""}.\nMarca: ${d.brandSlug}`);
      window.location.reload();
    } catch { alert("Error de conexión."); setBusy(false); }
  };

  const inputStyle = {
    width: "100%", padding: "8px 10px", background: "rgba(255,255,255,0.04)",
    border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)",
    fontFamily: F, fontSize: "0.8rem", outline: "none",
  } as const;

  return (
    <div style={{ padding: "14px 16px", background: open ? "rgba(74,222,128,0.05)" : "rgba(255,255,255,0.02)", border: `1px solid ${open ? "rgba(74,222,128,0.35)" : "var(--adm-card-border)"}`, borderRadius: 12, marginTop: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: open ? "#4ade80" : "var(--adm-text)", margin: 0 }}>➕ Agregar sucursal <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#4ade80", background: "rgba(74,222,128,0.16)", padding: "1px 6px", borderRadius: 999, marginLeft: 4 }}>EXTRA</span></p>
          <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>
            Crea un local nuevo de esta marca (misma cuenta y dueño). Es un servicio de pago: el dueño no puede crear sucursales desde su panel.
          </p>
        </div>
        <button
          onClick={() => setOpen(o => !o)}
          style={{ padding: "7px 12px", background: open ? "rgba(255,255,255,0.06)" : "rgba(74,222,128,0.1)", border: `1px solid ${open ? "var(--adm-card-border)" : "rgba(74,222,128,0.4)"}`, borderRadius: 8, color: open ? "var(--adm-text3)" : "#4ade80", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
        >
          {open ? "Cancelar" : "Nueva sucursal"}
        </button>
      </div>

      {open && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          <div>
            <label style={{ display: "block", fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", marginBottom: 4 }}>Nombre de la sucursal *</label>
            <input value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="Providencia" maxLength={60} style={inputStyle} />
            <p style={{ fontFamily: F, fontSize: "0.64rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>El local se llamará &quot;{restaurant.name} · {branchName.trim() || "…"}&quot;.</p>
          </div>
          <div>
            <label style={{ display: "block", fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", marginBottom: 4 }}>Dirección (opcional)</label>
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Av. Providencia 1234, Santiago" style={inputStyle} />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", color: "var(--adm-text2)" }}>
            <input type="checkbox" checked={copyMenu} onChange={e => setCopyMenu(e.target.checked)} style={{ width: 16, height: 16, accentColor: "#4ade80" }} />
            Copiar la carta de {restaurant.name} a la nueva sucursal <span style={{ color: "var(--adm-text3)" }}>(sin códigos Toteat)</span>
          </label>
          <div>
            <button onClick={create} disabled={busy} style={{ padding: "9px 16px", background: "#4ade80", color: "#0a0a0a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
              {busy ? "Creando sucursal…" : "Crear sucursal"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const clpAdmin = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");
const WALLET_TXN_LABEL: Record<string, string> = { topup: "Recarga", charge: "Despacho", surcharge: "Recargo plataforma", refund: "Reembolso", adjust: "Ajuste" };

// Configuración del POS (superadmin): features que el local puede tener apagadas
// aunque tenga el pilar POS encendido (Mesas, Arqueo de caja, Cobros).
function PosFeaturesSection({ restaurantId }: { restaurantId: string }) {
  const [feat, setFeat] = useState<{ tables: boolean; cash: boolean; charges: boolean; sendToToteat: boolean } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    setFeat(null);
    fetch(`/api/pos/features?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setFeat({ tables: d.tables !== false, cash: d.cash !== false, charges: d.charges !== false, sendToToteat: d.sendToToteat === true }); })
      .catch(() => {});
  }, [restaurantId]);

  const toggle = async (key: "tables" | "cash" | "charges" | "sendToToteat") => {
    if (!feat) return;
    const next = { ...feat, [key]: !feat[key] };
    setFeat(next); setSaving(key);
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ posFeatures: { [key]: next[key] } }) });
      if (!r.ok) { setFeat(feat); alert("Error al guardar"); }
    } catch { setFeat(feat); alert("Error de conexión"); }
    setSaving(null);
  };

  const rows: { key: "tables" | "cash" | "charges" | "sendToToteat"; title: string; desc: string }[] = [
    { key: "tables", title: "🍽️ Mesas", desc: "Tablero de mesas (salón / dine-in). Apágalo para locales de solo mostrador/delivery." },
    { key: "cash", title: "💵 Arqueo de caja", desc: "Apertura/cierre de turno y de caja. Apágalo si el local no maneja caja: el POS no exige abrir caja para tomar ni cobrar." },
    { key: "charges", title: "🧾 Cobros de pedidos", desc: "Cobrar/pagar pedidos en el POS. Apágalo si el cobro se hace por otra vía (ej. Toteat): los pedidos avanzan sin paso de cobro." },
    { key: "sendToToteat", title: "📤 Enviar pedidos a Toteat", desc: "Modo híbrido: los pedidos creados en el POS (tomador) se comandan TAMBIÉN a Toteat, igual que los del ecommerce. Requiere Toteat configurado y código Toteat en cada producto. (Los pedidos de mesa se cierran aparte.)" },
  ];

  return (
    <div style={{ padding: "14px 16px", background: "rgba(59,130,246,0.04)", border: "1px solid rgba(59,130,246,0.22)", borderRadius: 12, marginTop: 8 }}>
      <p style={{ fontFamily: F, fontSize: "0.78rem", fontWeight: 700, color: "#93b4ff", margin: "0 0 2px" }}>Configuración del POS</p>
      <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "0 0 10px" }}>Un local puede tener POS pero no usar todo. Apaga lo que no necesite.</p>
      {feat == null ? (
        <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0 }}>Cargando…</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map(({ key, title, desc }) => {
            const on = feat[key];
            return (
              <div key={key} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "10px 12px", background: on ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.01)", border: `1px solid ${on ? "rgba(59,130,246,0.3)" : "var(--adm-card-border)"}`, borderRadius: 10 }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 600, color: on ? "#cfe0ff" : "var(--adm-text3)", margin: 0 }}>{title}</p>
                  <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>{desc}</p>
                </div>
                <button
                  onClick={() => toggle(key)}
                  disabled={saving === key}
                  style={{ width: 44, height: 26, borderRadius: 13, border: "none", cursor: saving === key ? "wait" : "pointer", position: "relative", background: on ? "#3b82f6" : "rgba(255,255,255,0.15)", transition: "background 0.2s", flexShrink: 0, opacity: saving === key ? 0.6 : 1 }}
                >
                  <div style={{ width: 20, height: 20, borderRadius: "50%", background: "white", position: "absolute", top: 3, left: on ? 21 : 3, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Saldo para delivery de un local (superadmin): ver saldo, recargar y ver movimientos.
function WalletSection({ restaurantId }: { restaurantId: string }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [txns, setTxns] = useState<{ id: string; amount: number; type: string; description: string | null; balanceAfter: number; createdAt: string }[]>([]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [exempt, setExempt] = useState(false);
  const [exemptSaving, setExemptSaving] = useState(false);

  const load = async () => {
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/wallet`);
      const d = await r.json();
      if (r.ok) { setBalance(d.balance ?? 0); setTxns(d.txns || []); setExempt(d.exempt === true); }
    } catch { /* noop */ }
  };
  useEffect(() => { setBalance(null); setTxns([]); setAmount(""); setNote(""); setMsg(null); setExempt(false); load(); /* eslint-disable-next-line */ }, [restaurantId]);

  const toggleExempt = async () => {
    const next = !exempt;
    setExemptSaving(true); setMsg(null);
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/wallet`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exempt: next }) });
      const d = await r.json();
      if (!r.ok) { setMsg(d.error || "No se pudo guardar"); setExemptSaving(false); return; }
      setExempt(d.exempt === true);
      setMsg(d.exempt ? "Marcado: no requiere saldo" : "Ahora requiere saldo");
    } catch { setMsg("Error de conexión"); }
    setExemptSaving(false);
  };

  const topUp = async (amt: number) => {
    if (!amt) { setMsg("Monto inválido"); return; }
    setSaving(true); setMsg(null);
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/wallet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: amt, note: note.trim() || undefined }) });
      const d = await r.json();
      if (!r.ok) { setMsg(d.error || "No se pudo recargar"); setSaving(false); return; }
      setBalance(d.balance); setAmount(""); setNote(""); setMsg(amt >= 0 ? `Recargado ${clpAdmin(amt)}` : `Ajustado ${clpAdmin(amt)}`);
      load();
    } catch { setMsg("Error de conexión"); }
    setSaving(false);
  };

  const removeTxn = async (txnId: string) => {
    if (!confirm("¿Eliminar este movimiento? Se revertirá su efecto en el saldo.")) return;
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/wallet?txnId=${txnId}`, { method: "DELETE" });
      const d = await r.json();
      if (!r.ok) { setMsg(d.error || "No se pudo eliminar"); return; }
      setBalance(d.balance); setMsg("Movimiento eliminado");
      load();
    } catch { setMsg("Error de conexión"); }
  };

  return (
    <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 20, marginBottom: 20, boxShadow: "var(--adm-card-shadow)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div>
          <h3 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 2px" }}>Saldo para delivery</h3>
          <p style={{ fontFamily: F, fontSize: "0.76rem", color: "var(--adm-text3)", margin: 0 }}>Saldo prepago para solicitar repartidores externos (Uber / PedidosYa).</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Saldo actual</div>
          <div style={{ fontFamily: F, fontSize: "1.6rem", fontWeight: 800, color: exempt ? "var(--adm-text3)" : ((balance ?? 0) <= 0 ? "#ff6b6b" : "#4ade80") }}>{balance == null ? "…" : clpAdmin(balance)}</div>
        </div>
      </div>

      {/* "No requiere saldo": exime al local del saldo prepago (paga couriers directo). */}
      <button onClick={toggleExempt} disabled={exemptSaving} style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
        background: exempt ? "rgba(74,222,128,0.08)" : "var(--adm-select-bg)",
        border: `1px solid ${exempt ? "rgba(74,222,128,0.45)" : "var(--adm-card-border)"}`,
        borderRadius: 10, padding: "10px 14px", marginBottom: 14, cursor: exemptSaving ? "default" : "pointer",
      }}>
        <span style={{
          width: 40, height: 22, borderRadius: 999, flexShrink: 0, position: "relative",
          background: exempt ? "#4ade80" : "var(--adm-card-border)", transition: "background .15s",
        }}>
          <span style={{ position: "absolute", top: 2, left: exempt ? 20 : 2, width: 18, height: 18, borderRadius: "50%", background: "#fff", transition: "left .15s" }} />
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: exempt ? "#4ade80" : "var(--adm-text)" }}>No requiere saldo</span>
          <span style={{ display: "block", fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", marginTop: 1, lineHeight: 1.4 }}>
            El local paga los couriers directo (contrato propio); no se le exige ni cobra el saldo prepago al pedir Uber / PedidosYa.
          </span>
        </span>
      </button>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d-]/g, ""))} placeholder="Monto (ej: 15000)" inputMode="numeric"
          style={{ width: 150, padding: "9px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota (opcional: n° transferencia)"
          style={{ flex: 1, minWidth: 180, padding: "9px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }} />
        <button disabled={saving || !amount} onClick={() => topUp(Number(amount))} style={{ padding: "9px 18px", background: "#F4A623", color: "#1a1a1a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: saving || !amount ? "not-allowed" : "pointer", opacity: saving || !amount ? 0.6 : 1 }}>
          {saving ? "Guardando…" : "Recargar"}
        </button>
      </div>
      {msg && <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#4ade80", margin: "8px 0 0" }}>{msg}</p>}
      <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Usa un monto negativo (ej: -5000) para ajustar a la baja.</p>

      {txns.length > 0 && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--adm-card-border)", paddingTop: 12 }}>
          <div style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>Movimientos recientes</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 220, overflowY: "auto" }}>
            {txns.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text2)", fontWeight: 600 }}>{WALLET_TXN_LABEL[t.type] || t.type}</span>
                  <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)" }}> · {t.description || "—"} · {new Date(t.createdAt).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: t.amount >= 0 ? "#4ade80" : "#ff6b6b" }}>{t.amount >= 0 ? "+" : "−"}{clpAdmin(Math.abs(t.amount))}</span>
                <span style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", minWidth: 70, textAlign: "right" }}>{clpAdmin(t.balanceAfter)}</span>
                <button onClick={() => removeTxn(t.id)} title="Eliminar movimiento" style={{ border: "none", background: "transparent", color: "#ff6b6b", cursor: "pointer", fontFamily: F, fontSize: "0.9rem", lineHeight: 1, padding: "0 2px", flexShrink: 0 }}>✕</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Editor del dueño (nombre + email) desde la ficha del local. Solo superadmin.
function OwnerEditor({ restaurantId, owner, onSaved }: { restaurantId: string; owner: { id: string; name: string; email: string }; onSaved: (o: { id: string; name: string; email: string }) => void }) {
  const [name, setName] = useState(owner.name || "");
  const [email, setEmail] = useState(owner.email || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);

  useEffect(() => { setName(owner.name || ""); setEmail(owner.email || ""); setMsg(null); setEmailTaken(false); }, [owner.id]);

  const dirty = name.trim() !== (owner.name || "") || email.trim() !== (owner.email || "");

  const save = async () => {
    if (!name.trim() || !email.trim()) { setMsg("Nombre y correo son obligatorios"); return; }
    setSaving(true); setMsg(null); setEmailTaken(false);
    try {
      const r = await fetch(`/api/admin/owners/${owner.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim(), email: email.trim() }) });
      const d = await r.json();
      if (!r.ok) {
        // El correo pertenece a OTRO dueño: ofrecer reasignar el local a ese dueño.
        if (r.status === 409 || /registrado/i.test(d.error || "")) setEmailTaken(true);
        setMsg(d.error || "No se pudo guardar"); setSaving(false); return;
      }
      onSaved({ id: owner.id, name: name.trim(), email: email.trim() });
      setMsg("Datos del dueño actualizados");
    } catch { setMsg("Error de conexión"); }
    setSaving(false);
  };

  // Reasigna el local al dueño YA existente que tiene ese correo (no renombra).
  const reassign = async () => {
    setSaving(true); setMsg(null);
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/reassign-owner`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) });
      const d = await r.json();
      if (!r.ok) { setMsg(d.error || "No se pudo reasignar"); setSaving(false); return; }
      setEmailTaken(false);
      onSaved(d.owner);
      setName(d.owner.name || ""); setEmail(d.owner.email || "");
      setMsg(`Local reasignado a ${d.owner.name}`);
    } catch { setMsg("Error de conexión"); }
    setSaving(false);
  };

  return (
    <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 20, marginBottom: 20, boxShadow: "var(--adm-card-shadow)" }}>
      <h3 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 2px" }}>Dueño del local</h3>
      <p style={{ fontFamily: F, fontSize: "0.76rem", color: "var(--adm-text3)", margin: "0 0 14px" }}>Edita el nombre y el correo del dueño. Si el correo pertenece a otro dueño existente, podrás reasignar este local a ese dueño.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <div>
          <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Nombre</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del dueño"
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }} />
        </div>
        <div>
          <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Correo</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@dueño.com" type="email"
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14 }}>
        <button onClick={save} disabled={saving || !dirty} style={{ padding: "10px 18px", background: "#F4A623", color: "#1a1a1a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: saving || !dirty ? "not-allowed" : "pointer", opacity: saving || !dirty ? 0.6 : 1 }}>
          {saving ? "Guardando…" : "Guardar dueño"}
        </button>
        {emailTaken && (
          <button onClick={reassign} disabled={saving} style={{ padding: "10px 18px", background: "transparent", color: "#F4A623", border: "1px solid #F4A623", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: saving ? "wait" : "pointer" }}>
            Asignar este local a ese dueño →
          </button>
        )}
        {msg && <span style={{ fontFamily: F, fontSize: "0.8rem", color: (msg.includes("actualizado") || msg.includes("reasignado")) ? "#4ade80" : "#ff6b6b" }}>{msg}</span>}
      </div>
    </div>
  );
}
