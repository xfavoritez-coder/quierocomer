"use client";
// Inventario › Compras (diseño nuevo, 004 «Inventario v60»): lista con indicadores y filtros.
// Filtro con su propia dirección (?ver=por-pagar|pagadas). El detalle y «Registrar compra»
// usan por ahora las pantallas existentes (/panel/bodega/compras/[id] y /nueva).
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Av, Box, Btn, Empty, PageHead, Pill, Row, Seg, Stats, V2Styles, fmt, initials } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Compra = { id: string; fecha: string; proveedorId: string | null; proveedorNombre: string | null; documentoTipo: string | null; documentoFolio: string | null; totalDeclarado: number | null; estadoPago: string | null; _count: { lineas: number } };
type Ver = "todas" | "por-pagar" | "pagadas";
const DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", nota_entrega: "Nota de entrega" };

export default function ComprasV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [list, setList] = useState<Compra[] | null>(null);
  const [ver, setVerS] = useState<Ver>("todas");
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("ver"); if (v === "por-pagar" || v === "pagadas") setVerS(v); }, []);
  const setVer = (v: Ver) => {
    const url = new URL(window.location.href);
    if (v === "todas") url.searchParams.delete("ver"); else url.searchParams.set("ver", v);
    window.history.replaceState(null, "", url.pathname + url.search); setVerS(v);
  };
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/compras?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setList(d.compras || [])).catch(() => setList([]));
  }, [restaurantId]);

  const now = new Date();
  const mes = now.toLocaleDateString("es-CL", { month: "long" });
  const all = list || [];
  const delMes = all.filter((c) => { const f = new Date(c.fecha); return f.getMonth() === now.getMonth() && f.getFullYear() === now.getFullYear(); });
  const porPagar = all.filter((c) => c.estadoPago !== "pagada");
  const shown = useMemo(() => [...all].sort((a, b) => +new Date(b.fecha) - +new Date(a.fecha)).filter((c) => ver === "todas" || (ver === "pagadas" ? c.estadoPago === "pagada" : c.estadoPago !== "pagada")), [all, ver]);
  const grupos = useMemo(() => {
    const g: [string, Compra[]][] = [];
    shown.forEach((c) => {
      const t = new Date(c.fecha).toLocaleDateString("es-CL", { month: "long", year: "numeric" });
      const k = t[0].toUpperCase() + t.slice(1);
      const last = g[g.length - 1]; if (last && last[0] === k) last[1].push(c); else g.push([k, [c]]);
    });
    return g;
  }, [shown]);

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Compras" lead="Lo que le compras a tus proveedores. Al registrarla, el stock sube solo."
        actions={<Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>} />
      {list === null ? <CargaQC enPagina /> : !all.length ? (
        <Box><Empty title="Aún no hay compras" text="Registra tu primera compra con la factura o boleta: el stock sube solo." action={<Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>} /></Box>
      ) : (<>
        <Stats items={[
          { label: `Compraste en ${mes}`, value: fmt(delMes.reduce((s, c) => s + (c.totalDeclarado || 0), 0)), sub: `${delMes.length} ${delMes.length === 1 ? "compra" : "compras"}` },
          { label: "Por pagar", value: fmt(porPagar.reduce((s, c) => s + (c.totalDeclarado || 0), 0)), tone: porPagar.length ? "warn" : undefined, sub: `${porPagar.length} ${porPagar.length === 1 ? "compra" : "compras"}` },
          { label: "Proveedores este mes", value: new Set(delMes.map((c) => c.proveedorId || c.proveedorNombre)).size },
        ]} />
        <div style={{ marginBottom: 12 }}><Seg value={ver} onChange={setVer} options={[["todas", "Todas"], ["por-pagar", `Por pagar · ${porPagar.length}`], ["pagadas", "Pagadas"]]} /></div>
        {!shown.length ? <Box><Empty title={ver === "por-pagar" ? "No debes nada" : "No hay compras pagadas"} /></Box> : grupos.map(([k, cs]) => (
          <div key={k}>
            <div className="q-rgh">{k}</div>
            <Box>{cs.map((c) => (
              <Row key={c.id} onClick={() => (window.location.href = `/panel/bodega/compras/${c.id}`)} lead={<Av text={initials(c.proveedorNombre)} />}
                title={c.proveedorNombre || "Sin proveedor"}
                sub={[DOC[c.documentoTipo || ""] ? `${DOC[c.documentoTipo || ""]}${c.documentoFolio ? " " + c.documentoFolio : ""}` : "", new Date(c.fecha).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" }), `${c._count.lineas} ${c._count.lineas === 1 ? "insumo" : "insumos"}`].filter(Boolean).join(" · ")}
                right={<><b>{fmt(c.totalDeclarado || 0)}</b><Pill tone={c.estadoPago === "pagada" ? "ok" : "warn"}>{c.estadoPago === "pagada" ? "Pagada" : "Por pagar"}</Pill></>} />
            ))}</Box>
          </div>
        ))}
      </>)}
      <style>{`.q-rgh{font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 8px}.q-row-r .q-pill{margin-top:4px}`}</style>
    </div>
  );
}
