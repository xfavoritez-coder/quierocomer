// «¿Qué te pareció?»: link de las estrellas del correo (quierocomer.com/reserva/<token>/opinion?n=5).
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Opinion from "@/components/reservas/Opinion";
import { vistaPorToken } from "@/lib/reservas/cargarVista";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "¿Qué te pareció?", robots: { index: false, follow: false } };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#F5F5F4" };

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ n?: string }> }) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const v = await vistaPorToken(token);
  if (!v) notFound();
  const n = Math.round(Number(sp.n));
  return <Opinion inicial={v} n={n >= 1 && n <= 5 ? n : null} />;
}
