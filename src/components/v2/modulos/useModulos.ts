"use client";
// Datos que comparten «Más módulos» y las vitrinas: suscripción (precios reales y lo contratado),
// estado de Loyalty y los productos de Mi carta para el celular de la vitrina.
import { useCallback, useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import type { Local, LoyaltyInfo, SubData } from "./catalogo";

export type Prod = { id: string; name: string; foto: string | null; price: number; discountPrice?: number | null };

/** Quién ve vitrinas y Más módulos (004): dueño y administrador. */
export function puedeVerModulos(role?: string | null) {
  return role === "OWNER" || role === "SUPERADMIN" || role === "ADMIN";
}
/** Quién puede activar (Revisión final): quien tiene el permiso «Mi suscripción». */
export function puedeActivar(role: string | null | undefined, menuSections?: string[] | null) {
  if (role === "OWNER" || role === "SUPERADMIN") return true;
  if (role === "ADMIN") return !Array.isArray(menuSections) || menuSections.includes("subscription");
  return false;
}

export function useModulos(conCarta = false) {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const local = session?.restaurants.find((r) => r.id === rid) as Local | undefined;
  const [sub, setSub] = useState<SubData | null>(null);
  const [loy, setLoy] = useState<LoyaltyInfo>(null);
  const [prods, setProds] = useState<Prod[] | null>(null);
  const [err, setErr] = useState(false);

  const load = useCallback(() => {
    if (!rid) return;
    setErr(false);
    fetch(`/api/billing/subscription-data?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (d?.catalog) setSub(d); else setErr(true); }).catch(() => setErr(true));
    fetch(`/api/billing/status?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null))
      .then((d) => setLoy({ hasLoyalty: !!d?.hasLoyalty, billingExempt: !!d?.billingExempt }))
      .catch(() => setLoy({ hasLoyalty: false, billingExempt: false }));
  }, [rid]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!rid || !conCarta) return;
    fetch(`/api/panel/carta?restaurantId=${rid}`).then((r) => r.json()).then((d) => {
      const ps: (Prod & { estado?: string })[] = Array.isArray(d?.productos) ? d.productos : [];
      const vis = ps.filter((p) => p.estado !== "oculto" && p.price > 0);
      // Primero los que tienen foto, para que el celular se vea como su carta.
      setProds([...vis.filter((p) => p.foto), ...vis.filter((p) => !p.foto)].slice(0, 6));
    }).catch(() => setProds([]));
  }, [rid, conCarta]);

  return { session, rid, local, sub, loy, prods, err, reload: load };
}
