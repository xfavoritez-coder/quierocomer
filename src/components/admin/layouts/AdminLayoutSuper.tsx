"use client";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, Users, Target, CreditCard, Receipt, FilePlus, Settings, ShoppingBag, FlaskConical } from "lucide-react";

const F = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const GOLD = "#F4A623";

type NavItem = { icon: React.ReactNode; label: string; href: string };

const NAV: NavItem[] = [
  { icon: <LayoutDashboard size={18} />, label: "Dashboard", href: "/admin" },
  { icon: <Users size={18} />, label: "Clientes", href: "/admin/clientes" },
  { icon: <Target size={18} />, label: "Leads", href: "/admin/leads" },
  { icon: <ShoppingBag size={18} />, label: "Pedidos online", href: "/admin/pedidos-ecommerce" },
  { icon: <CreditCard size={18} />, label: "Planes", href: "/admin/planes" },
  { icon: <Receipt size={18} />, label: "Facturación", href: "/admin/facturas" },
  { icon: <FilePlus size={18} />, label: "Factura manual", href: "/admin/facturacion-manual" },
  { icon: <FlaskConical size={18} />, label: "Experimento", href: "/admin/experimento" },
  { icon: <Settings size={18} />, label: "Ajustes", href: "/admin/ajustes" },
];

interface Props {
  name: string;
  logout: () => void;
  children: React.ReactNode;
}

export default function AdminLayoutSuper({ name, logout, children }: Props) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const effectivePath = pathname.startsWith("/admin/lifecycle") ? "/admin/clientes"
    : pathname.startsWith("/admin/funnel") ? "/admin/leads"
    : pathname;

  const isActive = (h: string) => h === "/admin" ? effectivePath === "/admin" : effectivePath.startsWith(h);

  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => { document.title = "QuieroComer — Admin"; }, []);
  // Registros nuevos (desde la última visita a Leads): número ámbar en el menú.
  // Al entrar a Leads (/admin/leads → /admin/funnel) se marcan como vistos y el número desaparece.
  const [nuevos, setNuevos] = useState(0);
  useEffect(() => {
    if (pathname.startsWith("/admin/funnel") || pathname.startsWith("/admin/leads")) {
      setNuevos(0);
      fetch("/api/admin/leads/nuevos", { method: "POST" }).catch(() => {});
      return;
    }
    fetch("/api/admin/leads/nuevos").then((r) => (r.ok ? r.json() : null)).then((d) => setNuevos(d?.nuevos || 0)).catch(() => {});
  }, [pathname]);

  const NavContent = () => (
    <nav style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px" }}>
      {NAV.map(n => {
        const active = isActive(n.href);
        return (
          <Link key={n.href} href={n.href} style={{
            display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
            textDecoration: "none", fontFamily: F, fontSize: "0.85rem", fontWeight: active ? 700 : 500,
            color: active ? "#111" : "#666",
            background: active ? "#f4f5f7" : "transparent",
            borderRadius: 10, transition: "all .15s",
          }}>
            <span style={{ color: active ? GOLD : "#999", display: "flex" }}>{n.icon}</span>
            <span>{n.label}</span>
            {n.href === "/admin/leads" && nuevos > 0 && (
              <span title={`${nuevos} ${nuevos === 1 ? "registro nuevo" : "registros nuevos"}`} style={{ marginLeft: "auto", background: "#FEAC01", color: "#fff", borderRadius: 999, padding: "2px 9px", fontSize: "0.7rem", fontWeight: 800, lineHeight: 1.4, whiteSpace: "nowrap", boxShadow: "0 2px 6px rgba(254,172,1,.35)" }}>{nuevos} {nuevos === 1 ? "nuevo" : "nuevos"}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="theme-light" style={{ display: "flex", minHeight: "100vh", background: "var(--adm-bg)", overflowX: "hidden", fontFamily: F }}>
      {/* Mobile top bar */}
      <div className="adm-mobilebar">
        {/* Igual que el panel (dueño, dic 2026): menú y marca a la izquierda, con el logo de QuieroComer. */}
        <button className="adm-burger" aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"} onClick={() => setMenuOpen(o => !o)}>
          {menuOpen ? "✕" : <span aria-hidden><i /><i /></span>}
        </button>
        <Link href="/admin" className="adm-brand"><img src="/logo.png" alt="" /><b>QuieroComer</b><em>Admin</em></Link>
      </div>

      {/* Mobile menu — full height from top */}
      {menuOpen && (<>
        <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.3)", zIndex: 998 }} />
        <div className="adm-mobilemenu">
          <div style={{ padding: "14px 16px 10px", borderBottom: "1px solid var(--adm-card-border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="adm-brand"><img src="/logo.png" alt="" /><b>QuieroComer</b><em>Admin</em></span>
            <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: "#999", fontSize: "1.2rem", cursor: "pointer", padding: "4px" }}>✕</button>
          </div>
          <NavContent />
          <div style={{ padding: "12px 16px", borderTop: "1px solid var(--adm-card-border)", marginTop: "auto" }}>
            <div style={{ fontSize: "0.72rem", color: "#999", marginBottom: 8 }}>{name}</div>
            <button onClick={logout} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", width: "100%", textAlign: "left", fontFamily: F, fontSize: "0.85rem", color: "#ef4444", background: "none", border: "none", borderRadius: 10, cursor: "pointer" }}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </>)}

      {/* Desktop sidebar */}
      <aside className="adm-sidebar">
        <div style={{ padding: "18px 18px 14px", borderBottom: "1px solid var(--adm-card-border)", flexShrink: 0 }}>
          <Link href="/admin" className="adm-brand"><img src="/logo.png" alt="" /><b>QuieroComer</b><em>Admin</em></Link>
          <div style={{ fontSize: "0.72rem", color: "#999", fontFamily: F, marginTop: 4 }}>{name}</div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "6px 0" }}>
          <NavContent />
        </div>
        <button onClick={logout} style={{
          padding: "14px 22px", background: "none", border: "none", borderTop: "1px solid var(--adm-card-border)",
          color: "#ef4444", fontFamily: F, fontSize: "0.78rem", fontWeight: 500, cursor: "pointer",
          textAlign: "left", flexShrink: 0,
        }}>Cerrar sesión</button>
      </aside>

      <main className="adm-main">{children}</main>

      <style>{`
        .adm-sidebar {
          width: 228px; flex-shrink: 0;
          background: #fff; border-right: 1px solid var(--adm-card-border);
          display: flex; flex-direction: column;
          position: fixed; top: 0; left: 0; bottom: 0; z-index: 50; overflow: hidden;
        }
        .adm-sidebar a:hover { background: #f4f5f7 !important; }
        .adm-main { flex: 1; margin-left: 228px; padding: 24px 32px; min-height: 100vh; background: var(--adm-bg); }
        .adm-mobilebar { display: none; }
        .adm-brand { display: inline-flex; align-items: center; gap: 8px; text-decoration: none; font-family: Inter, system-ui, sans-serif; }
        .adm-brand img { width: 24px; height: 24px; display: block; }
        .adm-brand b { font-size: 15.5px; font-weight: 800; letter-spacing: -.02em; color: #44403C; }
        .adm-brand em { font-style: normal; font-size: 11px; font-weight: 700; letter-spacing: .02em; color: #A86E00; background: #FFF4D6; border-radius: 999px; padding: 3px 8px; }
        .adm-sidebar .adm-brand { gap: 7px; } .adm-sidebar .adm-brand b { font-size: 15px; } .adm-sidebar .adm-brand em { font-size: 10.5px; padding: 2px 7px; }
        .adm-burger { width: 40px; height: 40px; border-radius: 12px; border: 0; background: #F5F5F4; color: #57534E; display: grid; place-items: center; cursor: pointer; padding: 0; font-size: 1rem; flex: none; }
        .adm-burger span { display: flex; flex-direction: column; gap: 5px; }
        .adm-burger span i { display: block; width: 18px; height: 2px; border-radius: 2px; background: #57534E; }
        .adm-burger span i:last-child { width: 12px; }
        .adm-mobilemenu {
          position: fixed; top: 0; left: 0; width: min(280px, 85vw); bottom: 0;
          background: #fff; border-right: 1px solid var(--adm-card-border);
          z-index: 1000; overflow-y: auto;
          box-shadow: 4px 0 20px rgba(0,0,0,0.1);
          display: flex; flex-direction: column;
        }
        @media (max-width: 767px) {
          .adm-sidebar { display: none; }
          .adm-mobilebar {
            display: flex; position: fixed; top: 0; left: 0; right: 0; z-index: 999;
            height: 56px; padding: 0 12px; background: #fff; border-bottom: 1px solid var(--adm-card-border);
            justify-content: flex-start; gap: 12px; align-items: center;
          }
          .adm-main { margin-left: 0; padding: 68px 16px 32px; overflow-x: hidden; }
        }
      `}</style>
    </div>
  );
}
