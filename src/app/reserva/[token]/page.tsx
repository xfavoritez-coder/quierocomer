// «Mi reserva»: link del correo (quierocomer.com/reserva/<token>). Ver, confirmar, cambiar o cancelar sin cuenta.
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import MiReserva from "@/components/reservas/MiReserva";
import { vistaPorToken } from "@/lib/reservas/cargarVista";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mi reserva", robots: { index: false, follow: false } };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#F5F5F4" };

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ r?: string }> }) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const v = await vistaPorToken(token);
  if (!v) notFound();
  const r = sp.r === "si" || sp.r === "no" ? sp.r : null;
  return <MiReserva inicial={v} base={BASE} r={r} />;
}
