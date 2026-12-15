"use client";
// Inventario › Configuración (diseño nuevo, 004 «Inventario v61»).
import { useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, PageHead, Switch, Toast, V2Styles } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Cfg = { ingresoManualEnabled: boolean; mostrarPreciosConIva: boolean; conteoCiego: boolean; recordatorioConteo: string | null; avisoMinimo: boolean; mostrarUnidadEnNombre: boolean; mostrarPresentacionEnNombre: boolean; mostrarVistaGaleria: boolean; ingresoConIva: boolean; camposObligatorios: boolean; nombreFormato: string; precioConRendimientoEnBodega: boolean; retiroMotivos: string[]; locales: string[]; descuentoVentaAuto: boolean; descuentoDisponible?: boolean };
const REC: [string, string][] = [["lunes", "Cada lunes"], ["diario", "Cada día"], ["quincena", "Cada 15 días"], ["fin_mes", "A fin de mes"], ["", "Nunca"]];
const FMT: [string, string][] = [["free", "Texto libre (tal cual lo escribes)"], ["upper", "TODO EN MAYÚSCULAS"], ["capitalize", "Primera letra en mayúscula"]];

export default function ConfiguracionV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nuevoMotivo, setNuevoMotivo] = useState("");

  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/config?restaurantId=${restaurantId}`).then((r) => r.json()).then(setCfg).catch(() => setCfg(null));
  }, [restaurantId]);

  // Desde Recetas › «Configurar» (#descuento-venta) o desde Stock › retiro (#retiro-motivos): lleva directo.
  useEffect(() => {
    if (cfg && typeof window !== "undefined") {
      const h = window.location.hash.slice(1);
      if (h === "descuento-venta" || h === "retiro-motivos") document.getElementById(h)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [cfg]);

  const save = async (patch: Partial<Cfg>) => {
    const prev = cfg;
    setCfg((c) => (c ? { ...c, ...patch } : c));
    const r = await fetch("/api/panel/bodega/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...patch }) });
    if (r.ok) setToast("Guardado"); else { setCfg(prev); setToast("No se pudo guardar"); }
    setTimeout(() => setToast(null), 2000);
  };

  const agregarMotivo = () => {
    const t = nuevoMotivo.trim().slice(0, 24);
    if (!t || !cfg) return;
    if (cfg.retiroMotivos.some((m) => m.toLowerCase() === t.toLowerCase())) { setNuevoMotivo(""); return; }
    if (cfg.retiroMotivos.length >= 10) { setToast("Máximo 10 motivos"); setTimeout(() => setToast(null), 2000); return; }
    save({ retiroMotivos: [...cfg.retiroMotivos, t] });
    setNuevoMotivo("");
  };
  const quitarMotivo = (m: string) => { if (cfg) save({ retiroMotivos: cfg.retiroMotivos.filter((x) => x !== m) }); };

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Configuración de Bodega" lead="Cómo se muestran los precios, cómo entra el stock y cuándo contar." />
      {!cfg ? <CargaQC enPagina /> : (<>
        <div id="descuento-venta"><Box title="Ventas"><Switch on={!!cfg.descuentoVentaAuto} onChange={(v) => save({ descuentoVentaAuto: v })} label="Descontar automáticamente de la bodega con cada venta" hint={cfg.descuentoDisponible === false ? "Disponible pronto: falta activarlo en el sistema." : "Cada venta (POS, tienda online, Toteat y Uber Eats) descuenta los insumos de su receta al enviarse a cocina. Si se anula, vuelven a la bodega."} /></Box></div>
        <Box title="Precios">
          <Switch on={cfg.mostrarPreciosConIva} onChange={(v) => save({ mostrarPreciosConIva: v })} label="Mostrar precios con IVA" hint="En Stock, Recetas y Compras. Los márgenes siempre se calculan sin IVA." />
          <Switch on={cfg.ingresoConIva} onChange={(v) => save({ ingresoConIva: v })} label="Ingresar el precio de los insumos con IVA" hint="Al crear o editar un insumo, el «Precio por unidad» se escribe con IVA incluido. El sistema guarda el neto (÷ 1,19) para los costos y recetas. No afecta el precio de las compras, que ya se ingresa con y sin IVA." />
          <Switch on={cfg.precioConRendimientoEnBodega} onChange={(v) => save({ precioConRendimientoEnBodega: v })} label="Mostrar el precio con rendimiento en Bodega" hint="En Bodega, el precio por unidad (y por kg o L) de cada insumo se muestra con el rendimiento aplicado: el costo real de lo que se aprovecha, no el de compra. Ej: si un insumo se aprovecha 90%, su precio por kg sube para reflejar la merma. El valor total en stock no cambia." />
        </Box>
        <Box title="Productos">
          <Switch on={cfg.mostrarUnidadEnNombre} onChange={(v) => save({ mostrarUnidadEnNombre: v })} label="Mostrar la unidad en el nombre del producto" hint="En Stock, junto al nombre aparece su unidad: «Arroz Sushi (Kilo)», «Azúcar mini (Unidad)». Útil cuando tienes productos iguales en distinta medida." />
          <Switch on={cfg.mostrarPresentacionEnNombre} onChange={(v) => save({ mostrarPresentacionEnNombre: v })} label="Mostrar la presentación en el nombre del producto" hint="En Stock, junto al nombre aparece su contenido por unidad: «Azúcar mini (5 g)», «Té Lipton (100 un)». Solo en los insumos que tienen presentación definida." />
          <Switch on={cfg.mostrarVistaGaleria} onChange={(v) => save({ mostrarVistaGaleria: v })} label="Ver los productos en cuadrícula (galería)" hint="En Stock, los insumos se muestran como tarjetas en una cuadrícula que aprovecha todo el ancho de la pantalla, en vez de una lista. Ideal para computador." />
          <Switch on={cfg.camposObligatorios} onChange={(v) => save({ camposObligatorios: v })} label="Campos no opcionales obligatorios al crear un producto" hint="Al crear un insumo, exige completar todos los campos que no están marcados como «opcional»: nombre, precio, aprovechamiento y familia. Los marcados como opcional (mínimo, presentación, foto) siguen siendo opcionales." />
          <div className="q-bcr"><b>Formato del nombre del producto</b>
            <select value={cfg.nombreFormato || "free"} onChange={(e) => save({ nombreFormato: e.target.value })}>{FMT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          <p className="q-bcp">Al crear o editar un insumo, su nombre se guarda con este formato. No cambia los nombres que ya existen hasta que los vuelvas a editar.</p>
        </Box>
        <Box title="Stock"><Switch on={cfg.ingresoManualEnabled} onChange={(v) => save({ ingresoManualEnabled: v })} label="Permitir ingreso manual" hint="Si lo apagas, el botón «+ Ingreso» del insumo se oculta y el stock solo entra con Compras. Los retiros y mermas siguen disponibles." /></Box>
        <div id="retiro-motivos"><Box title="Motivos de retiro manual">
          <div className="q-mot">
            <p className="q-moth">Al hacer un «Retiro o merma → Otro retiro», se podrá elegir uno de estos motivos. Si no agregas ninguno, el retiro se registra sin motivo (interno).</p>
            {cfg.retiroMotivos.length > 0 && <div className="q-chips">{cfg.retiroMotivos.map((m) => <span key={m} className="q-chip">{m}<button type="button" aria-label={`Quitar ${m}`} onClick={() => quitarMotivo(m)}>×</button></span>)}</div>}
            <div className="q-motadd">
              <input value={nuevoMotivo} maxLength={24} onChange={(e) => setNuevoMotivo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarMotivo(); } }} placeholder="Ej: Venta, Colación, Limpieza" />
              <button type="button" className="q-motbtn" onClick={agregarMotivo} disabled={!nuevoMotivo.trim()}>Agregar</button>
            </div>
          </div>
        </Box></div>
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
        .q-mot{padding:4px 18px 16px}
        .q-moth{margin:4px 0 12px;line-height:1.5;color:var(--ink2);font-size:13.5px}
        .q-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
        .q-chip{display:inline-flex;align-items:center;gap:7px;padding:6px 7px 6px 13px;background:var(--amber-tint2);border:1px solid #F0E6CE;border-radius:999px;font-weight:600;font-size:13.5px;color:var(--ink)}
        .q-chip button{display:grid;place-items:center;width:19px;height:19px;border:0;border-radius:50%;background:rgba(41,37,36,.12);color:var(--ink2);font-size:14px;line-height:1;cursor:pointer}
        .q-chip button:hover{background:rgba(41,37,36,.25);color:#fff}
        .q-motadd{display:flex;gap:8px;max-width:420px}
        .q-motadd input{flex:1;font:inherit;padding:9px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff}
        .q-motbtn{font:inherit;font-weight:600;padding:9px 16px;border:0;border-radius:10px;background:var(--ink);color:#fff;cursor:pointer}
        .q-motbtn:disabled{opacity:.4;cursor:default}
      `}</style>
    </div>
  );
}
