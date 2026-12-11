// Experimento de la portada · variante D: el sitio anterior de quierocomer.com (dueño, dic 2026), donde el local
// sube su carta. Es la misma landing que había antes del rediseño (src/components/landing/LandingPage.tsx), sin
// tocar. Se muestra en quierocomer.com/ a una parte de los visitantes (src/proxy.ts); aquí no se indexa.
import type { Metadata } from "next";
import LandingPage from "@/components/landing/LandingPage";
import ExpContador from "@/components/sitio/ExpContador";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "QuieroComer — Tu restaurante puede vender más",
  description: "Sube tu carta y te la dejamos lista: menú digital, punto de venta y tienda online para tu restaurante.",
  robots: { index: false, follow: true },
  alternates: { canonical: "https://quierocomer.com" },
};

// Experimento de títulos dentro de la variante D (dueño, dic 2026): rotan los títulos activos de «landing-hero»
// (/admin/tests-ab), repartidos parejo. Cada visitante conserva su título (cookie qc_lp_t, la pone LandingPage) y el
// lead (carta subida con datos, /api/subircarta/[id]) se anota con ese título para comparar cuál trae más leads.
const TITULO_BASE = "Tu restaurante puede vender más.";

async function elegirTitulo(): Promise<{ id: string | null; text: string }> {
  try {
    const vs = await prisma.abVariant.findMany({
      where: { slot: "title", isActive: true, experiment: { slug: "landing-hero", isActive: true } },
      orderBy: { createdAt: "asc" }, select: { id: true, text: true },
    });
    if (!vs.length) return { id: null, text: TITULO_BASE };
    const ck = await cookies();
    const previo = vs.find((v) => v.id === ck.get("qc_lp_t")?.value);
    return previo || vs[Math.floor(Math.random() * vs.length)];
  } catch {
    return { id: null, text: TITULO_BASE };
  }
}

export default async function VarianteD() {
  const t = await elegirTitulo();
  return <><ExpContador variante="d" /><LandingPage initialTitleText={t.text} initialTitleId={t.id} /></>;
}
