"use client";
import { useCallback, useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { parseStoreConfig, type EcommerceStoreConfig } from "@/lib/ecommerce/store-config";
import { buildPrintAgentInstaller, buildPrintAgentUninstaller } from "@/lib/ecommerce/printAgentScript";
import { printTest, setPrintTransport, setPrintPaperWidth } from "@/lib/pos/bridge";
import { iminGetStatus, getIminConnType, setIminConnType, getIminIp, setIminIp, getIminAutoPrint, setIminAutoPrint } from "@/lib/pos/iminPrint";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";
// Driver genérico de impresoras térmicas POS (Windows).
const POS_DRIVER_URL = "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/drivers/diver-generico-pos.exe";
const QC_IMIN_APK_URL = "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/apps/qc-impresion-imin.apk";

const selStyle: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" };
const lblStyle: React.CSSProperties = { display: "block", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 6 };

/** Configuración de impresión de comandas (impresora térmica / agente local ESC/POS). */
export default function ImpresionConfig({ restaurantId, storeName }: { restaurantId?: string; storeName?: string }) {
  const [cfg, setCfg] = useState<EcommerceStoreConfig>(() => parseStoreConfig(null));
  const [loading, setLoading] = useState(true);
  // iMin (impresora integrada del equipo Android)
  const [iminChecking, setIminChecking] = useState(false);
  const [iminStatus, setIminStatus] = useState<{ ok: boolean; connType?: string; statusText?: string; error?: string } | null>(null);
  const [iminConn, setIminConn] = useState<"auto" | "SPI" | "USB" | "Bluetooth">("auto");
  const [iminIp, setIminIpState] = useState("127.0.0.1");
  const [iminTesting, setIminTesting] = useState(false);
  const [iminTestMsg, setIminTestMsg] = useState("");
  const [iminAutoPrint, setIminAutoPrintState] = useState(false);

  useEffect(() => {
    if (!restaurantId) return;
    setLoading(true);
    fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.config) setCfg(d.config); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [restaurantId]);

  const patch = (p: Partial<EcommerceStoreConfig>) => setCfg((c) => ({ ...c, ...p }));

  async function saveCfg(next: EcommerceStoreConfig, okMsg = "Guardado") {
    if (!restaurantId) return;
    try {
      const res = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, config: next }) });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "No se pudo guardar"); return; }
      setCfg(data.config);
      if (okMsg) toast.success(okMsg);
    } catch { toast.error("Error de conexión"); }
  }
  // Aplica un cambio y lo guarda de inmediato (selects); los text inputs guardan en blur.
  const patchAndSave = (p: Partial<EcommerceStoreConfig>) => { const next = { ...cfg, ...p }; setCfg(next); saveCfg(next); };
  const saveNow = () => saveCfg(cfg);

  // Espeja transporte/ancho al bridge (localStorage) para que printTest y la
  // impresión de la tienda online enruten al SDK iMin cuando corresponde.
  useEffect(() => {
    setPrintTransport(cfg.printTransport === "imin" ? "imin" : "agent");
    setPrintPaperWidth(cfg.printPaperWidth === 58 ? 58 : 80);
  }, [cfg.printTransport, cfg.printPaperWidth]);
  // Canal / IP del iMin (persistidos en el equipo).
  useEffect(() => { setIminConn(getIminConnType()); setIminIpState(getIminIp()); setIminAutoPrintState(getIminAutoPrint()); }, []);

  const checkImin = useCallback(async () => {
    setIminChecking(true); setIminStatus(null);
    const s = await iminGetStatus();
    setIminStatus(s); setIminChecking(false);
  }, []);
  // Al entrar en modo iMin, verifica automáticamente.
  useEffect(() => { if (!loading && cfg.printTransport === "imin" && iminStatus === null) checkImin(); }, [loading, cfg.printTransport, iminStatus, checkImin]);
  const iminTest = async () => {
    setIminTesting(true); setIminTestMsg("");
    const r = await printTest();
    setIminTestMsg(r.ok ? "✓ Revisa la impresora" : "✗ " + (r.error || "Error"));
    setIminTesting(false);
  };
  const changeIminConn = (t: "auto" | "SPI" | "USB" | "Bluetooth") => { setIminConn(t); setIminConnType(t); setIminStatus(null); };
  const changeIminIp = (ip: string) => { const v = ip.trim() || "127.0.0.1"; setIminIpState(v); setIminIp(v); setIminStatus(null); };

  async function generatePrintToken() {
    if (!restaurantId) return;
    const rnd = (globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
    const next = { ...cfg, printToken: rnd, printTokenAt: new Date().toISOString() };
    setCfg(next);
    await saveCfg(next, "Token generado");
  }

  const fileSlug = (storeName || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "local";

  function downloadFile(content: string, name: string) {
    const blob = new Blob([content], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function downloadAgent() {
    if (!cfg.printToken) return;
    const base = typeof window !== "undefined" ? window.location.origin : "https://quierocomer.com";
    downloadFile(buildPrintAgentInstaller(cfg.printToken, base, storeName || ""), `instalar-agente-${fileSlug}.bat`);
  }
  function downloadUninstaller() {
    downloadFile(buildPrintAgentUninstaller(cfg.printToken || undefined), `desinstalar-agente-${fileSlug}.bat`);
  }
  async function testPrint() {
    if (!restaurantId || !cfg.printToken) return;
    const next = { ...cfg, printTestAt: new Date().toISOString() };
    setCfg(next);
    await saveCfg(next, "Prueba enviada — sale en unos segundos si el agente está corriendo");
  }

  if (loading) return <p style={{ fontFamily: FB, color: "var(--adm-text3)", padding: 30, textAlign: "center" }}>Cargando…</p>;

  return (
    <section style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: `${ACCENT}1a`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Printer size={18} color={ACCENT} /></div>
        <div>
          <h2 style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Impresión de comandas</h2>
          <p style={{ fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.45 }}>Imprime un ticket con cada pedido en tu impresora térmica: por navegador o con el agente local (ESC/POS, sin navegador y con corte automático).</p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 14 }}>
        <label style={{ display: "block" }}>
          <span style={lblStyle}>Tipo de impresora</span>
          <select value={cfg.printTransport} onChange={(e) => patchAndSave({ printTransport: e.target.value === "imin" ? "imin" : "agent" })} style={selStyle}>
            <option value="agent">Agente (PC Windows + impresora)</option>
            <option value="imin">Impresora iMin integrada (POS Android)</option>
          </select>
          <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>
            {cfg.printTransport === "imin"
              ? "Imprime en la impresora integrada del equipo iMin, desde el propio navegador. Debe configurarse EN el equipo iMin, con esta pantalla abierta."
              : "Imprime a través del agente instalado en un PC Windows de la tienda."}
          </span>
        </label>
        <label style={{ display: "block" }}>
          <span style={lblStyle}>Modo de impresión</span>
          <select value={cfg.printMode} onChange={(e) => patchAndSave({ printMode: e.target.value as "off" | "manual" | "auto" })} style={selStyle}>
            <option value="off">Desactivada</option>
            <option value="manual">Manual (botón en cada pedido)</option>
            <option value="auto">Automática (imprime al llegar el pedido)</option>
          </select>
        </label>
        <label style={{ display: "block" }}>
          <span style={lblStyle}>Ancho del papel</span>
          <select value={cfg.printPaperWidth} onChange={(e) => patchAndSave({ printPaperWidth: Number(e.target.value) === 58 ? 58 : 80 })} style={selStyle}>
            <option value={80}>80 mm (estándar)</option>
            <option value={58}>58 mm (chica)</option>
          </select>
        </label>
        <label style={{ display: "block" }}>
          <span style={lblStyle}>Copias por comanda</span>
          <select value={cfg.printCopies} onChange={(e) => patchAndSave({ printCopies: Number(e.target.value) === 2 ? 2 : 1 })} style={selStyle}>
            <option value={1}>1 copia</option>
            <option value={2}>2 copias (imprime la comanda dos veces)</option>
          </select>
          <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>Útil para dejar una copia en cocina y otra para el repartidor o la boleta.</span>
        </label>
        <label style={{ display: "block" }}>
          <span style={lblStyle}>Comanda de cocina</span>
          <select value={cfg.kitchenComanda ? "1" : "0"} onChange={(e) => patchAndSave({ kitchenComanda: e.target.value === "1" })} style={selStyle}>
            <option value="0">No</option>
            <option value="1">Sí — imprimir también comanda de cocina</option>
          </select>
          <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>Imprime, además de la comanda normal, una comanda de cocina con <strong>letra grande</strong>: producto, modificadores y comentarios bien visibles, más cliente, número de pedido y dirección. Sin precios. Aplica a pedidos del ecommerce y a los tomados en el POS. Requiere <strong>reinstalar el agente</strong> una vez.</span>
        </label>

        {/* Impresora iMin integrada (POS Android) */}
        {cfg.printTransport === "imin" && (
          <div style={{ borderTop: "1px solid var(--adm-card-border)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Impresora iMin</p>
            {iminChecking ? (
              <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", margin: 0 }}>Buscando la impresora iMin…</p>
            ) : (
              <div style={{ background: iminStatus?.ok ? "#dcfce7" : `${ACCENT}1a`, border: `1.5px solid ${iminStatus?.ok ? "#16a34a" : ACCENT}`, borderRadius: 10, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: "1.3rem" }}>🖨️</span>
                <div>
                  <div style={{ fontFamily: F, fontWeight: 700, fontSize: "0.86rem", color: "var(--adm-text)" }}>{iminStatus?.ok ? "Impresora iMin conectada" : "No se detecta la impresora iMin"}</div>
                  <div style={{ fontFamily: FB, fontSize: "0.72rem", color: iminStatus?.ok ? "#15803d" : "var(--adm-text3)", fontWeight: 600 }}>
                    {iminStatus?.ok ? `✓ Conectada${iminStatus.connType ? " · " + iminStatus.connType : ""}${iminStatus.statusText ? " · " + iminStatus.statusText : ""}` : (iminStatus?.error || "Abre esta pantalla EN el equipo iMin")}
                  </div>
                </div>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={iminTest} disabled={iminTesting} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "none", background: ACCENT, color: "#1a1a1a", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: "pointer", opacity: iminTesting ? 0.7 : 1 }}>{iminTesting ? "Imprimiendo…" : "🖨️ Imprimir comanda de prueba"}</button>
              <button type="button" onClick={checkImin} style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>Verificar de nuevo</button>
            </div>
            {iminTestMsg && <p style={{ fontFamily: FB, fontWeight: 600, fontSize: "0.8rem", color: iminTestMsg.startsWith("✓") ? "#15803d" : "#e05252", margin: 0 }}>{iminTestMsg}</p>}
            {/* Impresión automática en ESTE equipo, sin dejar abierta la pantalla de Pedidos */}
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, background: iminAutoPrint ? "#dcfce7" : `${ACCENT}1a`, border: `1.5px solid ${iminAutoPrint ? "#16a34a" : ACCENT}`, borderRadius: 10, padding: "10px 12px", cursor: "pointer" }}>
              <input type="checkbox" checked={iminAutoPrint} onChange={(e) => { setIminAutoPrint(e.target.checked); setIminAutoPrintState(e.target.checked); }} style={{ width: 18, height: 18, marginTop: 2, flexShrink: 0, accentColor: "#16a34a" }} />
              <div>
                <div style={{ fontFamily: F, fontWeight: 700, fontSize: "0.86rem", color: "var(--adm-text)" }}>Imprimir pedidos de tienda online automáticamente en este equipo</div>
                <div style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", margin: "3px 0 0", lineHeight: 1.5 }}>
                  Enciéndelo <strong>solo en el equipo iMin que tiene la impresora</strong>. Ese equipo imprime las comandas de tienda online apenas llegan, <strong>aunque no tengas abierta la pantalla de Pedidos</strong>. Actívalo en <strong>un solo equipo</strong> del local para no duplicar. Imprime desde que lo activas; requiere Modo de impresión «Automática».
                </div>
              </div>
            </label>
            {/* App nativa «QC Impresión» (APK Android): imprime headless aunque QC esté minimizado. Usa el mismo token de la cola. */}
            <div style={{ borderTop: "1px solid var(--adm-card-border)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>App «QC Impresión» (Android)</p>
              <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
                Alternativa a imprimir por navegador: instala la app <strong>QC Impresión</strong> en este iMin y pega el token de abajo. Imprime las comandas <strong>aunque QuieroComer esté minimizado o uses otra app</strong>. Requiere Modo de impresión «Automática».
              </p>
              <a href={QC_IMIN_APK_URL} download style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "none", background: ACCENT, color: "#1a1a1a", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: "pointer", textDecoration: "none" }}>
                <Printer size={15} /> Descargar app (Android · .apk)
              </a>
              <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", lineHeight: 1.45, margin: 0 }}>
                Descárgala <strong>en el iMin</strong> y ábrela para instalar (permite «instalar apps desconocidas»). Luego pega el token y toca «Guardar y activar».
              </span>
              {cfg.printToken ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "8px 10px" }}>
                  <code style={{ flex: 1, minWidth: 0, fontFamily: "monospace", fontSize: "0.72rem", color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cfg.printToken}</code>
                  <button type="button" onClick={() => { navigator.clipboard?.writeText(cfg.printToken || "").then(() => toast.success("Token copiado")).catch(() => {}); }} style={{ padding: "5px 9px", borderRadius: 7, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>Copiar</button>
                </div>
              ) : (
                <button type="button" onClick={generatePrintToken} style={{ alignSelf: "flex-start", padding: "9px 14px", borderRadius: 10, border: "none", background: ACCENT, color: "#1a1a1a", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: "pointer" }}>Generar token</button>
              )}
            </div>
            <label style={{ display: "block" }}>
              <span style={lblStyle}>Conexión</span>
              <select value={iminConn} onChange={(e) => changeIminConn(e.target.value as "auto" | "SPI" | "USB" | "Bluetooth")} style={selStyle}>
                <option value="auto">Automática (recomendado)</option>
                <option value="SPI">SPI (M2, M2 Pro…)</option>
                <option value="USB">USB (D1, D4, Swift, Falcon…)</option>
                <option value="Bluetooth">Bluetooth integrado</option>
              </select>
              <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>Si no conecta en «Automática», elige el canal según el modelo. El ancho de papel se toma de «Ancho del papel» de arriba.</span>
            </label>
            <details>
              <summary style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", cursor: "pointer" }}>Avanzado · IP del servicio</summary>
              <input type="text" defaultValue={iminIp} onBlur={(e) => changeIminIp(e.target.value)} placeholder="127.0.0.1" style={{ ...selStyle, marginTop: 6 }} />
              <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>Normalmente 127.0.0.1 (el propio equipo). Cámbialo solo para imprimir en otro iMin de la red.</span>
            </details>
          </div>
        )}

        {cfg.printTransport === "agent" && cfg.printMode === "auto" && (
          <div style={{ borderTop: "1px solid var(--adm-card-border)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Automática por navegador (sin instalar nada)</p>
            <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
              Abre esta misma pantalla de <strong>Pedidos</strong> en el equipo del local con Chrome en modo kiosco (<code>--kiosk-printing</code>) y déjala abierta. Si prefieres imprimir sin navegador, usa el <strong>agente local</strong> de abajo.
            </p>
          </div>
        )}

        {/* Agente de impresión local (ESC/POS) */}
        {cfg.printTransport === "agent" && (
        <div style={{ borderTop: "1px solid var(--adm-card-border)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Agente de impresión local (ESC/POS)</p>
          <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
            Imprime directo en la térmica <strong>sin navegador</strong>, con corte automático. Respeta el <strong>Modo de impresión</strong> de arriba: en <strong>Automática</strong> imprime cada pedido nuevo al instante; en <strong>Manual</strong> o <strong>Desactivada</strong> NO auto-imprime y solo imprime cuando tocas <strong>Imprimir comanda</strong> en Pedidos.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label style={{ display: "block" }}>
              <span style={lblStyle}>Impresora del agente</span>
              <select value={cfg.printTarget} onChange={(e) => patchAndSave({ printTarget: e.target.value as "default" | "name" | "ip" })} style={selStyle}>
                <option value="default">Predeterminada de Windows</option>
                <option value="name">Por nombre exacto</option>
                <option value="ip">Por IP de red (directo, sin driver)</option>
              </select>
            </label>
            {cfg.printTarget === "name" && (
              <input type="text" value={cfg.printerName || ""} onChange={(e) => patch({ printerName: e.target.value })} onBlur={saveNow} placeholder="Nombre exacto, ej: POS-80" style={selStyle} />
            )}
            {cfg.printTarget === "ip" && (
              <>
                <input type="text" value={cfg.printerIp || ""} onChange={(e) => patch({ printerIp: e.target.value })} onBlur={saveNow} placeholder="IP de la impresora, ej: 192.168.1.50" style={selStyle} />
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
                  La impresora debe tener <strong>IP fija</strong> y aceptar ESC/POS por el puerto <strong>9100</strong> (RAW/JetDirect, lo normal en térmicas de red). Si usa otro puerto, ponlo así: <code>192.168.1.50:9100</code>. No necesita driver.
                </p>
              </>
            )}
          </div>

          {/* Impresora de cocina — solo si la comanda de cocina está activa */}
          {cfg.kitchenComanda && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid var(--adm-card-border)", paddingTop: 12 }}>
              <label style={{ display: "block" }}>
                <span style={lblStyle}>Impresora de cocina</span>
                <select value={cfg.kitchenPrintTarget} onChange={(e) => patchAndSave({ kitchenPrintTarget: e.target.value as "same" | "name" | "ip" })} style={selStyle}>
                  <option value="same">La misma de caja (una sola impresora)</option>
                  <option value="name">Otra impresora · por nombre exacto</option>
                  <option value="ip">Otra impresora · por IP de red</option>
                </select>
                <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 5, lineHeight: 1.45 }}>
                  Si el local tiene <strong>2 impresoras</strong>, elige acá la de cocina: la comanda de cocina saldrá por esta y la comanda normal (caja) por la impresora del agente de arriba. El nombre exacto lo puedes ver en el POS → <strong>Configuración → Impresora → Elegir impresora</strong>.
                </span>
              </label>
              {cfg.kitchenPrintTarget === "name" && (
                <input type="text" value={cfg.kitchenPrinterName || ""} onChange={(e) => patch({ kitchenPrinterName: e.target.value })} onBlur={saveNow} placeholder="Nombre exacto, ej: COCINA-80" style={selStyle} />
              )}
              {cfg.kitchenPrintTarget === "ip" && (
                <input type="text" value={cfg.kitchenPrinterIp || ""} onChange={(e) => patch({ kitchenPrinterIp: e.target.value })} onBlur={saveNow} placeholder="IP de la impresora de cocina, ej: 192.168.1.51" style={selStyle} />
              )}
            </div>
          )}

          {cfg.printToken ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "8px 10px" }}>
                <code style={{ flex: 1, minWidth: 0, fontFamily: "monospace", fontSize: "0.72rem", color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cfg.printToken}</code>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(cfg.printToken || "").then(() => toast.success("Token copiado")).catch(() => {}); }} style={{ padding: "5px 9px", borderRadius: 7, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>Copiar</button>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={downloadAgent} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "none", background: ACCENT, color: "#1a1a1a", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: "pointer" }}>
                  <Printer size={15} /> Descargar instalador (Windows)
                </button>
                <a href={POS_DRIVER_URL} download style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", textDecoration: "none" }}>
                  <Printer size={15} /> Descargar driver de impresora
                </a>
                <button type="button" onClick={testPrint} style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>Imprimir de prueba</button>
                <button type="button" onClick={generatePrintToken} style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>Regenerar token</button>
              </div>
              <p style={{ fontFamily: FB, fontSize: "0.7rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.55 }}>
                <strong>Driver de impresora:</strong> si la impresora térmica es nueva en ese Windows, instala primero el <strong>driver</strong> (se instala una vez) y asegúrate de que el nombre que le quede en Windows coincida con el de <em>Impresora del agente</em> (ej: <code>POS-80</code>). Luego instala el agente.
              </p>
              <p style={{ fontFamily: FB, fontSize: "0.7rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.55 }}>
                Guarda el archivo <code>instalar-agente-{fileSlug}.bat</code> en la PC Windows y <strong>haz doble clic</strong> (si aparece un aviso de Windows: <em>Más información → Ejecutar de todas formas</em>). El instalador crea el agente, lo deja corriendo <strong>junto al reloj</strong> y hace que <strong>arranque solo con Windows</strong>. Clic derecho en el ícono → <em>Imprimir prueba local</em>, <em>Desinstalar este agente</em> o <em>Salir</em>. Regenera el token si crees que se filtró (invalida el anterior).
              </p>
              <button type="button" onClick={downloadUninstaller} style={{ alignSelf: "flex-start", padding: 0, border: "none", background: "transparent", color: "var(--adm-text3)", fontFamily: FB, fontSize: "0.7rem", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>
                Descargar desinstalador (quita el agente del equipo Windows)
              </button>
            </>
          ) : (
            <button type="button" onClick={generatePrintToken} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>
              Generar token del agente
            </button>
          )}
        </div>
        )}
      </div>
    </section>
  );
}
