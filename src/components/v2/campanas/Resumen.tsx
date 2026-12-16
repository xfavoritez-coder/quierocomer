"use client";
// Campañas y recuperación › Resumen (dic 2026, prototipo aprobado por el dueño). Lo que vendieron los correos en
// los últimos 30 días: Recuperación + Campañas + Automáticas. Carga rápido: /api/panel/campanas/resumen no lee la
// base de clientes. Con «Todas las sucursales» suma las sucursales de la vista.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { Girando, V2Styles, fmt } from "@/components/v2/ui";

type Datos = {
  dias: number; ventas: number;
  volvieron: { total: number; recuperacion: number; campanas: number };
  correos: { enviados: number; abiertos: number };
  recuperacion: { activas: number; total: number; pct: number | null; recuperados: number; ventas: number; enviados: number };
  autos: { key: string; nombre: string; cuando: string; activa: boolean; pidieron: number; ventas: number; enviados: number }[];
  campanas: { id: string; nombre: string; estado: string; fecha: string; enviados: number; pidieron: number; ventas: number }[];
  hayCampanas: boolean;
};

const nf = (n: number) => n.toLocaleString("es-CL");
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });
const ICO: Record<string, string> = { bienvenida: "👋", cumple: "🎂", fiel: "⭐" };
// Lo último cargado por sucursal: al volver a la pantalla se ve al instante y se actualiza por detrás.
const cache = new Map<string, Datos>();

export default function ResumenCampanas() {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const rid = session?.selectedRestaurantId || null;
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : rid ? [rid] : [];
  const clave = ids.join(",");
  const [d, setD] = useState<Datos | null>(() => cache.get(clave) || null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!clave) return;
    let vivo = true;
    setD(cache.get(clave) || null); setErr(false);
    const q = clave.includes(",") ? `ids=${clave}` : `restaurantId=${clave}`;
    fetch(`/api/panel/campanas/resumen?${q}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j: Datos) => {
      if (!vivo) return; cache.set(clave, j); setD(j);
    }).catch(() => { if (vivo && !cache.get(clave)) setErr(true); });
    return () => { vivo = false; };
  }, [clave]);

  const abrio = d && d.correos.enviados ? Math.round((d.correos.abiertos / d.correos.enviados) * 100) : null;
  const recOn = !!d && d.recuperacion.activas > 0;
  const nada = !!d && !recOn && !d.autos.some((a) => a.activa) && !d.hayCampanas;

  return (
    <div className="q cr-rs">
      <V2Styles /><style>{CSS}</style>
      <div className="q-hd">
        <div><h1>Campañas y recuperación</h1><p className="q-lead">Correos que hacen volver a tus clientes. Últimos 30 días.</p></div>
        <div className="q-hd-a"><Link href="/panel/campanas/lista?nueva=1&paso=1" className="q-btn q-pri rs-nueva"><Plus /> Nueva campaña</Link></div>
      </div>

      {err && !d && <div className="q-err">No se pudo cargar el resumen. <button className="q-link" onClick={() => location.reload()}>Reintentar</button></div>}
      {!d && !err && <Girando texto="Cargando resumen…" />}

      {d && (<>
        {nada && (
          <div className="rs-ini">
            <b>Empieza en 3 pasos</b>
            <div className="rs-ini-g">
              <Link href="/panel/campanas/recuperacion"><span>1</span><div><b>Enciende Recuperación</b><small>Le escribimos solos a quien dejó de venir.</small></div><ChevronRight /></Link>
              <Link href="/panel/campanas/automaticas"><span>2</span><div><b>Enciende cumpleaños y cliente fiel</b><small>Se envían solos, una vez por cliente.</small></div><ChevronRight /></Link>
              <Link href="/panel/campanas/lista?nueva=1&paso=1"><span>3</span><div><b>Manda tu primera campaña</b><small>A los que más gastan, a los nuevos o a quien quieras.</small></div><ChevronRight /></Link>
            </div>
          </div>
        )}

        <div className="rs-kpis">
          <div className="rs-k rs-hl"><small>Vendido gracias a tus correos</small><b>{fmt(d.ventas)}</b><em>pedidos de clientes que volvieron</em></div>
          <div className="rs-k"><small>Clientes que volvieron</small><b>{nf(d.volvieron.total)}</b><em>{nf(d.volvieron.recuperacion)} por recuperación · {nf(d.volvieron.campanas)} por campañas</em></div>
          <div className="rs-k"><small>Correos enviados</small><b>{nf(d.correos.enviados)}</b><em>{abrio != null ? `${abrio}% los abrió` : "aún sin envíos"}</em></div>
        </div>

        <div className="rs-g">
          <div className="q-box rs-card">
            <div className="rs-ch"><b>Lo que se envía solo</b><Link href="/panel/campanas/automaticas">Ver todo <ArrowRight /></Link></div>
            <p className="rs-cd">Se encienden una vez y trabajan cada día por ti.</p>
            <Link href="/panel/campanas/recuperacion" className="rs-au">
              <span className="rs-ai rs-ai-r">🔄</span>
              <span className="rs-at"><b>Recuperación <em>La que más vende</em></b><small>A quien dejó de venir: encuesta y cupón{d.recuperacion.pct ? ` de ${d.recuperacion.pct}%` : ""}</small></span>
              <span className="rs-an">{recOn ? <><b>{nf(d.recuperacion.recuperados)}</b>volvieron</> : null}</span>
              <span className={`rs-st${recOn ? " on" : ""}`}>{recOn ? (d.recuperacion.total > 1 ? `${d.recuperacion.activas} de ${d.recuperacion.total}` : "Encendida") : "Apagada"}</span>
            </Link>
            {d.autos.map((a) => (
              <Link key={a.key} href={`/panel/campanas/automaticas?auto=${a.key}`} className="rs-au">
                <span className="rs-ai">{ICO[a.key] || "✉️"}</span>
                <span className="rs-at"><b>{a.nombre}</b><small>{a.cuando}</small></span>
                <span className="rs-an">{a.activa ? <><b>{nf(a.pidieron)}</b>volvieron</> : null}</span>
                <span className={`rs-st${a.activa ? " on" : ""}`}>{a.activa ? "Encendida" : "Apagada"}</span>
              </Link>
            ))}
          </div>

          <div className="q-box rs-card">
            <div className="rs-ch"><b>Últimas campañas</b><Link href="/panel/campanas/lista">Ver todas <ArrowRight /></Link></div>
            <p className="rs-cd">Las que armaste tú, para un grupo de clientes.</p>
            {d.campanas.length ? d.campanas.map((c) => (
              <Link key={c.id} href={`/panel/campanas/lista?ver=${c.id}`} className="rs-cp">
                <span><b>{c.nombre}</b><small>{c.estado === "programada" ? "Programada · " : ""}{fecha(c.fecha)}{c.enviados ? ` · ${nf(c.enviados)} enviados` : ""}</small></span>
                <span className="rs-cpn"><b className={c.ventas ? "up" : ""}>{fmt(c.ventas)}</b><small>{nf(c.pidieron)} pidieron</small></span>
              </Link>
            )) : (
              <div className="rs-vacio">
                <span>✉️</span>
                <b>Aún no mandas campañas</b>
                <small>Elige un grupo de clientes —los que más gastan, los nuevos, los que piden un plato— y escríbeles con tu marca.</small>
                <Link href="/panel/campanas/lista?nueva=1&paso=1" className="q-btn q-pri rs-nueva"><Plus /> Crear mi primera campaña</Link>
              </div>
            )}
          </div>
        </div>
        <p className="q-note">«Volvieron» cuenta a los clientes que pidieron después del correo (hasta 7 días en campañas, con el cupón o volviendo a pedir en recuperación), en cualquier canal.</p>
      </>)}
    </div>
  );
}

const CSS = `
.cr-rs .up{color:#15803D!important}
.q .rs-nueva{display:inline-flex;align-items:center;gap:6px;text-decoration:none;white-space:nowrap}.rs-nueva svg{width:16px;height:16px}
.rs-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:14px}
.rs-k{background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px 18px;min-width:0}
.rs-k small{display:block;font-size:12.5px;font-weight:600;color:var(--ink3)}
.rs-k b{display:block;font-size:28px;font-weight:800;letter-spacing:-.02em;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;color:var(--ink)}
.rs-k em{display:block;font-style:normal;font-size:12.5px;color:var(--ink3);margin-top:3px}
.rs-hl{background:radial-gradient(120% 150% at 0% 0%,#FFF1C2 0%,#FFF8E6 55%,#fff 100%);border-color:#F3E2B5}
.rs-hl em{color:#8A5A00}
.rs-g{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}
.q .rs-card{padding:16px 18px 8px;margin:0}
.rs-ch{display:flex;align-items:center;justify-content:space-between;gap:10px}.rs-ch>b{font-size:15.5px;color:var(--ink)}
.rs-ch a{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:700;color:var(--amber-ink);text-decoration:none;white-space:nowrap}.rs-ch a svg{width:14px;height:14px}
.rs-cd{margin:2px 0 8px;font-size:13px;color:var(--ink3)}
.rs-au{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #F3F1EC;text-decoration:none;color:inherit}
.rs-au:hover .rs-at>b{text-decoration:underline}
.rs-ai{width:38px;height:38px;border-radius:11px;background:#FAF7F0;display:grid;place-items:center;font-size:18px;flex:none}
.rs-ai-r{background:#FFF4D6}
.rs-at{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rs-at>b{font-size:14px;color:var(--ink);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.rs-at em{font-style:normal;font-size:11px;font-weight:700;padding:1px 8px;border-radius:99px;background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A;white-space:nowrap}
.rs-at small{font-size:12.5px;color:var(--ink3);line-height:1.4}
.rs-an{flex:none;text-align:right;font-size:12px;color:var(--ink3);white-space:nowrap}.rs-an b{display:block;font-size:14px;color:var(--ink)}
.rs-st{flex:none;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:#F1EFEA;color:var(--ink3);white-space:nowrap}.rs-st.on{background:#E8F6EC;color:#15803D}
.rs-cp{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid #F3F1EC;text-decoration:none;color:inherit}
.rs-cp>span:first-child{min-width:0;display:flex;flex-direction:column;gap:2px}.rs-cp b{font-size:14px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-cp small{font-size:12.5px;color:var(--ink3)}
.rs-cp:hover>span:first-child b{text-decoration:underline}
.rs-cpn{flex:none;text-align:right;display:flex;flex-direction:column;gap:2px;font-variant-numeric:tabular-nums}
.rs-vacio{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:18px 8px 16px;border-top:1px solid #F3F1EC}
.rs-vacio>span{width:46px;height:46px;border-radius:14px;background:#FFF4D6;display:grid;place-items:center;font-size:22px;margin-bottom:4px}
.rs-vacio>b{font-size:15px;color:var(--ink)}.rs-vacio>small{font-size:13px;color:var(--ink3);max-width:340px;line-height:1.5;margin-bottom:8px}
.rs-ini{border:1px solid #F3E2B5;background:#FFFBF0;border-radius:16px;padding:16px 18px;margin-bottom:14px}
.rs-ini>b{display:block;font-size:15px;color:var(--ink);margin-bottom:10px}
.rs-ini-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.rs-ini-g a{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;text-decoration:none;color:inherit;min-width:0}
.rs-ini-g a:hover{border-color:#F7DD9A}
.rs-ini-g a>span{width:26px;height:26px;border-radius:50%;background:#FFF4D6;color:#A86E00;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none}
.rs-ini-g a>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.rs-ini-g b{font-size:13.5px;color:var(--ink)}.rs-ini-g small{font-size:12px;color:var(--ink3);line-height:1.4}
.rs-ini-g svg{width:16px;height:16px;color:var(--mute);flex:none}
@media(max-width:900px){.rs-g{grid-template-columns:1fr}.rs-ini-g{grid-template-columns:1fr}}
@media(max-width:640px){.rs-kpis{grid-template-columns:1fr 1fr}.rs-hl{grid-column:span 2}.rs-k b{font-size:24px}.rs-an{display:none}}
`;
