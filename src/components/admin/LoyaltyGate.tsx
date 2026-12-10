"use client";
import { useEffect, useState } from "react";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import PlanesModal from "@/components/PlanesModal";
import CargaQC from "@/components/v2/CargaQC";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const PURPLE = "#6d28d9";

const FEATURES = [
  { icon: "🎁", text: "Tarjeta de sellos digital para tus clientes" },
  { icon: "🍎", text: "Compatible con Apple Wallet y Google Wallet" },
  { icon: "🔔", text: "Notificaciones push cuando acumulan sellos" },
  { icon: "⭐", text: "Recompensas y premios configurables" },
  { icon: "📊", text: "Panel con clientes, canjes y estadísticas" },
  { icon: "🔗", text: "Link propio de tu programa de fidelización" },
];

// Resultado por local en memoria: al pasar entre pestañas de Loyalty no se vuelve a consultar.
const CACHE = new Map<string, { has: boolean; exento: boolean }>();

// Pide el estado del plan con tiempo máximo: si la red se cuelga no queda «Cargando…» para siempre.
async function pedirEstado(rid: string): Promise<{ has: boolean; exento: boolean } | null> {
  for (let intento = 0; intento < 2; intento++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(`/api/billing/status?restaurantId=${rid}`, { signal: ctl.signal });
      if (r.ok) {
        const d = await r.json();
        return { has: !!d.hasLoyalty, exento: !!d.billingExempt };
      }
      if (r.status === 401 || r.status === 404) return { has: false, exento: false };
    } catch { /* timeout o red: reintenta una vez */ }
    finally { clearTimeout(t); }
  }
  return null;
}

export default function LoyaltyGate({ children }: { children: React.ReactNode }) {
  const { selectedRestaurantId, loading: sessionLoading } = usePanelSession();
  const enCache = selectedRestaurantId ? CACHE.get(selectedRestaurantId) : undefined;
  const [hasLoyalty, setHasLoyalty] = useState<boolean | null>(enCache ? enCache.has : null);
  const [billingExempt, setBillingExempt] = useState(enCache?.exento ?? false);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [showPlans, setShowPlans] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;
    if (!selectedRestaurantId) { setHasLoyalty(false); return; }
    const c = CACHE.get(selectedRestaurantId);
    if (c) { setFallo(false); setHasLoyalty(c.has); setBillingExempt(c.exento); return; }
    let vivo = true;
    setHasLoyalty(null); setFallo(false);
    pedirEstado(selectedRestaurantId).then((d) => {
      if (!vivo) return;
      if (!d) { setFallo(true); return; }
      CACHE.set(selectedRestaurantId, d);
      setBillingExempt(d.exento);
      setHasLoyalty(d.has);
    });
    return () => { vivo = false; };
  }, [selectedRestaurantId, sessionLoading, intento]);

  if (fallo) return (
    <div style={{ maxWidth: 420, margin: "60px auto", padding: "0 20px", textAlign: "center", fontFamily: FB }}>
      <p style={{ fontSize: "0.92rem", color: "var(--adm-text)", margin: "0 0 14px" }}>No pudimos cargar Loyalty. Revisa tu conexión e inténtalo de nuevo.</p>
      <button onClick={() => setIntento((n) => n + 1)} style={{ padding: "11px 22px", border: "none", borderRadius: 10, background: "#FEAC01", color: "#fff", fontWeight: 700, fontSize: "0.88rem", cursor: "pointer", whiteSpace: "nowrap" }}>
        Reintentar
      </button>
    </div>
  );

  if (hasLoyalty === null || sessionLoading) return <CargaQC enPagina />;

  if (billingExempt || hasLoyalty) return <>{children}</>;

  // Sin Plan Premium → invitar a activar
  return (
    <>
      {showPlans && <PlanesModal onClose={() => setShowPlans(false)} highlightPlan="PREMIUM" />}

      <div style={{ maxWidth: 480, margin: "0 auto", padding: "32px 20px", textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🎁</div>
        <p style={{ fontFamily: F, fontSize: "0.65rem", fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase", color: PURPLE, margin: "0 0 8px", opacity: 0.85 }}>
          Incluido en Plan Premium
        </p>
        <h2 style={{ fontFamily: F, fontSize: "1.4rem", fontWeight: 800, color: "var(--adm-text)", margin: "0 0 10px" }}>
          Loyalty Fidelización
        </h2>
        <p style={{ fontFamily: FB, fontSize: "0.88rem", color: "var(--adm-text2)", margin: "0 0 20px", lineHeight: 1.6 }}>
          Tarjeta de sellos digital con Apple Wallet y Google Wallet.<br />
          Haz que tus clientes vuelvan con recompensas y notificaciones push.
        </p>

        <div style={{
          background: "rgba(109,40,217,0.05)",
          border: "1px solid rgba(109,40,217,0.14)",
          borderRadius: 14, padding: "14px 16px", marginBottom: 22, textAlign: "left",
        }}>
          {FEATURES.map(f => (
            <div key={f.text} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 9 }}>
              <span style={{ fontSize: 14, lineHeight: 1, flexShrink: 0, width: 20, textAlign: "center" }}>{f.icon}</span>
              <span style={{ fontFamily: FB, fontSize: "0.83rem", color: "var(--adm-text)", lineHeight: 1.4 }}>{f.text}</span>
            </div>
          ))}
        </div>

        <button
          onClick={() => setShowPlans(true)}
          style={{
            display: "block", width: "100%", padding: "15px 0", border: "none",
            borderRadius: 14, background: PURPLE, color: "#fff",
            fontFamily: F, fontSize: "0.95rem", fontWeight: 800,
            cursor: "pointer", marginBottom: 10,
            boxShadow: "0 6px 20px rgba(109,40,217,0.3)",
          }}
        >
          Activar Plan Premium →
        </button>
        <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: 0 }}>
          7 días de prueba gratis · Sin contratos · Cancelas cuando quieras
        </p>
      </div>
    </>
  );
}
