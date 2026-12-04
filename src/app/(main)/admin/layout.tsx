"use client";
import { usePathname } from "next/navigation";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import AdminLayoutSuper from "@/components/admin/layouts/AdminLayoutSuper";

const PUBLIC_PATHS = ["/admin/login", "/admin/forgot-password", "/admin/reset-password"];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { name, loading, error, logout } = useAdminSession();

  if (PUBLIC_PATHS.includes(pathname)) return <>{children}</>;

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "rgba(247,248,250,0.85)", backdropFilter: "blur(8px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
        <div style={{ width: 36, height: 36, border: "3px solid #F4A623", borderTopColor: "transparent", borderRadius: "50%", animation: "qcSpin 0.8s linear infinite" }} />
        <style>{`@keyframes qcSpin { to { transform: rotate(360deg) } }`}</style>
      </div>
    );
  }

  if (error) {
    if (typeof window !== "undefined") window.location.href = "/admin/login";
    return null;
  }

  return <AdminLayoutSuper name={name} logout={logout}>{children}</AdminLayoutSuper>;
}
