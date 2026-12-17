"use client";
// Reservas › Reseñas (dic 2026): lo que respondieron los comensales al correo «¿Qué te pareció?». Las notas altas
// se invitaron a Google; las demás quedaron aquí, solo para el local. Al abrir la pantalla se marcan como leídas.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Empty, Girando, PageHead, Stats, V2Styles } from "@/components/v2/ui";
import { api, Chip, fCorta, RS_CSS, useRid } from "./base";

type Op = { id: string; nombre: string; email: string; personas: number; fecha: string; hora: string; nota: number; opinion: string | null; opinionAt: string | null; fueGoogle: boolean; opinionLeida: boolean };
type Datos = { promedio: number | null; total: number; enviadas: number; aGoogle: number; internas: number; sinLeer: number; dist: number[]; googleDesde: number; encuestaActiva: boolean; tieneGoogle: boolean; lista: Op[] };

function Estrellas({ n }: { n: number }) {
  return <span className="rr-st" aria-label={`${n} de 5`}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= n ? "on" : ""}>★</i>)}</span>;
}

export default function Resenas() {
  const rid = useRid();
  const [d, setD] = useState<Datos | null>(null);
  const [err, setErr] = useState(false);
  const [filtro, setFiltro] = useState<"todas" | "internas" | "google">("todas");

  useEffect(() => {
    if (!rid) return;
    let vivo = true;
    api<Datos>(`/api/panel/reservas/resenas?restaurantId=${rid}`).then((j) => {
      if (!vivo) return; setD(j);
      if (j.sinLeer) void api("/api/panel/reservas/resenas", { method: "PATCH", json: { restaurantId: rid, leidas: true } }).catch(() => {});
    }).catch(() => vivo && setErr(true));
    return () => { vivo = false; };
  }, [rid]);

  const lista = useMemo(() => (d?.lista || []).filter((o) => filtro === "todas" || (filtro === "google" ? o.fueGoogle : o.nota < d!.googleDesde)), [d, filtro]);

  return (
    <div className="q rr">
      <V2Styles /><style>{RS_CSS + CSS}</style>
      <PageHead title="Reseñas" lead="Después de cada visita le preguntamos «¿Qué te pareció?». Las notas altas van a Google; las demás llegan solo a ti." />
      {err && <div className="q-err">No se pudieron cargar las reseñas.</div>}
      {!d && !err && <Girando />}
      {d && (
        <>
          {(!d.encuestaActiva || !d.tieneGoogle) && (
            <div className="rr-av">
              {!d.encuestaActiva ? <>El correo «¿Qué te pareció?» está apagado. <Link className="q-link" href="/panel/reservas/configuracion#correos">Encenderlo</Link></>
                : <>Falta el link de reseñas de Google: sin él, las notas altas no se pueden invitar a Google. <Link className="q-link" href="/panel/reservas/configuracion#correos">Agregarlo</Link></>}
            </div>
          )}
          <Stats items={[
            { label: "Nota promedio", value: d.promedio != null ? d.promedio.toFixed(1).replace(".", ",") : "—", sub: d.total ? `${d.total} ${d.total === 1 ? "respuesta" : "respuestas"}` : "Sin respuestas aún" },
            { label: "Respondieron", value: d.enviadas ? `${Math.round((d.total / d.enviadas) * 100)}%` : "—", sub: `${d.enviadas} correos enviados` },
            { label: "Invitadas a Google", value: d.aGoogle, tone: d.aGoogle ? "up" : undefined },
            { label: "Solo para ti", value: d.internas, tone: d.internas ? "warn" : undefined },
          ]} />
          {d.total > 0 && (
            <div className="q-box pad rr-dist">
              {[5, 4, 3, 2, 1].map((k) => {
                const n = d.dist[k - 1], p = d.total ? n / d.total : 0;
                return <div key={k} className="rr-fila"><span>{k} ★</span><div className="rr-bar"><i style={{ width: `${Math.max(p * 100, n ? 2 : 0)}%` }} /></div><b>{n}</b></div>;
              })}
            </div>
          )}
          <div className="rs-tabs" style={{ margin: "4px 0 10px" }}>
            {([["todas", "Todas", d.total], ["internas", "Solo para ti", d.internas], ["google", "Invitadas a Google", d.aGoogle]] as const).map(([k, l, n]) => (
              <button key={k} className={`rs-tab${filtro === k ? " on" : ""}`} onClick={() => setFiltro(k)}>{l}<b>{n}</b></button>
            ))}
          </div>
          {!lista.length ? <Empty title="Todavía no hay reseñas" text="Llegan solas: el día después de cada visita le enviamos el correo al comensal." /> : (
            <div className="q-box">
              {lista.map((o) => (
                <div key={o.id} className={`rr-op${!o.opinionLeida && o.nota < d.googleDesde ? " nueva" : ""}`}>
                  <div className="rr-op-h">
                    <Estrellas n={o.nota} />
                    <b>{o.nombre}</b>
                    {o.fueGoogle ? <Chip tono="ok">Invitada a Google</Chip> : o.nota < d.googleDesde ? <Chip>Solo para ti</Chip> : <Chip tono="gris">Nota alta</Chip>}
                  </div>
                  {o.opinion ? <p>«{o.opinion}»</p> : <p className="rr-sin">{o.fueGoogle ? "Lo invitamos a contarlo en Google." : "Dejó la nota sin comentario."}</p>}
                  <small>Visita del {fCorta(o.fecha)} a las {o.hora} · {o.personas} {o.personas === 1 ? "persona" : "personas"}{o.email ? ` · ${o.email}` : ""}</small>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const CSS = `
.rr-av{background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;padding:10px 14px;margin:0 0 14px;font-size:13.5px;color:#57534E}
.rr-dist{display:grid;gap:6px;max-width:560px}
.rr-fila{display:grid;grid-template-columns:38px minmax(0,1fr) 34px;gap:10px;align-items:center;font-size:13px}
.rr-fila span{color:var(--ink2);font-weight:600;white-space:nowrap}
.rr-fila b{text-align:right;font-variant-numeric:tabular-nums}
.rr-bar{height:8px;border-radius:8px;background:#F3F1EC;overflow:hidden}
.rr-bar i{display:block;height:100%;border-radius:8px;background:#FEAC01}
.rr-op{padding:14px 18px;border-top:1px solid #F3F1EC}
.rr-op:first-child{border-top:0}
.rr-op.nueva{background:#FFFDF6}
.rr-op-h{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.rr-op-h b{font-weight:700}
.rr-op p{margin:6px 0 4px;font-size:14px;line-height:1.5;color:var(--ink);overflow-wrap:anywhere}
.rr-op .rr-sin{color:var(--ink3)}
.rr-op small{color:var(--ink3);font-size:12px;overflow-wrap:anywhere}
.rr-st{display:inline-flex;gap:1px;font-size:15px;line-height:1}
.rr-st i{font-style:normal;color:#E7E5E4}.rr-st i.on{color:#FEAC01}
@media (max-width:640px){.q-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
`;
