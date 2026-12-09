"use client";
// Clientes › Satisfacción y reseñas se separó (dic 2026): la encuesta va a Tienda online › Encuesta y las reseñas
// a Menú digital › Reseñas. Esta dirección queda para los links viejos y lleva a la nueva con los mismos filtros.
// En el diseño actual (v1) muestra Valoraciones, igual que antes.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pickUi } from "@/components/v2/pick";
import { useSessionContext } from "@/lib/admin/SessionContext";
import ValoracionesPage from "../../valoraciones/page";

function SatisfaccionMovida() {
  const router = useRouter();
  const session = useSessionContext();
  const listo = !!session && !session.loading;
  const tienda = !!(session?.restaurants.find((r) => r.id === session.selectedRestaurantId) as { ecommerceEnabled?: boolean } | undefined)?.ecommerceEnabled;
  useEffect(() => {
    if (!listo) return;
    const sp = new URLSearchParams(window.location.search);
    // Sin tienda online no hay encuesta: lleva a las reseñas de la carta.
    const resenas = sp.get("pestana") === "resenas" || !tienda;
    sp.delete("pestana");
    const q = sp.toString();
    router.replace(`${resenas ? "/panel/menu-digital/resenas" : "/panel/ecommerce/encuesta"}${q ? `?${q}` : ""}`);
  }, [listo, tienda, router]);
  return null;
}

export default pickUi(ValoracionesPage, SatisfaccionMovida);
