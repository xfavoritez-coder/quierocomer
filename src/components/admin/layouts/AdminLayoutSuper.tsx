"use client";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, Users, Target, CreditCard, Receipt, Settings } from "lucide-react";

const F = "var(--font-display, 'Inter', system-ui, sans-serif)";
const GOLD = "#F4A623";

type NavItem = { icon: React.ReactNode; label: string; href: string };

const NAV: NavItem[] = [
  { icon: <LayoutDashboard size={18} />, label: "Dashboard", href: "/admin" },
  { icon: <Users size={18} />, label: "Clientes", href: "/admin/clientes" },
  { icon: <Target size={18} />, label: "Leads", href: "/admin/leads" },
  { icon: <CreditCard size={18} />, label: "Planes", href: "/admin/planes" },
  { icon: <Receipt size={18} />, label: "Facturación", href: "/admin/facturas" },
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

  // Support legacy routes
  const effectivePath = pathname.startsWith("/admin/lifecycle") ? "/admin/clientes"
    : pathname.startsWith("/admin/funnel") ? "/admin/leads"
    : pathname;

  const isActive = (h: string) => h === "/admin" ? effectivePath === "/admin" : effectivePath.startsWith(h);

  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => { document.title = "QuieroComer — Admin"; }, []);

  const NavContent = () => (
    <nav style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px" }}>
      {NAV.map(n => {
        const active = isActive(n.href);
        return (
          <Link key={n.href} href={n.href} style={{
            display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
            textDecoration: "none", fontFamily: F, fontSize: "0.85rem", fontWeight: active ? 700 : 500,
            color: active ? GOLD : "#666",
            background: active ? "rgba(244,166,35,0.08)" : "transparent",
            borderRadius: 10, transition: "all .15s",
          }}>
            <span style={{ color: active ? GOLD : "#999", display: "flex" }}>{n.icon}</span>
            <span>{n.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="theme-light" style={{ display: "flex", minHeight: "100vh", background: "var(--adm-bg)", overflowX: "hidden" }}>
      {/* Mobile top bar */}
      <div className="adm-mobilebar">
        <Link href="/admin" style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: "#111", textDecoration: "none", display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: GOLD }}>●</span> Admin
        </Link>
        <button onClick={() => setMenuOpen(o => !o)} style={{
          background: "none", border: "1px solid #e8e5df", borderRadius: 10,
          width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center",
          color: "#666", fontSize: "1.1rem", cursor: "pointer",
        }}>
          {menuOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Mobile menu */}
      {menuOpen && (<>
        <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.3)", zIndex: 998 }} />
        <div className="adm-mobilemenu">
          <NavContent />
          <div style={{ padding: "12px 8px", borderTop: "1px solid #e8e5df", marginTop: 4 }}>
            <button onClick={logout} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", width: "100%", textAlign: "left", fontFamily: F, fontSize: "0.85rem", color: "#ef4444", background: "none", border: "none", borderRadius: 10, cursor: "pointer" }}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </>)}

      {/* Desktop sidebar */}
      <aside className="adm-sidebar">
        <div style={{ padding: "18px 18px 14px", borderBottom: "1px solid #e8e5df", flexShrink: 0 }}>
          <Link href="/admin" style={{ fontFamily: F, fontSize: "0.95rem", fontWeight: 800, color: "#111", textDecoration: "none", display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: GOLD }}>●</span> Admin
          </Link>
          <div style={{ fontSize: "0.72rem", color: "#999", fontFamily: F, marginTop: 4 }}>{name}</div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "6px 0" }}>
          <NavContent />
        </div>
        <button onClick={logout} style={{
          padding: "14px 22px", background: "none", border: "none", borderTop: "1px solid #e8e5df",
          color: "#ef4444", fontFamily: F, fontSize: "0.78rem", fontWeight: 500, cursor: "pointer",
          textAlign: "left", flexShrink: 0,
        }}>Cerrar sesión</button>
      </aside>

      <main className="adm-main">{children}</main>

      <style>{`
        .adm-sidebar {
          width: 210px; flex-shrink: 0;
          background: #fff; border-right: 1px solid #e8e5df;
          display: flex; flex-direction: column;
          position: fixed; top: 0; left: 0; bottom: 0; z-index: 50; overflow: hidden;
        }
        .adm-sidebar a:hover { background: rgba(0,0,0,0.03) !important; }
        .adm-main { flex: 1; margin-left: 210px; padding: 24px 32px; min-height: 100vh; background: #fafaf9; }
        .adm-mobilebar { display: none; }
        .adm-mobilemenu {
          position: fixed; top: 60px; right: 0; width: min(280px, 85vw); bottom: 0;
          background: #fff; border-left: 1px solid #e8e5df;
          z-index: 999; overflow-y: auto;
        }
        @media (max-width: 767px) {
          .adm-sidebar { display: none; }
          .adm-mobilebar {
            display: flex; position: fixed; top: 0; left: 0; right: 0; z-index: 999;
            padding: 12px 18px; background: #fff; border-bottom: 1px solid #e8e5df;
            justify-content: space-between; align-items: center;
          }
          .adm-main { margin-left: 0; padding: 76px 16px 32px; overflow-x: hidden; }
        }
      `}</style>
    </div>
  );
}
