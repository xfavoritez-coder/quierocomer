"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Navegación de /ventas: grupo de pestañas en computador y barra inferior con íconos en el celular.
const I = {
  calc: <svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01" /></svg>,
  comparador: <svg viewBox="0 0 24 24"><path d="M4 20V11M10 20V5M16 20v-6M3 20h18" /><path d="M19.5 4.5 21 6l-1.5 1.5" /></svg>,
  locales: <svg viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" /></svg>,
  crm: <svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 5.2a3.5 3.5 0 0 1 0 6.6M18.5 14.8c1.6.8 2.6 2.5 3 5.2" /></svg>,
  equipo: <svg viewBox="0 0 24 24"><path d="M12 3 4 6v5.5c0 4.6 3.3 8.3 8 9.5 4.7-1.2 8-4.9 8-9.5V6z" /><path d="m9 12 2 2 4-4" /></svg>,
};

export default function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items: { href: string; label: string; icon: React.ReactNode; match: (p: string) => boolean }[] = [
    { href: "/ventas/calculadora", label: "Calculadora", icon: I.calc, match: (p) => p.startsWith("/ventas/calculadora") },
    { href: "/ventas/comparador", label: "Comparador", icon: I.comparador, match: (p) => p.startsWith("/ventas/comparador") },
    { href: "/ventas", label: "Mis locales", icon: I.locales, match: (p) => p === "/ventas" || (/^\/ventas\/[^/]+/.test(p) && !/^\/ventas\/(calculadora|comparador|crm|equipo)/.test(p)) },
    { href: "/ventas/crm", label: "CRM", icon: I.crm, match: (p) => p.startsWith("/ventas/crm") },
    ...(isAdmin ? [{ href: "/ventas/equipo", label: "Equipo", icon: I.equipo, match: (p: string) => p.startsWith("/ventas/equipo") }] : []),
  ];
  return (
    <nav className="ventas-nav" aria-label="Secciones">
      {items.map((it) => {
        const on = it.match(path);
        return (
          <Link key={it.href} href={it.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
            <span className="ic" aria-hidden="true">{it.icon}</span>
            <span className="lb">{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
