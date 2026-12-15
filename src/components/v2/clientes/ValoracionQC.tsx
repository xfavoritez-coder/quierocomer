"use client";
// Panel › Tienda online › Encuestas: «Valoración QuieroComer» (dueño, dic 2026). Solo lectura.
// Es la nota propia de QuieroComer: la dan solo los clientes que pidieron por QuieroComer, en una encuesta que
// manda QuieroComer (no la encuesta del local). El público ve solo las estrellas (desde 3 opiniones);
// los comentarios los ve el local y el admin.
import { useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";

type Op = { local: string; estrellas: number; comentario: string | null; creado: string };
type D = { promedio: number | null; total: number; porEstrella: number[]; lista: Op[]; minimo: number };
const STAR = "m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z";
const Est = ({ n, s = 14 }: { n: number; s?: number }) => (
  <span className="vqc-es" aria-label={`${n} de 5`}>{[1, 2, 3, 4, 5].map((i) => <svg key={i} width={s} height={s} viewBox="0 0 24 24"><path d={STAR} fill={i <= Math.round(n) ? "#FEAC01" : "#E7E5E4"} /></svg>)}</span>
);
const fecha = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });

export default function ValoracionQC() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const vista = useVistaSucursal();
  const ids = vista.tipo === "una" ? null : vista.ids;
  const q = ids ? `ids=${ids.join(",")}` : rid ? `restaurantId=${rid}` : "";
  const [d, setD] = useState<D | null>(null);
  const [ver, setVer] = useState(5);
  useEffect(() => {
    if (!q) return;
    let vivo = true;
    fetch(`/api/panel/valoracion-qc?${q}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => { if (vivo) setD(x); }).catch(() => {});
    return () => { vivo = false; };
  }, [q]);
  if (!d) return null;
  const conCom = d.lista.filter((o) => o.comentario);
  return (
    <section className="vqc">
      <style>{`
.vqc{background:#fff;border:1px solid #E7E5E4;border-radius:18px;padding:18px;margin:0 0 18px;color:#57534E}
.vqc *{box-sizing:border-box}
.vqc-h{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.vqc-h h2{margin:0;font-size:17px;font-weight:800;color:#44403C}
.vqc-tg{background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A;border-radius:999px;font-size:12px;font-weight:700;padding:3px 10px;white-space:nowrap}
.vqc-p{margin:6px 0 0;font-size:13.5px;color:#78716C;line-height:1.45;max-width:640px}
.vqc-g{display:grid;grid-template-columns:minmax(0,180px) minmax(0,1fr);gap:20px;margin-top:16px;align-items:center}
@media (max-width:560px){.vqc-g{grid-template-columns:minmax(0,1fr)}}
.vqc-n{font-size:40px;font-weight:800;line-height:1;color:#44403C;letter-spacing:-.03em}
.vqc-n small{display:block;font-size:13px;font-weight:600;color:#78716C;letter-spacing:0;margin-top:6px}
.vqc-es{display:inline-flex;gap:1px;vertical-align:middle}
.vqc-b{display:grid;gap:5px}
.vqc-b div{display:grid;grid-template-columns:22px minmax(0,1fr) 34px;align-items:center;gap:8px;font-size:12.5px;color:#78716C}
.vqc-b i{display:block;height:8px;border-radius:99px;background:#F1EFEE;overflow:hidden}
.vqc-b i b{display:block;height:100%;background:#FEAC01;border-radius:99px}
.vqc-b span:last-child{text-align:right}
.vqc-l{margin-top:16px;border-top:1px solid #F1EFEE}
.vqc-o{padding:12px 0;border-bottom:1px solid #F1EFEE}
.vqc-o p{margin:4px 0 0;font-size:14px;line-height:1.45;color:#57534E}
.vqc-o small{color:#A8A29E;font-size:12px;margin-left:6px}
.vqc-m{margin-top:10px;background:none;border:0;color:#A86E00;font:inherit;font-weight:700;font-size:13.5px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:4px 0}
.vqc-v{margin-top:14px;padding:14px;border-radius:14px;background:#FAFAF9;font-size:13.5px;color:#78716C;line-height:1.5}
`}</style>
      <div className="vqc-h"><h2>Valoración QuieroComer</h2><span className="vqc-tg">Pedidos desde QuieroComer</span></div>
      <p className="vqc-p">Es la nota que te dan los clientes que piden por QuieroComer, en una encuesta que les mandamos nosotros. Es aparte de tu encuesta. En QuieroComer el público ve solo tus estrellas (desde {d.minimo} opiniones); los comentarios los ves tú.</p>
      {!d.total ? (
        <div className="vqc-v">Todavía no tienes opiniones. Llegan cuando alguien pide en tu tienda desde QuieroComer y responde «¿Cómo salió tu pedido?».</div>
      ) : (
        <>
          <div className="vqc-g">
            <div className="vqc-n">{(d.promedio ?? 0).toFixed(1).replace(".", ",")}<div style={{ marginTop: 6 }}><Est n={d.promedio ?? 0} s={16} /></div>
              <small>{d.total} {d.total === 1 ? "opinión" : "opiniones"}{d.total < d.minimo ? ` · se muestra al público desde ${d.minimo}` : ""}</small></div>
            <div className="vqc-b">{[5, 4, 3, 2, 1].map((e) => { const n = d.porEstrella[e - 1]; return <div key={e}><span>{e}★</span><i><b style={{ width: `${d.total ? (n / d.total) * 100 : 0}%` }} /></i><span>{n}</span></div>; })}</div>
          </div>
          {conCom.length ? (
            <div className="vqc-l">
              {conCom.slice(0, ver).map((o, i) => <div key={i} className="vqc-o"><Est n={o.estrellas} /><small>{fecha(o.creado)}</small><p>{o.comentario}</p></div>)}
              {conCom.length > ver ? <button className="vqc-m" onClick={() => setVer((v) => v + 10)}>Ver más comentarios ({conCom.length - ver})</button> : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
