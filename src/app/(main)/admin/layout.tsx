"use client";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import AdminLayoutSuper from "@/components/admin/layouts/AdminLayoutSuper";
import AdminLayoutSuperShadcn from "@/components/admin/layouts/AdminLayoutSuperShadcn";
import { AdminSkinProvider } from "@/components/admin/AdminSkin";

const PUBLIC_PATHS = ["/admin/login", "/admin/forgot-password", "/admin/reset-password"];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { name, loading, error, logout } = useAdminSession();
  // Flag global del diseño nuevo (null = aún cargando).
  const [newDesign, setNewDesign] = useState<boolean | null>(null);

  useEffect(() => {
    if (PUBLIC_PATHS.includes(pathname)) { setNewDesign(false); return; }
    let on = true;
    fetch("/api/admin/platform-settings")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (on) setNewDesign(!!d?.adminNewDesign); })
      .catch(() => { if (on) setNewDesign(false); });
    return () => { on = false; };
  }, [pathname]);

  if (PUBLIC_PATHS.includes(pathname)) return <>{children}</>;

  if (loading || newDesign === null) {
    return (
      <div style={{ minHeight: "100vh", background: "#111111", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "#F4A623", fontFamily: "var(--font-display)", fontSize: "0.8rem" }}>🧞 Cargando...</p>
      </div>
    );
  }

  if (error) {
    if (typeof window !== "undefined") window.location.href = "/admin/login";
    return null;
  }

  const Shell = newDesign ? AdminLayoutSuperShadcn : AdminLayoutSuper;

  return (
    <AdminSkinProvider value={newDesign}>
      <Shell name={name} logout={logout}>{children}</Shell>
    </AdminSkinProvider>
  );
}
