"use client";
// En el diseño actual (v1) «Más módulos» no existe: lleva a Mi suscripción, donde se suman los módulos hoy.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MasModulosV1() {
  const router = useRouter();
  useEffect(() => { router.replace("/panel/suscripcion"); }, [router]);
  return null;
}
