"use client";
import { useState, useEffect } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { toast } from "sonner";
import { TRACKING_TEXT_GROUPS, DEFAULT_TRACKING_TEXTS, type TrackingTexts } from "@/lib/ecommerce/trackingTexts";
import { supabase } from "@/lib/supabase";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const GOLD = "#F4A623";

type SyncResult = {
  planId: string;
  name: string;
  amountNet: number;
  amountIva: number;
  amountGross: number;
  action: "created" | "updated" | "no_change" | "error";
  previousAmount?: number;
  error?: string;
};

type SyncResponse = {
  ok: boolean;
  flowApiUrl: string;
  callbackUrl: string;
  results: SyncResult[];
};

const ACTION_LABEL: Record<SyncResult["action"], { label: string; color: string }> = {
  created: { label: "Creado", color: "#16a34a" },
  updated: { label: "Actualizado", color: "#2563eb" },
  no_change: { label: "Sin cambios", color: "var(--adm-text2)" },
  error: { label: "Error", color: "#dc2626" },
};

export default function AjustesPage() {
  const { isSuper } = useAdminSession();
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResponse | null>(null);
  const [googleKey, setGoogleKey] = useState("");
  const [keyLoaded, setKeyLoaded] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [bank, setBank] = useState({ bankName: "", accountType: "", accountNumber: "", rut: "", holder: "", email: "", instructions: "" });
  const [bankSaving, setBankSaving] = useState(false);
  const [tiers, setTiers] = useState<{ min: number; max: number; surcharge: number }[]>([]);
  const [tiersSaving, setTiersSaving] = useState(false);
  const [texts, setTexts] = useState<TrackingTexts>(DEFAULT_TRACKING_TEXTS);
  const [textsLoaded, setTextsLoaded] = useState(false);
  const [textsSaving, setTextsSaving] = useState(false);
  const [da, setDa] = useState({ apkUrl: "", latestVersion: "", minVersion: "", releaseNotes: "" });
  const [daLoaded, setDaLoaded] = useState(false);
  const [daSaving, setDaSaving] = useState(false);
  const [apkUploading, setApkUploading] = useState(false);
  const [delifastPaused, setDelifastPaused] = useState(false);
  const [delifastSaving, setDelifastSaving] = useState(false);
  const [adminNewDesign, setAdminNewDesign] = useState(false);
  const [designSaving, setDesignSaving] = useState(false);

  const fmt = (n: number) => `$${n.toLocaleString("es-CL")}`;

  const toggleDelifastPause = async () => {
    const val = !delifastPaused;
    setDelifastSaving(true);
    setDelifastPaused(val); // optimista
    try {
      const res = await fetch("/api/admin/platform-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ delifastTrackingPaused: val }) });
      if (!res.ok) { toast.error("No se pudo guardar"); setDelifastPaused(!val); }
      else toast.success(val ? "Seguimiento Delifast pausado" : "Seguimiento Delifast reanudado");
    } catch { toast.error("Error de conexión"); setDelifastPaused(!val); }
    setDelifastSaving(false);
  };

  // Enciende/apaga el diseño nuevo del admin (shadcn/Tremor). Al cambiar, recarga
  // para que el nuevo skin se aplique (el layout lee el flag al montar).
  const toggleAdminDesign = async () => {
    const val = !adminNewDesign;
    setDesignSaving(true);
    setAdminNewDesign(val); // optimista
    try {
      const res = await fetch("/api/admin/platform-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adminNewDesign: val }) });
      if (!res.ok) { toast.error("No se pudo guardar"); setAdminNewDesign(!val); setDesignSaving(false); return; }
      toast.success(val ? "Diseño nuevo activado" : "Diseño clásico restaurado");
      setTimeout(() => window.location.reload(), 500);
    } catch { toast.error("Error de conexión"); setAdminNewDesign(!val); setDesignSaving(false); }
  };

  useEffect(() => {
    fetch("/api/admin/platform-settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setGoogleKey(d.googleApiKey || ""); if (d.deliveryWalletBank) setBank((p) => ({ ...p, ...d.deliveryWalletBank })); if (Array.isArray(d.deliverySurchargeTiers)) setTiers(d.deliverySurchargeTiers); setDelifastPaused(d.delifastTrackingPaused === true); setAdminNewDesign(d.adminNewDesign === true); } })
      .catch(() => {})
      .finally(() => setKeyLoaded(true));
  }, []);

  const saveBank = async () => {
    setBankSaving(true);
    try {
      const res = await fetch("/api/admin/platform-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deliveryWalletBank: bank }) });
      if (!res.ok) { toast.error("No se pudo guardar"); setBankSaving(false); return; }
      toast.success("Datos de transferencia guardados");
    } catch { toast.error("Error de conexión"); }
    setBankSaving(false);
  };

  const saveTiers = async () => {
    const clean = tiers
      .map((t) => ({ min: Math.max(0, Math.round(Number(t.min) || 0)), max: Math.max(0, Math.round(Number(t.max) || 0)), surcharge: Math.max(0, Math.round(Number(t.surcharge) || 0)) }))
      .filter((t) => t.max >= t.min)
      .sort((a, b) => a.min - b.min);
    setTiersSaving(true);
    try {
      const res = await fetch("/api/admin/platform-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deliverySurchargeTiers: clean }) });
      if (!res.ok) { toast.error("No se pudo guardar"); setTiersSaving(false); return; }
      setTiers(clean);
      toast.success("Tramos de recargo guardados");
    } catch { toast.error("Error de conexión"); }
    setTiersSaving(false);
  };
  const addTier = () => {
    const last = tiers[tiers.length - 1];
    const min = last ? last.max + 1 : 1000;
    setTiers((p) => [...p, { min, max: min + 999, surcharge: 0 }]);
  };
  const updateTier = (i: number, field: "min" | "max" | "surcharge", value: number) => {
    setTiers((p) => p.map((t, idx) => (idx === i ? { ...t, [field]: value } : t)));
  };
  const removeTier = (i: number) => setTiers((p) => p.filter((_, idx) => idx !== i));

  useEffect(() => {
    fetch("/api/admin/tracking-texts")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setTexts(d); })
      .catch(() => {})
      .finally(() => setTextsLoaded(true));
  }, []);

  useEffect(() => {
    fetch("/api/admin/driver-app")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setDa({ apkUrl: d.apkUrl || "", latestVersion: d.latestVersion || "", minVersion: d.minVersion || "", releaseNotes: d.releaseNotes || "" }); })
      .catch(() => {})
      .finally(() => setDaLoaded(true));
  }, []);

  const uploadApk = async (file: File) => {
    if (!supabase) { toast.error("Storage no configurado"); return; }
    setApkUploading(true);
    try {
      const path = `apks/quierocomer-delivery-${Date.now()}.apk`;
      const { error } = await supabase.storage.from("fotos").upload(path, file, { contentType: "application/vnd.android.package-archive", upsert: true });
      if (error) { toast.error("Error al subir APK: " + error.message); setApkUploading(false); return; }
      const { data } = supabase.storage.from("fotos").getPublicUrl(path);
      setDa((p) => ({ ...p, apkUrl: data.publicUrl }));
      toast.success("APK subido — recuerda Guardar");
    } catch { toast.error("Error al subir el APK"); }
    setApkUploading(false);
  };

  const saveDriverApp = async () => {
    setDaSaving(true);
    try {
      const res = await fetch("/api/admin/driver-app", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(da) });
      if (!res.ok) { toast.error("No se pudo guardar"); setDaSaving(false); return; }
      toast.success("Configuración de la app guardada");
    } catch { toast.error("Error de conexión"); }
    setDaSaving(false);
  };

  const saveTexts = async () => {
    setTextsSaving(true);
    try {
      const res = await fetch("/api/admin/tracking-texts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(texts) });
      if (!res.ok) { toast.error("No se pudo guardar"); setTextsSaving(false); return; }
      toast.success("Textos de seguimiento guardados");
    } catch { toast.error("Error de conexión"); }
    setTextsSaving(false);
  };

  const saveKeys = async () => {
    setKeySaving(true);
    try {
      const res = await fetch("/api/admin/platform-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ googleApiKey: googleKey.trim() }) });
      if (!res.ok) { toast.error("No se pudo guardar"); setKeySaving(false); return; }
      toast.success("API keys guardadas");
    } catch { toast.error("Error de conexión"); }
    setKeySaving(false);
  };

  const handleSync = async () => {
    if (!confirm(
      "¿Sincronizar planes en Flow.cl con el monto BRUTO (neto + 19% IVA)?\n\n" +
      "Esto actualiza los planes en el dashboard de Flow para que cobren con IVA incluido. " +
      "Las suscripciones existentes pasarán a cobrar el nuevo monto en su próximo ciclo."
    )) return;
    setSyncing(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/billing/sync-flow-plans", { method: "POST" });
      const data: SyncResponse | { error: string } = await res.json();
      if (!res.ok && !("ok" in data)) {
        toast.error(("error" in data && data.error) || "Error al sincronizar");
        setSyncing(false);
        return;
      }
      setResult(data as SyncResponse);
      const ok = (data as SyncResponse).ok;
      if (ok) toast.success("Planes sincronizados en Flow");
      else toast.error("Algunos planes fallaron — revisa el detalle");
    } catch {
      toast.error("Error de conexión");
    }
    setSyncing(false);
  };

  if (!isSuper) {
    return <div style={{ padding: 32, color: "var(--adm-text2)", fontFamily: FB }}>Solo superadmin</div>;
  }

  return (
    <div style={{ padding: "24px 24px 60px", maxWidth: 760, fontFamily: FB }}>
      <h1 style={{ fontFamily: F, fontSize: "1.4rem", color: "#F4A623", margin: "0 0 4px" }}>Ajustes</h1>
      <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", margin: "0 0 28px" }}>Herramientas administrativas del sistema</p>

      {/* Diseño nuevo del admin (shadcn/Tremor) — interruptor maestro */}
      <div style={{ background: "var(--adm-card)", border: `1px solid ${adminNewDesign ? "rgba(244,166,35,0.5)" : "var(--adm-card-border)"}`, borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>✨ Diseño nuevo del admin (shadcn + Tremor)</h2>
            <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: 0 }}>
              Cambia TODO el panel admin al diseño nuevo (sidebar, tarjetas, gráficos). {adminNewDesign
                ? <strong style={{ color: "#F4A623" }}>Activado.</strong>
                : <strong style={{ color: "#4ade80" }}>Apagado: ves el diseño clásico actual, intacto.</strong>}
              {" "}Si no convence, apágalo y vuelve <strong style={{ color: "var(--adm-text)" }}>exactamente</strong> como estaba. (Al cambiar se recarga la página.)
            </p>
          </div>
          <button
            onClick={toggleAdminDesign}
            disabled={designSaving}
            title={adminNewDesign ? "Volver al clásico" : "Activar diseño nuevo"}
            style={{ width: 54, height: 30, borderRadius: 15, border: "none", cursor: designSaving ? "wait" : "pointer", position: "relative", flexShrink: 0, background: adminNewDesign ? "#F4A623" : "rgba(255,255,255,0.15)", transition: "background 0.2s", opacity: designSaving ? 0.6 : 1 }}
          >
            <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: adminNewDesign ? 27 : 3, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.4)" }} />
          </button>
        </div>
      </div>

      {/* API Keys de integraciones */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>API Keys de integraciones</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 16px" }}>
          Claves globales de la plataforma. La de Google se usa en <strong style={{ color: "var(--adm-text)" }}>Configuración → General → Dirección</strong> de los locales (autocompletado de direcciones).
        </p>

        <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Google API Key (Places / Geocoding)</label>
        <input
          value={googleKey}
          onChange={(e) => setGoogleKey(e.target.value)}
          placeholder={keyLoaded ? "AIzaSy…" : "Cargando…"}
          type="password"
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.82rem", outline: "none", marginBottom: 12 }}
        />
        <button onClick={saveKeys} disabled={keySaving || !keyLoaded} style={{
          padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8,
          fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: keySaving ? "wait" : "pointer", opacity: keySaving || !keyLoaded ? 0.6 : 1,
        }}>
          {keySaving ? "Guardando…" : "Guardar API keys"}
        </button>
      </div>

      {/* Seguimiento Delifast (worker) */}
      <div style={{ background: "var(--adm-card)", border: `1px solid ${delifastPaused ? "rgba(239,68,68,0.4)" : "var(--adm-card-border)"}`, borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>Seguimiento de repartidores (Delifast)</h2>
            <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: 0 }}>
              El worker <strong style={{ color: "var(--adm-text)" }}>consulta (scrapea)</strong> el panel de Delifast cada ~15s para actualizar el estado de los repartidores en el POS. {delifastPaused
                ? <strong style={{ color: "#ef4444" }}>Pausado: no estamos consultando a Delifast.</strong>
                : <strong style={{ color: "#4ade80" }}>Activo.</strong>}
              {" "}Pausa por completo ese scraping (p. ej. cuando Delifast ya nos manda su webhook, o para bajar carga). <strong style={{ color: "var(--adm-text)" }}>El webhook de Delifast sigue funcionando aunque esto esté pausado.</strong>
            </p>
          </div>
          <button
            onClick={toggleDelifastPause}
            disabled={delifastSaving}
            title={delifastPaused ? "Reanudar" : "Pausar"}
            style={{ width: 54, height: 30, borderRadius: 15, border: "none", cursor: delifastSaving ? "wait" : "pointer", position: "relative", flexShrink: 0, background: delifastPaused ? "#ef4444" : "rgba(255,255,255,0.15)", transition: "background 0.2s", opacity: delifastSaving ? 0.6 : 1 }}
          >
            <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: delifastPaused ? 27 : 3, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.4)" }} />
          </button>
        </div>
        <p style={{ fontSize: "0.76rem", color: "var(--adm-text3)", margin: "10px 0 0" }}>
          {delifastPaused ? "🔴 Scraping pausado" : "🟢 Scraping activo"} · el seguimiento del POS se alimenta del scraping y/o del webhook de Delifast; si ambos están apagados, muestra el último estado conocido.
        </p>
      </div>

      {/* Datos de transferencia · Saldo para delivery */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>Datos de transferencia · Saldo para delivery</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 16px" }}>
          Cuenta bancaria que ven los restaurantes en <strong style={{ color: "var(--adm-text)" }}>Centro de pedidos → Saldo para delivery</strong> para transferir y recargar su saldo prepago.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {([
            ["bankName", "Banco", "Banco de Chile"],
            ["accountType", "Tipo de cuenta", "Cuenta Corriente"],
            ["accountNumber", "N° de cuenta", "0001234567"],
            ["rut", "RUT", "76.123.456-7"],
            ["holder", "Titular", "QuieroComer SpA"],
            ["email", "Email", "pagos@quierocomer.com"],
          ] as const).map(([k, label, ph]) => (
            <div key={k}>
              <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>{label}</label>
              <input value={(bank as any)[k]} onChange={(e) => setBank((p) => ({ ...p, [k]: e.target.value }))} placeholder={ph}
                style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" }} />
            </div>
          ))}
        </div>
        <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", margin: "14px 0 6px" }}>Instrucciones (opcional)</label>
        <textarea value={bank.instructions} onChange={(e) => setBank((p) => ({ ...p, instructions: e.target.value }))} placeholder="Ej: Envía el comprobante al email con el nombre de tu local." rows={2}
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none", marginBottom: 12, resize: "vertical" }} />
        <button onClick={saveBank} disabled={bankSaving || !keyLoaded} style={{
          padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8,
          fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: bankSaving ? "wait" : "pointer", opacity: bankSaving || !keyLoaded ? 0.6 : 1,
        }}>
          {bankSaving ? "Guardando…" : "Guardar datos de transferencia"}
        </button>
      </div>

      {/* Recargo por repartidores externos (tramos) */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>Recargo por repartidores externos</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 16px" }}>
          Recargo que la plataforma cobra a los restaurantes cuando piden un repartidor externo (Uber / PedidosYa), según el <strong style={{ color: "var(--adm-text)" }}>costo del reparto</strong>. Se les muestra al cotizar y se descuenta junto con el despacho.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 70px 40px", gap: 8, alignItems: "center", marginBottom: 6, fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>
          <span>Desde ($)</span><span>Hasta ($)</span><span>Recargo ($)</span><span style={{ textAlign: "right" }}>%</span><span />
        </div>
        {tiers.length === 0 && <p style={{ fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "4px 0 10px" }}>Sin tramos. Agrega el primero abajo.</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {tiers.map((t, i) => {
            const pct = t.min > 0 ? Math.round((t.surcharge / t.min) * 1000) / 10 : 0;
            const tierInput: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none" };
            return (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 70px 40px", gap: 8, alignItems: "center" }}>
                <input type="number" value={t.min} onChange={(e) => updateTier(i, "min", Number(e.target.value))} style={tierInput} />
                <input type="number" value={t.max} onChange={(e) => updateTier(i, "max", Number(e.target.value))} style={tierInput} />
                <input type="number" value={t.surcharge} onChange={(e) => updateTier(i, "surcharge", Number(e.target.value))} style={tierInput} />
                <span style={{ textAlign: "right", fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "#F4A623" }}>{pct}%</span>
                <button onClick={() => removeTier(i)} title="Quitar tramo" style={{ border: "none", background: "transparent", color: "#ff6b6b", cursor: "pointer", fontSize: "1rem" }}>✕</button>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14, alignItems: "center" }}>
          <button onClick={addTier} style={{ padding: "9px 14px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "#eee", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>+ Agregar tramo</button>
          <button onClick={saveTiers} disabled={tiersSaving} style={{ padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: tiersSaving ? "wait" : "pointer", opacity: tiersSaving ? 0.6 : 1 }}>{tiersSaving ? "Guardando…" : "Guardar tramos"}</button>
        </div>
        <p style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", margin: "8px 0 0" }}>El % es el recargo sobre el monto base del tramo (recargo ÷ Desde). Si el costo supera el último tramo, se aplica el recargo del tramo más alto.</p>
      </div>

      {/* App de repartidores (QuieroComer Delivery) */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>App de repartidores · QuieroComer Delivery</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 18px" }}>
          Sube el APK y controla la versión. La app consulta esto y ofrece <strong style={{ color: "var(--adm-text)" }}>actualizar</strong> a los repartidores. Si su versión es menor a la <strong style={{ color: "var(--adm-text)" }}>mínima</strong>, se les exige actualizar.
        </p>

        {/* Subir APK */}
        <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Archivo APK</label>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: apkUploading ? "wait" : "pointer" }}>
            {apkUploading ? "Subiendo…" : da.apkUrl ? "Reemplazar APK" : "Subir APK"}
            <input type="file" accept=".apk,application/vnd.android.package-archive" style={{ display: "none" }} disabled={apkUploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadApk(f); e.currentTarget.value = ""; }} />
          </label>
          {da.apkUrl && <a href={da.apkUrl} target="_blank" rel="noreferrer" style={{ fontFamily: FB, fontSize: "0.78rem", color: "#F4A623", textDecoration: "none", wordBreak: "break-all" }}>Ver APK actual ↗</a>}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
          <div>
            <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Versión actual (latest)</label>
            <input value={da.latestVersion} onChange={(e) => setDa((p) => ({ ...p, latestVersion: e.target.value }))} placeholder="0.2.4" style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.82rem", outline: "none" }} />
          </div>
          <div>
            <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Versión mínima requerida</label>
            <input value={da.minVersion} onChange={(e) => setDa((p) => ({ ...p, minVersion: e.target.value }))} placeholder="0.2.0" style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.82rem", outline: "none" }} />
          </div>
        </div>
        <label style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Notas de la versión</label>
        <textarea value={da.releaseNotes} onChange={(e) => setDa((p) => ({ ...p, releaseNotes: e.target.value }))} rows={2} placeholder="Mejoras y correcciones." style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.85rem", outline: "none", resize: "vertical", marginBottom: 14 }} />

        <button onClick={saveDriverApp} disabled={daSaving || !daLoaded || apkUploading} style={{ padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: daSaving ? "wait" : "pointer", opacity: daSaving || !daLoaded || apkUploading ? 0.6 : 1 }}>
          {daSaving ? "Guardando…" : "Guardar configuración de la app"}
        </button>

        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
          <p style={{ fontSize: "0.8rem", color: "var(--adm-text2)", margin: "0 0 6px" }}>
            <strong style={{ color: "var(--adm-text)" }}>Link de descarga para los repartidores</strong> (compártelo por WhatsApp; no necesitan el admin):
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <a href="/descargar-app" target="_blank" rel="noreferrer" style={{ fontFamily: "monospace", fontSize: "0.82rem", color: "#F4A623", textDecoration: "none" }}>quierocomer.com/descargar-app ↗</a>
            <button onClick={() => { navigator.clipboard?.writeText("https://quierocomer.com/descargar-app").then(() => toast.success("Link copiado")).catch(() => {}); }} style={{ padding: "5px 10px", borderRadius: 7, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>Copiar</button>
          </div>
          <p style={{ fontSize: "0.72rem", color: "var(--adm-text2)", margin: "8px 0 0" }}>Recuerda tocar <strong style={{ color: "var(--adm-text2)" }}>Guardar</strong> arriba después de subir un APK, o el link no mostrará la descarga.</p>
        </div>
      </div>

      {/* Sync Flow Plans */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>Sincronizar planes Flow.cl</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 14px" }}>
          Crea o actualiza los planes en Flow con el monto BRUTO (neto + 19% IVA).
          Los precios netos viven en <code style={{ background: "#000", padding: "1px 6px", borderRadius: 3, color: "#F4A623" }}>plans-config.ts</code> —
          este botón los empuja a Flow para que los cobros mensuales ya incluyan IVA.
        </p>

        <button onClick={handleSync} disabled={syncing} style={{
          padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8,
          fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: syncing ? "wait" : "pointer",
        }}>
          {syncing ? "Sincronizando…" : "Sincronizar planes en Flow"}
        </button>

        {result && (
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--adm-card-border)" }}>
            <p style={{ fontSize: "0.75rem", color: "var(--adm-text2)", margin: "0 0 4px" }}>
              Endpoint: <span style={{ color: "var(--adm-text2)" }}>{result.flowApiUrl}</span>
            </p>
            <p style={{ fontSize: "0.75rem", color: "var(--adm-text2)", margin: "0 0 14px" }}>
              Callback: <span style={{ color: "var(--adm-text2)" }}>{result.callbackUrl}</span>
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {result.results.map((r) => {
                const status = ACTION_LABEL[r.action];
                return (
                  <div key={r.planId} style={{ background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "12px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 }}>
                      <span style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 600, color: "var(--adm-text)" }}>
                        {r.name} <span style={{ color: "var(--adm-text2)", fontWeight: 400, fontSize: "0.75rem" }}>({r.planId})</span>
                      </span>
                      <span style={{ fontFamily: F, fontSize: "0.7rem", fontWeight: 700, color: status.color, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                        {status.label}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.78rem", color: "#bbb", margin: 0 }}>
                      Neto {fmt(r.amountNet)} + IVA {fmt(r.amountIva)} = <strong style={{ color: "#F4A623" }}>{fmt(r.amountGross)}</strong>
                      {r.previousAmount !== undefined && r.previousAmount !== r.amountGross && (
                        <span style={{ color: "var(--adm-text2)" }}> · antes: {fmt(r.previousAmount)}</span>
                      )}
                    </p>
                    {r.error && <p style={{ fontSize: "0.78rem", color: "#ef4444", margin: "6px 0 0" }}>{r.error}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Textos del seguimiento del pedido */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 22, marginBottom: 16 }}>
        <h2 style={{ fontFamily: F, fontSize: "1rem", color: "var(--adm-text)", margin: "0 0 6px" }}>Textos del seguimiento del pedido</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 18px" }}>
          Todo lo que ve el cliente en su página de seguimiento (<code style={{ background: "#000", padding: "1px 6px", borderRadius: 3, color: "#F4A623" }}>/pedido/…</code>, el link que llega por correo), en cada estado. Aplica a todos los locales. Deja un campo vacío para usar el texto por defecto.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {TRACKING_TEXT_GROUPS.map((grp) => (
            <div key={grp.group}>
              <h3 style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "#F4A623", textTransform: "uppercase", letterSpacing: "0.5px", margin: "0 0 10px" }}>{grp.group}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {grp.fields.map((f) => (
                  <label key={f.key} style={{ display: "block" }}>
                    <span style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", fontWeight: 600, color: "var(--adm-text2)", marginBottom: 5 }}>{f.label}</span>
                    {f.multiline ? (
                      <textarea
                        value={texts[f.key]}
                        onChange={(e) => setTexts((p) => ({ ...p, [f.key]: e.target.value }))}
                        placeholder={textsLoaded ? DEFAULT_TRACKING_TEXTS[f.key] : "Cargando…"}
                        rows={2}
                        style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.85rem", outline: "none", resize: "vertical" }}
                      />
                    ) : (
                      <input
                        value={texts[f.key]}
                        onChange={(e) => setTexts((p) => ({ ...p, [f.key]: e.target.value }))}
                        placeholder={textsLoaded ? DEFAULT_TRACKING_TEXTS[f.key] : "Cargando…"}
                        style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.85rem", outline: "none" }}
                      />
                    )}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button onClick={saveTexts} disabled={textsSaving || !textsLoaded} style={{
            padding: "10px 18px", background: GOLD, color: "#1a1a1a", border: "none", borderRadius: 8,
            fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: textsSaving ? "wait" : "pointer", opacity: textsSaving || !textsLoaded ? 0.6 : 1,
          }}>
            {textsSaving ? "Guardando…" : "Guardar textos"}
          </button>
          <button onClick={() => setTexts({ ...DEFAULT_TRACKING_TEXTS })} disabled={textsSaving} style={{
            padding: "10px 18px", background: "transparent", color: "var(--adm-text2)", border: "1px solid var(--adm-card-border)", borderRadius: 8,
            fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: "pointer",
          }}>
            Restaurar por defecto
          </button>
        </div>
      </div>
    </div>
  );
}
