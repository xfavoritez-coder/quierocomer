"use client";
// Inventario › Compras (diseño nuevo, 004 «Inventario v60»): lista con indicadores y filtros.
// Filtro con su propia dirección (?ver=por-pagar|pagadas). El detalle (?factura=<id>) y «Registrar compra»
// (?registrar=1, con &orden y &proveedor al recibir un pedido) se abren como panel en esta misma página.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Av, Box, Btn, Empty, PageHead, Pill, Row, Seg, Stats, V2Styles, fmt, initials } from "@/components/v2/ui";
import CompraDetallePanel from "@/components/v2/inventario/CompraDetallePanel";
import RegistrarCompraPanel from "@/components/v2/inventario/CompraNueva";

import CargaQC from "@/components/v2/CargaQC";
type Compra = { id: string; fecha: string; proveedorId: string | null; proveedorNombre: string | null; documentoTipo: string | null; documentoFolio: string | null; totalDeclarado: number | null; estadoPago: string | null; _count: { lineas: number } };
type Ver = "todas" | "por-pagar" | "pagadas";
const DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", nota_entrega: "Nota de entrega" };

export default function ComprasV2({ nueva = false }: { nueva?: boolean }) {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [list, setList] = useState<Compra[] | null>(null);
  const [ver, setVerS] = useState<Ver>("todas");
  // Factura abierta = ?factura=<id>. Abrir/cerrar es solo un cambio de query en la MISMA página
  // (sin navegar ni recargar la lista), para que el panel aparezca al instante.
  const [factura, setFactura] = useState<string | null>(null);
  const [registrar, setRegistrar] = useState(nueva);
  const [regKey, setRegKey] = useState(0);
  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(window.location.search);
      const v = q.get("ver"); if (v === "por-pagar" || v === "pagadas") setVerS(v); else setVerS("todas");
      setFactura(q.get("factura"));
      setRegistrar(nueva || q.get("registrar") === "1");
    };
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  const setVer = (v: Ver) => {
    const url = new URL(window.location.href);
    if (v === "todas") url.searchParams.delete("ver"); else url.searchParams.set("ver", v);
    window.history.replaceState(null, "", url.pathname + url.search); setVerS(v);
  };
  const abrirFactura = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("factura", id); else { url.searchParams.delete("factura"); url.searchParams.delete("editar"); url.searchParams.delete("linea"); }
    window.history.replaceState(null, "", url.pathname + url.search); setFactura(id);
  };
  // «Registrar compra» en la misma página (dueño, dic 2026). Desde /nueva (enlaces de otras pantallas) también
  // se ve aquí; al cerrar o guardar, la dirección vuelve a /panel/bodega/compras.
  const urlLista = () => { const url = new URL(window.location.href); if (url.pathname.endsWith("/nueva")) url.pathname = "/panel/bodega/compras"; return url; };
  const abrirRegistrar = (extra: Record<string, string | null> = {}) => {
    const url = urlLista();
    url.searchParams.set("registrar", "1");
    for (const k of ["orden", "proveedor", "factura", "editar", "linea"]) url.searchParams.delete(k);
    for (const [k, v] of Object.entries(extra)) if (v) url.searchParams.set(k, v);
    window.history.replaceState(null, "", url.pathname + url.search);
    setFactura(null); setRegKey((n) => n + 1); setRegistrar(true);
  };
  const cerrarRegistrar = (abrir?: { id: string; agregar: boolean }) => {
    const url = urlLista();
    for (const k of ["registrar", "orden", "proveedor"]) url.searchParams.delete(k);
    if (abrir) { url.searchParams.set("factura", abrir.id); if (abrir.agregar) url.searchParams.set("linea", "nueva"); }
    window.history.replaceState(null, "", url.pathname + url.search);
    setRegistrar(false);
    if (abrir) { setFactura(abrir.id); load(); }
  };
  const [ia, setIa] = useState<{ usados: number; inicio: string } | null>(null);
  const [ordenes, setOrdenes] = useState<{ id: string; numero: number; proveedorId: string | null; proveedorNombre: string; items: unknown[]; paraFecha: string | null; createdAt: string }[]>([]);
  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/compras?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => { setList(d.compras || []); setIa(d.escaneosIA || null); }).catch(() => setList([]));
    fetch(`/api/panel/bodega/ordenes?restaurantId=${restaurantId}&estado=enviada`).then((r) => (r.ok ? r.json() : { ordenes: [] })).then((d) => setOrdenes(d.ordenes || [])).catch(() => {});
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);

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
        actions={<Btn kind="pri" onClick={() => abrirRegistrar()}><Plus />Registrar compra</Btn>} />
      {ordenes.length > 0 && (<>
        {/* Pedidos enviados desde «Por comprar» que aún no llegan (órdenes de compra). */}
        <div className="q-rgh" style={{ marginTop: 0 }}>Por recibir · {ordenes.length}</div>
        <Box>{ordenes.map((o) => {
          const dc = (s: string) => new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" });
          const ir = () => abrirRegistrar({ orden: o.id, proveedor: o.proveedorId });
          return <Row key={o.id} onClick={ir} lead={<Av text={initials(o.proveedorNombre)} />} title={o.proveedorNombre || "Proveedor"}
            sub={[`Pedido N° ${o.numero}`, `enviado ${dc(o.createdAt)}`, o.paraFecha ? `para el ${dc(o.paraFecha)}` : "", `${o.items.length} ${o.items.length === 1 ? "producto" : "productos"}`].filter(Boolean).join(" · ")}
            right={<Btn kind="pri" onClick={(e: React.MouseEvent) => { e.stopPropagation(); ir(); }}>Recibir</Btn>} />;
        })}</Box>
      </>)}
      {list === null ? <CargaQC enPagina /> : !all.length ? (
        <Box><Empty title="Aún no hay compras" text="Registra tu primera compra con la factura o boleta: el stock sube solo." action={<Btn kind="ghost" onClick={() => abrirRegistrar()}><Plus />Registrar compra</Btn>} /></Box>
      ) : (<>
        <Stats items={[
          { label: `Compraste en ${mes}`, value: fmt(delMes.reduce((s, c) => s + (c.totalDeclarado || 0), 0)), sub: `${delMes.length} ${delMes.length === 1 ? "compra" : "compras"}` },
          { label: "Por pagar", value: fmt(porPagar.reduce((s, c) => s + (c.totalDeclarado || 0), 0)), tone: porPagar.length ? "warn" : undefined, sub: `${porPagar.length} ${porPagar.length === 1 ? "compra" : "compras"}` },
          { label: "Proveedores este mes", value: new Set(delMes.map((c) => c.proveedorId || c.proveedorNombre)).size },
          ...(ia ? [{ label: "Leídas con IA", value: ia.usados, sub: `este ciclo, desde el ${new Date(ia.inicio).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}` }] : []),
        ]} />
        <div style={{ marginBottom: 12 }}><Seg value={ver} onChange={setVer} options={[["todas", "Todas"], ["por-pagar", `Por pagar · ${porPagar.length}`], ["pagadas", "Pagadas"]]} /></div>
        {!shown.length ? <Box><Empty title={ver === "por-pagar" ? "No debes nada" : "No hay compras pagadas"} /></Box> : grupos.map(([k, cs]) => (
          <div key={k}>
            <div className="q-rgh">{k}</div>
            <Box>{cs.map((c) => (
              <Row key={c.id} onClick={() => abrirFactura(c.id)} lead={<Av text={initials(c.proveedorNombre)} />}
                title={c.proveedorNombre || "Sin proveedor"}
                sub={[DOC[c.documentoTipo || ""] ? `${DOC[c.documentoTipo || ""]}${c.documentoFolio ? " " + c.documentoFolio : ""}` : "", new Date(c.fecha).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" }), `${c._count.lineas} ${c._count.lineas === 1 ? "insumo" : "insumos"}`].filter(Boolean).join(" · ")}
                right={<><b>{fmt(c.totalDeclarado || 0)}</b><Pill tone={c.estadoPago === "pagada" ? "ok" : "warn"}>{c.estadoPago === "pagada" ? "Pagada" : "Por pagar"}</Pill></>} />
            ))}</Box>
          </div>
        ))}
      </>)}
      <style>{`.q-rgh{font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 8px}.q-row-r .q-pill{margin-top:4px}`}</style>
      {registrar && <RegistrarCompraPanel key={regKey} onClose={() => cerrarRegistrar()} onSaved={(id, agregar) => cerrarRegistrar({ id, agregar })} />}
      {factura && !registrar && <CompraDetallePanel key={factura} id={factura} initial={all.find((c) => c.id === factura)} onClose={() => { abrirFactura(null); load(); }} onChanged={load} />}
    </div>
  );
}
