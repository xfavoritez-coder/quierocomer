"use client";
// Inventario › Configuración (diseño nuevo, 004 «Inventario v61»).
import { useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, PageHead, Switch, Toast, V2Styles } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Cfg = { ingresoManualEnabled: boolean; mostrarPreciosConIva: boolean; conteoCiego: boolean; recordatorioConteo: string | null; avisoMinimo: boolean; mostrarUnidadEnNombre: boolean; mostrarPresentacionEnNombre: boolean; mostrarVistaGaleria: boolean; ingresoConIva: boolean; locales: string[]; descuentoVentaAuto: boolean; descuentoDisponible?: boolean };
const REC: [string, string][] = [["lunes", "Cada lunes"], ["diario", "Cada día"], ["quincena", "Cada 15 días"], ["fin_mes", "A fin de mes"], ["", "Nunca"]];

export default function ConfiguracionV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/config?restaurantId=${restaurantId}`).then((r) => r.json()).then(setCfg).catch(() => setCfg(null));
  }, [restaurantId]);

  // Desde Recetas › «Configurar» (#descuento-venta): lleva directo al interruptor.
  useEffect(() => {
    if (cfg && typeof window !== "undefined" && window.location.hash === "#descuento-venta") {
      document.getElementById("descuento-venta")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [cfg]);

  const save = async (patch: Partial<Cfg>) => {
    const prev = cfg;
    setCfg((c) => (c ? { ...c, ...patch } : c));
    const r = await fetch("/api/panel/bodega/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...patch }) });
    if (r.ok) setToast("Guardado"); else { setCfg(prev); setToast("No se pudo guardar"); }
    setTimeout(() => setToast(null), 2000);
  };

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Configuración de Bodega" lead="Cómo se muestran los precios, cómo entra el stock y cuándo contar." />
      {!cfg ? <CargaQC enPagina /> : (<>
        <div id="descuento-venta"><Box title="Ventas"><Switch on={!!cfg.descuentoVentaAuto} onChange={(v) => save({ descuentoVentaAuto: v })} label="Descontar automáticamente de la bodega con cada venta" hint={cfg.descuentoDisponible === false ? "Disponible pronto: falta activarlo en el sistema." : "Cada venta (POS, tienda online, Toteat y Uber Eats) descuenta los insumos de su receta al enviarse a cocina. Si se anula, vuelven a la bodega."} /></Box></div>
        <Box title="Precios">
          <Switch on={cfg.mostrarPreciosConIva} onChange={(v) => save({ mostrarPreciosConIva: v })} label="Mostrar precios con IVA" hint="En Stock, Recetas y Compras. Los márgenes siempre se calculan sin IVA." />
          <Switch on={cfg.ingresoConIva} onChange={(v) => save({ ingresoConIva: v })} label="Ingresar el precio de los insumos con IVA" hint="Al crear o editar un insumo, el «Precio por unidad» se escribe con IVA incluido. El sistema guarda el neto (÷ 1,19) para los costos y recetas. No afecta el precio de las compras, que ya se ingresa con y sin IVA." />
        </Box>
        <Box title="Productos">
          <Switch on={cfg.mostrarUnidadEnNombre} onChange={(v) => save({ mostrarUnidadEnNombre: v })} label="Mostrar la unidad en el nombre del producto" hint="En Stock, junto al nombre aparece su unidad: «Arroz Sushi (Kilo)», «Azúcar mini (Unidad)». Útil cuando tienes productos iguales en distinta medida." />
          <Switch on={cfg.mostrarPresentacionEnNombre} onChange={(v) => save({ mostrarPresentacionEnNombre: v })} label="Mostrar la presentación en el nombre del producto" hint="En Stock, junto al nombre aparece su contenido por unidad: «Azúcar mini (5 g)», «Té Lipton (100 un)». Solo en los insumos que tienen presentación definida." />
          <Switch on={cfg.mostrarVistaGaleria} onChange={(v) => save({ mostrarVistaGaleria: v })} label="Ver los productos en cuadrícula (galería)" hint="En Stock, los insumos se muestran como tarjetas en una cuadrícula que aprovecha todo el ancho de la pantalla, en vez de una lista. Ideal para computador." />
        </Box>
        <Box title="Stock"><Switch on={cfg.ingresoManualEnabled} onChange={(v) => save({ ingresoManualEnabled: v })} label="Permitir ingreso manual" hint="Si lo apagas, el botón «+ Ingreso» del insumo se oculta y el stock solo entra con Compras. Los retiros y mermas siguen disponibles." /></Box>
        <Box title="Conteo físico">
          <Switch on={cfg.conteoCiego} onChange={(v) => save({ conteoCiego: v })} label="Conteo sin ver cuánto debería haber" hint="Quien cuenta no ve el stock del sistema. Así el conteo es honesto." />
          <div className="q-bcr"><b>Recordarme contar</b>
            <select value={cfg.recordatorioConteo || ""} onChange={(e) => save({ recordatorioConteo: e.target.value || null })}>{REC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
        </Box>
        <Box title="Avisos"><Switch on={cfg.avisoMinimo} onChange={(v) => save({ avisoMinimo: v })} label="Avisarme cuando algo llega al mínimo" hint="Te llega un aviso en Inicio y por correo, una vez al día, con lo que hay que pedir." /></Box>
        {cfg.locales.length > 1 && <Box title="Bodega compartida"><p className="q-bcp">Esta bodega la usan {cfg.locales.map((l, i) => <span key={l}>{i ? (i === cfg.locales.length - 1 ? " y " : ", ") : ""}<b>{l}</b></span>)}. Las ventas de todos descuentan del mismo stock.</p></Box>}
      </>)}
      <Toast text={toast} />
      <style>{`
        .q-bcr{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-top:1px solid #F3F1EC}
        .q-bcr select{font:inherit;padding:9px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;min-width:170px}
        .q-bcp{margin:4px 18px 16px;line-height:1.5;color:var(--ink2)}
      `}</style>
    </div>
  );
}
