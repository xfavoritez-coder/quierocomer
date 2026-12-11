"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import SkeletonLoading from "@/components/admin/SkeletonLoading";
import { PackageSearch, ShoppingCart, ClipboardList, Trash2, BarChart3, ChevronRight, Lock, PlayCircle, X, ArrowRight } from "lucide-react";
import { usePanelLang } from "@/lib/i18n/panel";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const GREEN = "#16a34a";

interface HubData {
  controlEnabled: boolean;
  insumoCount: number;
  criticoCount: number;
}

function ModuleCard({
  icon: Icon, title, subtitle, href, available, comingSoonLabel,
}: {
  icon: any; title: string; subtitle: string; href?: string; available: boolean; comingSoonLabel?: string;
}) {
  const inner = (
    <div style={{
      background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
      borderRadius: 14, padding: "18px 20px", display: "flex", alignItems: "center",
      gap: 14, cursor: available ? "pointer" : "default",
      opacity: available ? 1 : 0.55, transition: "box-shadow .15s",
      boxShadow: "var(--adm-card-shadow, none)",
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 10, flexShrink: 0,
        background: available ? "rgba(22,163,74,0.12)" : "var(--adm-hover)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {available
          ? <Icon size={22} color={GREEN} />
          : <Lock size={18} color="var(--adm-text3)" />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: F, fontSize: "0.88rem", fontWeight: 600, color: "var(--adm-text)", display: "flex", alignItems: "center", gap: 6 }}>
          {title}
          {!available && (
            <span style={{ fontSize: "0.62rem", background: "var(--adm-hover)", color: "var(--adm-text3)", padding: "2px 6px", borderRadius: 4, fontWeight: 500 }}>
              {comingSoonLabel || "próximamente"}
            </span>
          )}
        </div>
        <div style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)", marginTop: 2 }}>{subtitle}</div>
      </div>
      {available && <ChevronRight size={16} color="var(--adm-text3)" />}
    </div>
  );

  if (available && href) return <Link href={href} style={{ textDecoration: "none" }}>{inner}</Link>;
  return inner;
}

// Presentación del módulo: explica de forma simple para qué sirve el Control de
// Costos y qué hace cada parte, para quien recién lo conoce.
function IntroModal({ onClose }: { onClose: () => void }) {
  const pasos: { icon: any; titulo: string; disponible?: boolean; desc: string }[] = [
    { icon: PackageSearch, titulo: "Catálogo de insumos", disponible: true, desc: "La lista de todos tus ingredientes con su precio y unidad (kilo, litro, unidad). Es la base de todo: define qué compras y a cuánto te sale." },
    { icon: ShoppingCart, titulo: "Registro de compras", desc: "Le sacas una foto a la boleta, la IA lee los productos y precios, y tú solo confirmas. Así los precios de tus insumos se mantienen al día sin escribirlos a mano." },
    { icon: ClipboardList, titulo: "Conteo de inventario", desc: "Imprimes una hoja, cuentas lo que hay en bodega, le sacas una foto y la IA completa el conteo. Sabes cuánto stock real tienes." },
    { icon: Trash2, titulo: "Registro de merma", desc: "Anotas lo que se perdió o se botó: cuánto y por qué (se venció, se cayó, se quemó). Así descubres por dónde se te va la plata." },
    { icon: BarChart3, titulo: "Dashboard de food cost", desc: "Tu food cost real: cuánto de cada venta se te va en ingredientes, alertas cuando sube un precio, y el historial para ver si mejoras." },
  ];
  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 18, width: "100%", maxWidth: 560, maxHeight: "86vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}
      >
        {/* Cabecera */}
        <div style={{ position: "sticky", top: 0, background: "linear-gradient(135deg, #16a34a, #15803d)", color: "#fff", padding: "22px 22px 20px", borderRadius: "18px 18px 0 0" }}>
          <button onClick={onClose} aria-label="Cerrar" style={{ position: "absolute", top: 14, right: 14, width: 32, height: 32, borderRadius: 8, border: "none", background: "rgba(255,255,255,0.2)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <X size={18} />
          </button>
          <div style={{ fontSize: 34, marginBottom: 6 }}>🧮</div>
          <h2 style={{ fontFamily: F, fontSize: "1.25rem", fontWeight: 800, margin: "0 0 6px" }}>¿Qué es el Control de Costos?</h2>
          <p style={{ fontFamily: FB, fontSize: "0.86rem", margin: 0, opacity: 0.95, lineHeight: 1.5 }}>
            Es tu herramienta para saber <b>cuánto te cuesta de verdad cada plato</b> y cuánto ganas. Controla el precio de tus insumos, tus compras y tu food cost en un solo lugar.
          </p>
        </div>

        {/* Partes del módulo */}
        <div style={{ padding: "18px 22px 8px" }}>
          <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5, margin: "0 0 12px" }}>Qué incluye</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {pasos.map((p, i) => (
              <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0, background: p.disponible ? "rgba(22,163,74,0.12)" : "var(--adm-hover)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <p.icon size={19} color={p.disponible ? GREEN : "var(--adm-text3)"} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)" }}>{p.titulo}</span>
                    <span style={{ fontSize: "0.62rem", fontWeight: 700, padding: "2px 7px", borderRadius: 5, background: p.disponible ? "rgba(22,163,74,0.14)" : "var(--adm-hover)", color: p.disponible ? GREEN : "var(--adm-text3)" }}>
                      {p.disponible ? "Disponible" : "Próximamente"}
                    </span>
                  </div>
                  <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "3px 0 0", lineHeight: 1.5 }}>{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Cómo funciona (flujo) */}
        <div style={{ padding: "12px 22px 0" }}>
          <div style={{ background: "var(--adm-hover)", borderRadius: 12, padding: "14px 16px" }}>
            <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 10px" }}>Cómo funciona, en simple</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)" }}>
              <span style={{ fontWeight: 700, color: "var(--adm-text)" }}>Insumos</span>
              <ArrowRight size={14} color="var(--adm-text3)" />
              <span>las <b style={{ color: "var(--adm-text)" }}>compras</b> actualizan sus precios</span>
              <ArrowRight size={14} color="var(--adm-text3)" />
              <span>tus <b style={{ color: "var(--adm-text)" }}>recetas</b> usan esos precios</span>
              <ArrowRight size={14} color="var(--adm-text3)" />
              <span>el <b style={{ color: "var(--adm-text)" }}>dashboard</b> te dice tu costo y margen real</span>
            </div>
          </div>
        </div>

        {/* Cierre */}
        <div style={{ padding: "16px 22px 22px" }}>
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "0 0 14px", lineHeight: 1.5 }}>
            Hoy puedes empezar con el <b style={{ color: "var(--adm-text)" }}>Catálogo de insumos</b>: deja tus ingredientes con su precio. El resto de las partes se van activando y potencian todo lo demás.
          </p>
          <button onClick={onClose} style={{ width: "100%", padding: "13px", background: GREEN, color: "#fff", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.92rem", fontWeight: 700, cursor: "pointer" }}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ControlHubPage() {
  const { t } = usePanelLang();
  const { selectedRestaurantId } = useAdminSession();
  const router = useRouter();
  const [data, setData] = useState<HubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showIntro, setShowIntro] = useState(false);

  useEffect(() => {
    if (!selectedRestaurantId) return;

    async function load() {
      try {
          const res = await fetch(`/api/admin/control/status?restaurantId=${selectedRestaurantId}`);
        const json = res.ok ? await res.json() : {};
        setData({
          controlEnabled: json.controlEnabled ?? false,
          insumoCount: json.insumoCount ?? 0,
          criticoCount: json.criticoCount ?? 0,
        });
      } catch {
        setData({ controlEnabled: false, insumoCount: 0, criticoCount: 0 });
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [selectedRestaurantId]);

  if (loading) return <SkeletonLoading />;

  if (!data?.controlEnabled) {
    return (
      <div style={{ padding: "40px 24px", maxWidth: 480, margin: "0 auto", textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
        <h2 style={{ fontFamily: F, fontSize: "1.2rem", color: "var(--adm-text)", margin: "0 0 8px" }}>
          {t("control_module_disabled")}
        </h2>
        <p style={{ fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5 }}>
          {t("control_module_disabled_desc")}
        </p>
      </div>
    );
  }

  const isOnboarded = data.insumoCount > 0;

  if (!isOnboarded) {
    return (
      <div style={{ padding: "40px 24px", maxWidth: 520, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🧮</div>
          <h1 style={{ fontFamily: F, fontSize: "1.5rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 8px" }}>
            {t("control_title")}
          </h1>
          <p style={{ fontFamily: FB, fontSize: "0.88rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: 0 }}>
            {t("control_subtitle")}
          </p>
        </div>

        <div style={{
          background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
          borderRadius: 16, padding: 24, marginBottom: 16,
        }}>
          <h3 style={{ fontFamily: F, fontSize: "0.95rem", fontWeight: 600, color: "var(--adm-text)", margin: "0 0 12px" }}>
            {t("control_before_start")}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[
              t("control_step1"),
              t("control_step2"),
              t("control_step3"),
            ].map((step, i) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <div style={{
                  width: 22, height: 22, borderRadius: "50%",
                  background: GREEN, color: "#fff",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "0.72rem", fontWeight: 700, fontFamily: F, flexShrink: 0, marginTop: 1,
                }}>{i + 1}</div>
                <span style={{ fontFamily: FB, fontSize: "0.84rem", color: "var(--adm-text2)", lineHeight: 1.4 }}>{step}</span>
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={() => router.push("/panel/control/onboarding")}
          style={{
            width: "100%", padding: "14px", background: GREEN, color: "#fff",
            border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.95rem",
            fontWeight: 600, cursor: "pointer", letterSpacing: "0.01em",
          }}
        >
          {t("control_configure_btn")}
        </button>
      </div>
    );
  }

  // Onboarded: mostrar hub
  return (
    <div style={{ padding: "24px", maxWidth: 680 }}>
      <div style={{ marginBottom: 24, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px" }}>
            🧮 {t("control_title")}
          </h1>
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: 0 }}>
            {t("control_insumos_count").replace("{n}", String(data.insumoCount)).replace("{c}", String(data.criticoCount))}
          </p>
        </div>
        <button
          onClick={() => setShowIntro(true)}
          style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0, padding: "9px 14px", background: GREEN, color: "#fff", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}
        >
          <PlayCircle size={17} /> Presentación
        </button>
      </div>

      {showIntro && <IntroModal onClose={() => setShowIntro(false)} />}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <ModuleCard
          icon={PackageSearch}
          title={t("control_module_insumos")}
          subtitle={t("control_module_insumos_sub").replace("{n}", String(data.insumoCount)).replace("{c}", String(data.criticoCount))}
          href="/panel/control/insumos"
          available
        />
        <ModuleCard
          icon={ShoppingCart}
          title={t("control_module_purchases")}
          subtitle={t("control_module_purchases_sub")}
          available={false}
          comingSoonLabel={t("control_coming_soon")}
        />
        <ModuleCard
          icon={ClipboardList}
          title={t("control_module_inventory")}
          subtitle={t("control_module_inventory_sub")}
          available={false}
          comingSoonLabel={t("control_coming_soon")}
        />
        <ModuleCard
          icon={Trash2}
          title={t("control_module_waste")}
          subtitle={t("control_module_waste_sub")}
          available={false}
          comingSoonLabel={t("control_coming_soon")}
        />
        <ModuleCard
          icon={BarChart3}
          title={t("control_module_dashboard")}
          subtitle={t("control_module_dashboard_sub")}
          available={false}
          comingSoonLabel={t("control_coming_soon")}
        />
      </div>

      <div style={{ marginTop: 20, textAlign: "right" }}>
        <Link
          href="/panel/control/onboarding"
          style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text3)", textDecoration: "none" }}
        >
          {t("control_reconfigure")}
        </Link>
      </div>
    </div>
  );
}
