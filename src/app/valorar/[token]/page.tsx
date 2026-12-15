// Encuesta de QuieroComer que llega por correo: «¿Cómo salió tu pedido?» (valoración propia, ver
// src/lib/marketplace/valoraciones.ts). La estrella tocada en el correo llega como ?e=N y se guarda sola.
import type { Metadata } from "next";
import { pedidoPorToken } from "@/lib/marketplace/valoraciones";
import Valorar from "./Valorar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "¿Cómo salió tu pedido? · QuieroComer", robots: { index: false, follow: false } };

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { token } = await params;
  const { e } = await searchParams;
  const p = await pedidoPorToken(token);
  const ini = Math.round(Number(e));
  return (
    <Valorar
      token={token}
      ok={!!p}
      local={p?.nombre || ""}
      logo={p?.logo || null}
      inicial={ini >= 1 && ini <= 5 ? ini : p?.estrellas || 0}
      guardarInicial={ini >= 1 && ini <= 5 && !!p}
      comentario={p?.comentario || ""}
    />
  );
}
