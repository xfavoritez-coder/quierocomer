"use client";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, Users, Target, CreditCard, Receipt, Settings, LogOut, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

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

export default function AdminLayoutSuperShadcn({ name, logout, children }: Props) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  // Rutas heredadas (el rediseño renombró Lifecycle→Clientes, Funnel→Leads).
  const effectivePath = pathname.startsWith("/admin/lifecycle") ? "/admin/clientes"
    : pathname.startsWith("/admin/funnel") ? "/admin/leads"
    : pathname;
  const isActive = (h: string) => h === "/admin" ? effectivePath === "/admin" : effectivePath.startsWith(h);

  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => { document.title = "QuieroComer — Admin"; }, []);

  const NavLinks = ({ onNavigate }: { onNavigate?: () => void }) => (
    <nav className="flex flex-col gap-1 px-3">
      {NAV.map(n => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground"
            )}
          >
            <span className={cn(active ? "text-primary" : "text-stone-400")}>{n.icon}</span>
            <span>{n.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="admin-skin theme-light flex min-h-screen bg-background text-foreground antialiased">
      {/* Sidebar escritorio */}
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2 border-b border-sidebar-border px-5 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-base font-black text-primary-foreground">Q</span>
          <div className="leading-tight">
            <div className="text-sm font-bold text-foreground">QuieroComer</div>
            <div className="text-[11px] text-muted-foreground">{name}</div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto py-4">
          <NavLinks />
        </div>
        <button
          onClick={logout}
          className="flex items-center gap-3 border-t border-sidebar-border px-5 py-3.5 text-sm font-medium text-rose-500 transition-colors hover:bg-rose-50"
        >
          <LogOut size={17} /> Cerrar sesión
        </button>
      </aside>

      {/* Barra superior móvil */}
      <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-sidebar-border bg-sidebar px-4 py-3 md:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-sm font-black text-primary-foreground">Q</span>
          <span className="text-sm font-bold">Admin</span>
        </Link>
        <button onClick={() => setMenuOpen(o => !o)} className="grid h-10 w-10 place-items-center rounded-lg border border-sidebar-border text-foreground">
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Menú móvil */}
      {menuOpen && (
        <>
          <div onClick={() => setMenuOpen(false)} className="fixed inset-0 z-40 bg-black/50 md:hidden" />
          <div className="fixed right-0 top-[57px] bottom-0 z-50 w-[82vw] max-w-xs overflow-y-auto border-l border-sidebar-border bg-sidebar py-4 md:hidden">
            <NavLinks onNavigate={() => setMenuOpen(false)} />
            <button
              onClick={logout}
              className="mt-2 flex w-full items-center gap-3 border-t border-sidebar-border px-5 py-3.5 text-sm font-medium text-rose-500"
            >
              <LogOut size={17} /> Cerrar sesión
            </button>
          </div>
        </>
      )}

      {/* Contenido */}
      <main className="min-h-screen flex-1 bg-background px-4 pb-10 pt-[73px] md:ml-60 md:px-8 md:pt-8">
        {children}
      </main>
    </div>
  );
}
