"use client";
// Sección de /admin/experimento: qué foto de cada antojo de «¿Qué se te antoja?» (/demo) logra más clics.
import { useEffect, useState } from "react";

type Foto = { plato: string; n: string; im: string | null; local: string; vistas: number; clics: number; ctr: number; ganadora: boolean };
type Ant = { antojo: string; fotos: Foto[]; vistas: number; clics: number };
const num = (n: number) => n.toLocaleString("es-CL");
const pct = (n: number) => `${(n * 100).toLocaleString("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
const titulo = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function FotosAntojos() {
  const [d, setD] = useState<{ antojos: Ant[]; minimo: number } | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    fetch("/api/admin/experimento/antojos", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setErr(true));
  }, []);
  return (
    <div className="ex-card">
      <h2>Fotos de «¿Qué se te antoja?» en /demo</h2>
      {err ? <p className="ex-nota">No pudimos cargar las fotos.</p> : !d ? <p className="ex-nota">Cargando…</p> : !d.antojos.length ? (
        <p className="ex-nota">Todavía no hay datos. Se empiezan a juntar apenas la gente vea la sección en /demo.</p>
      ) : (
        <div className="fa">
          {d.antojos.map((a) => (
            <div key={a.antojo} className="fa-a">
              <div className="fa-h"><b>{titulo(a.antojo)}</b><span>{num(a.vistas)} vistas · {num(a.clics)} clics</span></div>
              <div className="fa-l">
                {a.fotos.map((f) => (
                  <div key={f.plato} className={"fa-f" + (f.ganadora ? " on" : "")}>
                    <div className="fa-im">{f.im ? <img src={f.im} alt="" loading="lazy" /> : null}{f.ganadora && <span className="fa-g">Ganadora</span>}</div>
                    <p className="fa-n" title={f.n}>{f.n}</p>
                    {f.local && <p className="fa-lc">{f.local}</p>}
                    <p className="fa-s"><b>{pct(f.ctr)}</b> · {num(f.clics)}/{num(f.vistas)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="ex-nota">Aprende solo: cada vez que alguien ve la sección se anota una vista por foto, y cada toque un clic (últimos 60 días). La foto que logra más clics por vista se muestra más seguido, pero las otras siguen apareciendo para seguir midiendo. «Ganadora» aparece cuando hay al menos {d?.minimo ?? 30} vistas por foto.</p>
      <style>{`
.fa{display:grid;gap:18px}
.fa-h{display:flex;justify-content:space-between;gap:10px;align-items:baseline;margin-bottom:8px;font-size:14px}
.fa-h span{color:#78716C;font-size:12.5px;white-space:nowrap}
.fa-l{display:flex;gap:10px;overflow-x:auto;padding-bottom:4px}
.fa-f{flex:0 0 120px;border:1px solid #E7E5E4;border-radius:12px;padding:6px;background:#fff}
.fa-f.on{border-color:#F7DD9A;background:#FFFBF0}
.fa-im{position:relative;aspect-ratio:1;border-radius:8px;overflow:hidden;background:#F5F5F4}
.fa-im img{width:100%;height:100%;object-fit:cover;display:block}
.fa-g{position:absolute;left:5px;top:5px;background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A;border-radius:999px;font-size:10.5px;font-weight:700;padding:1px 7px}
.fa-n{margin:6px 0 0;font-size:12px;font-weight:600;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fa-lc{margin:1px 0 0;font-size:11px;color:#A8A29E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fa-s{margin:3px 0 0;font-size:11.5px;color:#78716C}
.fa-s b{color:#57534E}
`}</style>
    </div>
  );
}
