"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Navegación de /ventas. La Calculadora va primero y destacada: es lo que se le muestra al cliente.
export default function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items: { href: string; label: string; star?: boolean; match: (p: string) => boolean }[] = [
    { href: "/ventas/calculadora", label: "Calculadora", star: true, match: (p) => p.startsWith("/ventas/calculadora") },
    { href: "/ventas", label: "Mis locales", match: (p) => p === "/ventas" },
    { href: "/ventas/crm", label: "CRM", match: (p) => p.startsWith("/ventas/crm") },
    { href: "/ventas/nuevo", label: "Nuevo local", match: (p) => p.startsWith("/ventas/nuevo") },
    ...(isAdmin ? [{ href: "/ventas/equipo", label: "Mi equipo", match: (p: string) => p.startsWith("/ventas/equipo") }] : []),
  ];
  return (
    <nav className="ventas-nav">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={[it.match(path) ? "on" : "", it.star ? "star" : ""].filter(Boolean).join(" ") || undefined}>{it.label}</Link>
      ))}
    </nav>
  );
}
