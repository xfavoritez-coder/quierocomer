import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSeller } from "@/lib/ventas/session";
import NavLinks from "./NavLinks";
import RastreoVentas from "../RastreoVentas";

export const dynamic = "force-dynamic";

// Todo lo que está bajo /ventas (salvo /ventas/login) exige sesión de vendedor.
export default async function VentasAppLayout({ children }: { children: React.ReactNode }) {
  const seller = await getCurrentSeller();
  if (!seller) redirect("/ventas/login");

  return (
    <>
      <header className="ventas-bar">
        <Link href="/ventas" className="ventas-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={34} height={36} />
          <span className="t">QuieroComer</span>
          <span className="tag">Ventas</span>
        </Link>
        <NavLinks isAdmin={seller.role === "ADMIN"} />
        <div className="ventas-me">
          <span className="av" aria-hidden="true">{seller.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
          <span className="nm">{seller.name}</span>
          <form action="/api/ventas/logout" method="post">
            <button className="out" title="Salir" aria-label="Salir">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4" /></svg>
            </button>
          </form>
        </div>
      </header>
      <main className="ventas-main">{children}</main>
      <RastreoVentas />
    </>
  );
}
