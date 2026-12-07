"use client";
import { useState, useEffect, useMemo } from "react";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { toast } from "sonner";
import { pickUi } from "@/components/v2/pick";
import MiSuscripcionV2 from "@/components/v2/suscripcion/MiSuscripcion";

const F = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const FB = F;
const FM = "'Courier New','Menlo',monospace";
const GOLD = "#eca31c";
const IVA = 0.19;
const BASE_FONT: React.CSSProperties = { fontFamily: F };

type Tab = "subscription" | "payments" | "billing";
type PlanItem = { id: string; name: string; price: number; features: string[]; categoryId?: string; recommended?: boolean; highlightedFeatures?: string[]; subtitle?: string };
type SubItem = { itemId: string; itemType: string; categoryId: string | null; status: string; name: string; price: number; priceOverride: number | null; catalogPrice: number };
type BillingTotal = { items: SubItem[]; subtotal: number; discount: number; totalNet: number; totalGross: number; customPrice: number | null };

interface SubData {
  restaurant: {
    id: string; name: string; plan: string;
    subscriptionStatus: string; currentPeriodEnd: string | null;
    lastPaymentAt: string | null; trialEndsAt: string | null;
    billingExempt: boolean; billingCustomPrice: number | null;
    billingDiscount: number | null; billingDiscountType: string | null;
    hasAutoRenewal: boolean;
  };
  subscriptions: SubItem[];
  billing: BillingTotal;
  catalog: { plans: PlanItem[]; addons: PlanItem[]; categories: { id: string; title: string; subtitle?: string }[]; headings: any };
  payments: { id: string; date: string; method: string; amount: number; plan: string | null }[];
  invoices: { id: string; periodo: string | null; pdfUrl: string | null; date: string; amount: number }[];
  billingInfo: { rut: string | null; companyName: string | null; giro: string | null; address: string | null; city: string | null; email: string | null; contactName: string | null; phone: string | null };
}

const clp = (n: number) => "$" + Math.abs(Math.round(n)).toLocaleString("es-CL");
const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" }) : "—";

const MODULE_ICONS: Record<string, string> = {
  "carta-qr": "📱", "pedidos-wa": "💬", "loyalty": "🎁", "apps-delivery": "🚗",
  "repartidores": "🚴", "mesas": "🍽️", "recuperacion": "📧", "boletas": "🧾",
};

function SuscripcionPage() {
  const { selectedRestaurantId } = usePanelSession();
  const [tab, setTab] = useState<Tab>("subscription");
  const [data, setData] = useState<SubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<PlanItem | null>(null);

  // Local state for changes
  const [selectedPos, setSelectedPos] = useState<string | null>(null);
  const [selectedStore, setSelectedStore] = useState<string | null>(null);
  const [selectedMods, setSelectedMods] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedRestaurantId) return;
    setLoading(true);
    fetch(`/api/billing/subscription-data?restaurantId=${selectedRestaurantId}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) return;
        // El dominio .cl se cobra al año (o gratis con pago anual): solo se contrata en el diseño nuevo.
        d.catalog.addons = d.catalog.addons.filter((a: PlanItem) => a.id !== "dominio");
        setData(d);
        // Init local state from active subscriptions
        const activeIds = new Set(d.subscriptions.map((s: SubItem) => s.itemId));
        const posPlans = d.catalog.plans.filter((p: PlanItem) => !p.categoryId || p.categoryId === "__plans");
        const storePlans = d.catalog.plans.filter((p: PlanItem) => p.categoryId === "tienda-online");
        setSelectedPos(posPlans.find((p: PlanItem) => activeIds.has(p.id))?.id || null);
        setSelectedStore(storePlans.find((p: PlanItem) => activeIds.has(p.id))?.id || null);
        const mods: Record<string, boolean> = {};
        for (const a of d.catalog.addons) mods[a.id] = activeIds.has(a.id);
        setSelectedMods(mods);
        setDirty(false);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedRestaurantId]);

  // Computed new total
  const newTotal = useMemo(() => {
    if (!data) return { items: [] as { name: string; price: number }[], net: 0, tax: 0, gross: 0 };
    const items: { name: string; price: number }[] = [];
    const posPlans = data.catalog.plans.filter(p => !p.categoryId || p.categoryId === "__plans");
    const storePlans = data.catalog.plans.filter(p => p.categoryId === "tienda-online");
    if (selectedPos) { const p = posPlans.find(x => x.id === selectedPos); if (p) items.push({ name: "POS · " + p.name, price: p.price }); }
    if (selectedStore) { const p = storePlans.find(x => x.id === selectedStore); if (p) items.push({ name: "Tienda · " + p.name, price: p.price }); }
    for (const a of data.catalog.addons) { if (selectedMods[a.id]) items.push({ name: a.name, price: a.price }); }
    const net = items.reduce((s, i) => s + i.price, 0);
    const tax = Math.round(net * IVA);
    return { items, net, tax, gross: net + tax };
  }, [data, selectedPos, selectedStore, selectedMods]);

  // Determine if this is an upgrade, downgrade, or new
  const isUpgrade = dirty && newTotal.net > (data?.billing.totalNet ?? 0);
  const isNew = dirty && (data?.billing.totalNet ?? 0) === 0 && newTotal.net > 0;
  const buttonLabel = saving ? "Procesando..." : isUpgrade ? `Pagar ${clp(newTotal.gross)}` : dirty ? "Guardar cambios" : "Renovar / Pagar";

  const handleSave = async () => {
    if (!data || !selectedRestaurantId) return;
    setSaving(true);
    const items: { itemId: string; itemType: string; categoryId: string | null }[] = [];
    if (selectedPos) items.push({ itemId: selectedPos, itemType: "plan", categoryId: "__plans" });
    if (selectedStore) items.push({ itemId: selectedStore, itemType: "plan", categoryId: "tienda-online" });
    for (const [id, on] of Object.entries(selectedMods)) { if (on) items.push({ itemId: id, itemType: "addon", categoryId: null }); }

    try {
      const res = await fetch("/api/billing/subscription-pay", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: selectedRestaurantId, items }),
      });
      const d = await res.json();
      if (!res.ok) { toast.error(d.error || "Error"); setSaving(false); return; }

      if (d.action === "pay" && d.url) {
        // Redirect to Flow for payment
        toast.info("Redirigiendo a pagar...");
        window.location.href = d.url;
        return;
      }
      if (d.action === "trial") {
        toast.success("¡Trial de 7 días activado! Disfruta todos los servicios.");
        setDirty(false);
        window.location.reload();
        return;
      }
      // Downgrade or no-change
      toast.success("Cambios guardados. Se aplican en tu próximo ciclo.");
      setDirty(false);
    } catch { toast.error("Error de conexión"); }
    setSaving(false);
  };

  if (!selectedRestaurantId) return null;
  if (loading) return <p style={{ fontFamily: FB, color: "#999", textAlign: "center", padding: "60px 0" }}>Cargando...</p>;
  if (!data) return <p style={{ fontFamily: FB, color: "#999", textAlign: "center", padding: "60px 0" }}>No se pudo cargar la suscripción</p>;

  const r = data.restaurant;
  const posPlans = data.catalog.plans.filter(p => !p.categoryId || p.categoryId === "__plans");
  const storePlans = data.catalog.plans.filter(p => p.categoryId === "tienda-online");
  const ordersUsed = (r as any).ordersThisMonth || 0;
  const orderLimit = selectedStore === "tienda-alto" ? null : selectedStore === "tienda-crecer" ? 500 : selectedStore === "tienda-pequeno" ? 100 : null;
  const orderPct = orderLimit ? Math.round((ordersUsed / orderLimit) * 100) : 0;
  const statusLabel = r.subscriptionStatus === "ACTIVE" ? "Activa" : r.subscriptionStatus === "TRIALING" ? "Trial" : r.subscriptionStatus === "CANCELED" ? "Cancelada" : "Inactiva";
  const statusColor = r.subscriptionStatus === "ACTIVE" ? "#237a49" : r.subscriptionStatus === "TRIALING" ? "#92400e" : "#b64b4b";
  const statusBg = r.subscriptionStatus === "ACTIVE" ? "#e7f6ed" : r.subscriptionStatus === "TRIALING" ? "#fef3c7" : "#fef2f2";

  const markDirty = () => setDirty(true);

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", fontFamily: F }}>
      <style>{`
        .sub-layout { display: grid; grid-template-columns: minmax(0,1fr) 300px; gap: 20px; align-items: start; }
        .sub-sidebar { position: sticky; top: 20px; }
        .sub-mobile-pay { display: none; }
        .sub-modules-grid { grid-template-columns: 1fr 1fr; }
        .sub-plans-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
        .sub-tabs { gap: 30px; }
        @media (max-width: 767px) {
          .sub-layout { grid-template-columns: 1fr !important; }
          .sub-sidebar { position: static !important; order: 10; }
          .sub-mobile-pay { display: block !important; }
          .sub-modules-grid { grid-template-columns: 1fr !important; }
          .sub-plans-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .sub-billing-fields { grid-template-columns: 1fr !important; }
          .sub-tabs { gap: 0 !important; justify-content: space-between !important; }
          .sub-tabs button { font-size: 12px !important; }
        }
      `}</style>

      {/* Header */}
      <h1 style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-.3px", margin: "0 0 4px", color: "var(--adm-text,#111)" }}>Mi suscripción</h1>
      <p style={{ color: "#747b86", margin: "0 0 16px", fontSize: 13, lineHeight: 1.5 }}>Administra tus servicios y personaliza las herramientas de tu restaurante.</p>

      {/* Tabs */}
      <div className="sub-tabs" style={{ display: "flex", borderBottom: "1px solid #e0e3e8", marginBottom: 20 }}>
        {([["subscription", "Mi suscripción"], ["payments", "Historial pagos"], ["billing", "Facturación"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} style={{
            background: "none", border: "none", padding: "12px 0", fontSize: 13, fontWeight: 600, cursor: "pointer",
            color: tab === k ? "#222" : "#747b86",
            borderBottom: tab === k ? `3px solid ${GOLD}` : "3px solid transparent",
            fontFamily: F,
          }}>{label}</button>
        ))}
      </div>

      {/* ═══ TAB: SUBSCRIPTION ═══ */}
      {tab === "subscription" && (<>
        {/* Mobile: payment block first */}
        <div className="sub-mobile-pay" style={{ marginBottom: 20 }}>
          <div style={{ background: "#fff", border: "1px solid #e2e5e9", borderRadius: 13, padding: "16px 18px", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: "#747b86" }}>Total mensual</div>
                <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-1px" }}>{clp(newTotal.gross)}</div>
                <div style={{ fontSize: 11, color: "#747b86" }}>IVA incluido</div>
              </div>
              <span style={{ background: statusBg, color: statusColor, borderRadius: 20, padding: "5px 10px", fontSize: 11, fontWeight: 650 }}>{statusLabel}</span>
            </div>
            {newTotal.items.length > 0 && (
              <div style={{ borderTop: "1px solid #ebedf0", paddingTop: 8, marginTop: 4 }}>
                {newTotal.items.map((it, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#555", padding: "3px 0" }}>
                    <span>{it.name}</span><b>{clp(it.price)}</b>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button onClick={handleSave} disabled={!dirty || saving} style={{
                flex: 1, padding: "12px", borderRadius: 9, border: "none", fontWeight: 700, fontSize: 14, fontFamily: F,
                background: dirty ? GOLD : "#e9eaec", color: dirty ? "#fff" : "#8c929a", cursor: dirty ? "pointer" : "default",
              }}>
                {buttonLabel}
              </button>
            </div>
            {r.currentPeriodEnd && <div style={{ fontSize: 11, color: "#747b86", marginTop: 8, textAlign: "center" }}>Próximo cobro: {fmtDate(r.currentPeriodEnd)}</div>}
          </div>
        </div>

        <div className="sub-layout">
          <div>
            {/* POS Plans */}
            <section style={{ marginBottom: 28 }}>
              <h2 style={{ fontSize: 15, margin: "0 0 4px", letterSpacing: "-.2px" }}>Punto de venta (POS)</h2>
              <p style={{ color: "#747b86", margin: "0 0 12px", lineHeight: 1.4, fontSize: 12 }}>Gestiona las ventas y la operación de tu local.</p>
              <div className="sub-plans-grid" style={{ display: "grid", gap: 8 }}>
                <PlanCard name="Sin POS" price={0} desc="Sin punto de venta" selected={!selectedPos} onClick={() => { setSelectedPos(null); markDirty(); }} />
                {posPlans.map(p => (
                  <PlanCard key={p.id} name={p.name} price={p.price} desc={p.features[0] || ""} selected={selectedPos === p.id}
                    onClick={() => { setSelectedPos(p.id); markDirty(); }} onDetail={() => setDetail(p)} />
                ))}
              </div>
            </section>

            {/* Store Plans */}
            <section style={{ marginBottom: 28 }}>
              <h2 style={{ fontSize: 15, margin: "0 0 4px", letterSpacing: "-.2px" }}>Tienda online</h2>
              <p style={{ color: "#747b86", margin: "0 0 12px", lineHeight: 1.4, fontSize: 12 }}>Recibe pedidos directamente desde tu propia tienda.</p>
              <div className="sub-plans-grid" style={{ display: "grid", gap: 8 }}>
                <PlanCard name="Sin tienda" price={0} desc="Sin tienda online" selected={!selectedStore} onClick={() => { setSelectedStore(null); markDirty(); }} />
                {storePlans.map(p => (
                  <PlanCard key={p.id} name={p.name} price={p.price} desc={p.features[0] || ""} selected={selectedStore === p.id}
                    onClick={() => { setSelectedStore(p.id); markDirty(); }} onDetail={() => setDetail(p)} />
                ))}
              </div>
            </section>

            {/* Order usage bar */}
            {selectedStore && (
              <div style={{ background: "#fff", border: "1px solid #e2e5e9", borderRadius: 10, padding: "12px 16px", marginBottom: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#747b86", textTransform: "uppercase", letterSpacing: ".5px" }}>Pedidos este mes</span>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>
                    {ordersUsed}{orderLimit ? <span style={{ color: "#747b86", fontWeight: 400 }}> / {orderLimit}</span> : <span style={{ color: "#16a34a", fontWeight: 600 }}> ilimitado</span>}
                  </span>
                </div>
                {orderLimit && (
                  <div style={{ width: "100%", height: 6, background: "#f0f0f0", borderRadius: 99, overflow: "hidden" }}>
                    <div style={{ height: "100%", borderRadius: 99, width: `${Math.min(100, orderPct)}%`, background: orderPct >= 90 ? "#ef4444" : orderPct >= 70 ? "#f59e0b" : "#16a34a", transition: "width .3s" }} />
                  </div>
                )}
                {orderLimit && orderPct >= 80 && (
                  <p style={{ fontSize: 11, color: "#ef4444", fontWeight: 600, marginTop: 6 }}>⚠ Estás al {orderPct}% del límite. Considera subir de plan.</p>
                )}
              </div>
            )}

            {/* Modules */}
            <section style={{ marginBottom: 28 }}>
              <h2 style={{ fontSize: 15, margin: "0 0 4px", letterSpacing: "-.2px" }}>Módulos adicionales</h2>
              <p style={{ color: "#747b86", margin: "0 0 12px", lineHeight: 1.4, fontSize: 12 }}>Complementa tu plan con las herramientas que necesitas.</p>
              <div className="sub-modules-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {data.catalog.addons.map(a => (
                  <div key={a.id} onClick={() => setDetail(a)} style={{
                    background: "#fff", border: "1px solid #e2e5e9", borderRadius: 13, padding: 15,
                    display: "grid", gridTemplateColumns: "38px 1fr auto", gap: 11, alignItems: "start",
                    cursor: "pointer", transition: "border-color .15s, box-shadow .15s", fontFamily: F,
                  }}>
                    <div style={{ width: 38, height: 38, background: "#f4f5f7", borderRadius: 10, display: "grid", placeItems: "center", fontSize: 18 }}>
                      {MODULE_ICONS[a.id] || "📦"}
                    </div>
                    <div>
                      <h3 style={{ fontSize: 14, margin: "1px 0 5px", fontWeight: 700 }}>{a.name}</h3>
                      <p style={{ fontSize: 12, color: "#747b86", margin: 0, minHeight: 36, lineHeight: 1.5 }}>{a.features.slice(0, 2).join(", ")}</p>
                      <b style={{ display: "block", marginTop: 9 }}>{clp(a.price)} <small style={{ fontWeight: 400, color: "#777" }}>/mes</small></b>
                      <span style={{ fontSize: 11, color: GOLD, fontWeight: 700, marginTop: 6, display: "block" }}>Ver detalle →</span>
                    </div>
                    <button onClick={e => { e.stopPropagation(); setSelectedMods(p => ({ ...p, [a.id]: !p[a.id] })); markDirty(); }}
                      style={{ width: 38, height: 22, borderRadius: 11, border: "none", cursor: "pointer", position: "relative", flexShrink: 0, marginTop: 2, background: selectedMods[a.id] ? GOLD : "#cdd2d9", transition: "background .2s" }}>
                      <div style={{ width: 16, height: 16, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: selectedMods[a.id] ? 19 : 3, transition: "left .2s", boxShadow: "0 1px 3px rgba(0,0,0,.2)" }} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Sidebar Summary */}
          <aside className="sub-sidebar" style={{ background: "#fff", border: "1px solid #e2e5e9", borderRadius: 13, padding: 22, position: "sticky", top: 20, boxShadow: "0 4px 18px rgba(32,36,44,0.025)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: 19, margin: 0 }}>Tu suscripción</h2>
              <span style={{ background: statusBg, color: statusColor, borderRadius: 20, padding: "5px 10px", fontSize: 11, fontWeight: 650 }}>{statusLabel}</span>
            </div>
            <div style={{ borderTop: "1px solid #ebedf0", margin: "18px 0" }} />
            <div style={{ fontSize: 12, color: "#747b86" }}>Total mensual</div>
            <div style={{ fontSize: 28, fontWeight: 780, letterSpacing: "-1px", margin: "4px 0" }}>{clp(newTotal.gross)}</div>
            <div style={{ fontSize: 12, color: "#747b86" }}>CLP / mes · IVA incluido</div>
            <div style={{ borderTop: "1px solid #ebedf0", margin: "18px 0" }} />

            {/* Line items */}
            {newTotal.items.length > 0 ? newTotal.items.map((it, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: "12px 0", fontSize: 13 }}>
                <span>{it.name}</span><b>{clp(it.price)}</b>
              </div>
            )) : <p style={{ color: "#747b86", margin: "12px 0", fontSize: 13 }}>No hay servicios seleccionados.</p>}

            <div style={{ borderTop: "1px solid #ebedf0", margin: "18px 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", margin: "12px 0", fontSize: 13 }}><span style={{ color: "#747b86" }}>Subtotal neto</span><b>{clp(newTotal.net)}</b></div>
            <div style={{ display: "flex", justifyContent: "space-between", margin: "12px 0", fontSize: 13 }}><span style={{ color: "#747b86" }}>IVA (19%)</span><b>{clp(newTotal.tax)}</b></div>
            <div style={{ borderTop: "1px solid #ebedf0", margin: "18px 0" }} />

            <div style={{ display: "flex", justifyContent: "space-between", margin: "12px 0", fontSize: 13 }}><span>Próximo cobro</span><b>{fmtDate(r.currentPeriodEnd)}</b></div>

            {/* Auto-pay toggle */}
            <div style={{ borderTop: "1px solid #ebedf0", margin: "18px 0" }} />
            <button onClick={() => {
              if (r.hasAutoRenewal) { toast.info("Pago automático activo"); }
              else { toast.info("Redirigiendo a Flow para registrar tarjeta..."); }
            }} style={{
              width: "100%", padding: "10px 14px", borderRadius: 8, border: `1px solid ${r.hasAutoRenewal ? "#bbf7d0" : "#dfe2e6"}`,
              background: "white", color: r.hasAutoRenewal ? "#237a49" : GOLD, fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 8,
            }}>
              {r.hasAutoRenewal ? "✓ Pago automático activado" : "Activar pago automático"}
            </button>

            {dirty && <p style={{ margin: "12px 0", color: "#8a641c", fontSize: 12 }}>Tienes cambios sin guardar.</p>}
            <button onClick={handleSave} disabled={!dirty || saving} style={{
              width: "100%", padding: "13px 16px", borderRadius: 9, border: "none", fontWeight: 700, fontSize: 14,
              background: dirty ? GOLD : "#e9eaec", color: dirty ? "#fff" : "#8c929a", cursor: dirty ? "pointer" : "default",
            }}>
              {buttonLabel}
            </button>
            <div style={{ marginTop: 18, textAlign: "center", fontSize: 12, color: "#747b86" }}>Puedes modificar tu suscripción cuando quieras.</div>
          </aside>
        </div>
      </>)}

      {/* ═══ TAB: PAYMENTS ═══ */}
      {tab === "payments" && (
        <div style={{ background: "#fff", border: "1px solid #e2e5e9", borderRadius: 13, padding: "16px 18px", fontFamily: F }}>
          <h2 style={{ fontSize: 15, margin: "0 0 4px", fontWeight: 700 }}>Historial de pagos</h2>
          <p style={{ color: "#747b86", margin: "0 0 14px", fontSize: 12 }}>Consulta tus pagos anteriores.</p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "10px 8px", borderBottom: "1px solid #eee", color: "#727985", fontSize: 11, fontWeight: 600 }}>Fecha</th>
                  <th style={{ textAlign: "left", padding: "10px 8px", borderBottom: "1px solid #eee", color: "#727985", fontSize: 11, fontWeight: 600 }}>Concepto</th>
                  <th style={{ textAlign: "right", padding: "10px 8px", borderBottom: "1px solid #eee", color: "#727985", fontSize: 11, fontWeight: 600 }}>Monto</th>
                  <th style={{ textAlign: "center", padding: "10px 8px", borderBottom: "1px solid #eee", color: "#727985", fontSize: 11, fontWeight: 600 }}></th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map(p => (
                  <tr key={p.id}>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontSize: 13, color: "#555" }}>{fmtDate(p.date)}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontSize: 13 }}>Pago mensual — {p.method}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontFamily: FM, fontWeight: 700, fontSize: 13, textAlign: "right" }}>{clp(p.amount)}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", textAlign: "center" }}><span style={{ background: "#e7f6ed", color: "#237a49", borderRadius: 20, padding: "3px 8px", fontSize: 10, fontWeight: 650 }}>Pagado</span></td>
                  </tr>
                ))}
                {data.invoices.filter(i => i.pdfUrl).map(i => (
                  <tr key={i.id}>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontSize: 13, color: "#555" }}>{fmtDate(i.date)}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontSize: 13 }}>Factura {i.periodo}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", fontFamily: FM, fontWeight: 700, fontSize: 13, textAlign: "right" }}>{i.amount ? clp(i.amount) : "—"}</td>
                    <td style={{ padding: "10px 8px", borderBottom: "1px solid #f5f5f5", textAlign: "center" }}>
                      <a href={i.pdfUrl!} target="_blank" rel="noreferrer" style={{ fontSize: 10, color: GOLD, fontWeight: 700, padding: "3px 8px", border: `1px solid ${GOLD}40`, borderRadius: 6, textDecoration: "none" }}>PDF</a>
                    </td>
                  </tr>
                ))}
                {data.payments.length === 0 && data.invoices.length === 0 && (
                  <tr><td colSpan={4} style={{ padding: "32px 8px", textAlign: "center", color: "#999", fontSize: 13 }}>Sin pagos registrados</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══ TAB: BILLING ═══ */}
      {tab === "billing" && (
        <div style={{ background: "#fff", border: "1px solid #e2e5e9", borderRadius: 13, padding: "16px 18px", fontFamily: F }}>
          <h2 style={{ fontSize: 15, margin: "0 0 4px", fontWeight: 700 }}>Datos de facturación</h2>
          <p style={{ color: "#747b86", margin: "0 0 14px", fontSize: 12 }}>Información tributaria de tu restaurante.</p>
          <BillingForm restaurantId={selectedRestaurantId} initial={data.billingInfo} />

          <div style={{ borderTop: "1px solid #ebedf0", margin: "20px 0" }} />
          <h2 style={{ fontSize: 15, margin: "0 0 4px", fontWeight: 700 }}>Método de pago</h2>
          <p style={{ color: "#747b86", margin: "0 0 12px", fontSize: 12 }}>Pago automático mediante Flow.</p>
          <button onClick={() => toast.info("Redirigiendo a Flow para registrar nueva tarjeta...")} style={{
            background: "white", border: "1px solid #dfe2e6", borderRadius: 8, padding: "9px 14px", color: "#343943", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: F,
          }}>Cambiar método de pago</button>

          <div style={{ borderTop: "1px solid #ebedf0", margin: "20px 0" }} />
          <h2 style={{ fontSize: 15, margin: "0 0 4px", fontWeight: 700 }}>Cancelar suscripción</h2>
          <p style={{ color: "#747b86", margin: "0 0 12px", fontSize: 12, lineHeight: 1.5 }}>
            Al cancelar, seguirás con acceso hasta el fin del período actual{r.currentPeriodEnd ? ` (${fmtDate(r.currentPeriodEnd)})` : ""}. Después tu cuenta pasa a plan gratuito.
          </p>
          <div style={{ padding: 14, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10 }}>
            <p style={{ fontSize: 12, color: "#991b1b", margin: "0 0 10px", lineHeight: 1.4 }}><strong>¿Estás seguro?</strong> Perderás acceso a los módulos contratados al finalizar el período.</p>
            <button onClick={() => {
              if (confirm("¿Cancelar tu suscripción?")) toast.success("Suscripción cancelada. Acceso hasta " + fmtDate(r.currentPeriodEnd));
            }} style={{ background: "none", border: "1px solid #fecaca", borderRadius: 8, padding: "8px 16px", color: "#dc2626", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: F }}>
              Cancelar mi suscripción
            </button>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detail && <DetailModal item={detail} onClose={() => setDetail(null)} />}

      <style>{`
        @media (max-width: 950px) {
          .sub-layout { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 540px) {
          .mod-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}

function PlanCard({ name, price, desc, selected, onClick, onDetail }: {
  name: string; price: number; desc: string; selected: boolean; onClick: () => void; onDetail?: () => void;
}) {
  return (
    <button onClick={onClick} style={{
      textAlign: "left", padding: selected ? "13px 11px" : "14px 12px", minHeight: 138, position: "relative",
      background: selected ? "#fffbf1" : "#fff", border: selected ? "2px solid #eca31c" : "1px solid #e2e5e9",
      borderRadius: 13, cursor: "pointer", color: "#252932", display: "flex", flexDirection: "column", fontFamily: F,
    }}>
      <span style={{ float: "right", width: 15, height: 15, borderRadius: "50%", border: selected ? "4px solid #eca31c" : "1px solid #cbd0d7", background: "white" }} />
      <b style={{ display: "block", fontSize: 14 }}>{name}</b>
      <strong style={{ display: "block", margin: "8px 0 4px", fontSize: 16, letterSpacing: "-.5px" }}>{price ? clp(price) : "—"}</strong>
      <small style={{ color: "#777e88", fontSize: 11, lineHeight: 1.5, display: "block" }}>{price ? "/mes · neto" : ""}</small>
      <small style={{ color: "#777e88", fontSize: 11, lineHeight: 1.5, display: "block", marginTop: 8 }}>{desc}</small>
      {onDetail && price > 0 && (
        <small onClick={e => { e.stopPropagation(); onDetail(); }} style={{ display: "block", marginTop: 8, color: "#eca31c", fontWeight: 700, fontSize: 12, padding: "4px 0", cursor: "pointer" }}>
          Ver detalle →
        </small>
      )}
    </button>
  );
}

function DetailModal({ item, onClose }: { item: PlanItem; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", backdropFilter: "blur(4px)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 18, maxWidth: 520, width: "100%", maxHeight: "85vh", overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,.2)", display: "flex", flexDirection: "column", fontFamily: F }}>
        {/* Sticky header */}
        <div style={{ padding: "24px 24px 16px", display: "flex", alignItems: "flex-start", gap: 14, position: "sticky", top: 0, background: "#fff", zIndex: 1, borderBottom: "1px solid #f2f3f5", flexShrink: 0 }}>
          <div style={{ width: 48, height: 48, borderRadius: 14, background: "#fef7ec", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0 }}>
            {MODULE_ICONS[item.id] || (item.categoryId === "tienda-online" ? "🛒" : "💻")}
          </div>
          <div style={{ flex: 1 }}>
            <h3 style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-.5px", margin: "0 0 2px" }}>{item.name}</h3>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#eca31c", letterSpacing: "-.5px" }}>
              {clp(item.price)} <span style={{ fontSize: 13, color: "#777", fontWeight: 400 }}>/mes neto</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "#f4f5f7", border: "none", color: "#666", fontSize: 18, cursor: "pointer", width: 32, height: 32, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>✕</button>
        </div>
        {/* Scrollable body */}
        <div style={{ padding: "20px 24px 24px", overflowY: "auto" }}>
          <p style={{ fontSize: 11, color: "#999", textTransform: "uppercase", letterSpacing: ".5px", fontWeight: 700, marginBottom: 10 }}>Características incluidas</p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {item.features.map((f, i) => {
              const hi = (item.highlightedFeatures || []).some(h => h.trim().toLowerCase() === f.trim().toLowerCase());
              return (
                <li key={i} style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: i < item.features.length - 1 ? "1px solid #f2f3f5" : "none", fontSize: 13, color: "#343943", alignItems: "flex-start" }}>
                  <span style={{ color: "#eca31c", fontWeight: 800, flexShrink: 0, fontSize: 14, marginTop: 1 }}>{hi ? "★" : "✓"}</span>
                  <span style={{ fontWeight: hi ? 700 : 400 }}>{f}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

function BillingForm({ restaurantId, initial }: { restaurantId: string; initial: SubData["billingInfo"] }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await fetch("/api/billing/billing-info", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, ...form }),
      });
      if (r.ok) toast.success("Datos guardados");
      else toast.error("Error al guardar");
    } catch { toast.error("Error de conexión"); }
    setSaving(false);
  };

  const fields: [string, string, string][] = [
    ["rut", "RUT", "76.123.456-7"],
    ["companyName", "Razón social", "Mi Restaurante SpA"],
    ["giro", "Giro", "Restaurante y comida"],
    ["address", "Dirección", "Av. Providencia 1234"],
    ["city", "Ciudad", "Santiago"],
    ["email", "Email facturación", "factura@mirestaurante.cl"],
  ];

  return (
    <form onSubmit={save} style={{ fontFamily: F }}>
      <div className="sub-billing-fields" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
        {fields.map(([k, label, ph]) => (
          <label key={k} style={{ display: "grid", gap: 5, fontSize: 11, color: "#626975", fontFamily: F, fontWeight: 600 }}>
            {label}
            <input value={(form as any)[k] || ""} onChange={e => set(k, e.target.value)} placeholder={ph}
              style={{ border: "1px solid #dfe2e7", borderRadius: 8, padding: "9px 11px", color: "#222", width: "100%", fontSize: 13, outline: "none", fontFamily: F }} />
          </label>
        ))}
      </div>
      <button type="submit" disabled={saving} style={{
        background: "#f2aa25", color: "#242019", border: "none", borderRadius: 9, padding: "10px 18px", fontWeight: 700, fontSize: 13, cursor: saving ? "wait" : "pointer", fontFamily: F,
      }}>{saving ? "Guardando..." : "Guardar datos"}</button>
    </form>
  );
}

export default pickUi(SuscripcionPage, MiSuscripcionV2);
