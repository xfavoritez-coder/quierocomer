// Mientras abre Notificaciones (dueño, dic 2026): un skeleton de la lista en vez de la carga de QuieroComer.
import RootLoading from "@/app/loading";

const CSS = `.av-ld{display:none}html.qc-v2 .av-ld{display:block}html.qc-v2 .av-ld1{display:none}
.av-ld{max-width:720px;padding:4px 0}
.av-ld h1{margin:0;font-size:26px;font-weight:800;letter-spacing:-.02em;color:#292524}
.av-ld p{margin:6px 0 0;font-size:14px;color:#A8A29E}
.av-ld-c{background:#fff;border-radius:18px;box-shadow:0 0 0 1px #ECE9E2;overflow:hidden;margin-top:18px}
.av-ld-r{display:grid;grid-template-columns:36px 1fr;gap:12px;padding:16px 18px;border-top:1px solid #F3F1EC}.av-ld-r:first-child{border-top:0}
.av-ld-r i{width:36px;height:36px;border-radius:11px;background:#F3F1EC}
.av-ld-r span{display:flex;flex-direction:column;gap:9px;padding-top:3px}
.av-ld-r b{height:11px;border-radius:6px;background:#F3F1EC;width:70%}.av-ld-r b+b{width:92%;height:9px}.av-ld-r b+b+b{width:45%}
.av-ld-r i,.av-ld-r b{animation:avLd 1.2s ease-in-out infinite}@keyframes avLd{50%{opacity:.45}}
@media(max-width:560px){.av-ld-c{margin-left:-4px;margin-right:-4px}.av-ld-r{padding:14px}}`;

export default function AvisosLoading() {
  return (
    <>
      <style>{CSS}</style>
      <div className="av-ld" aria-busy="true" aria-label="Cargando notificaciones">
        <h1>Notificaciones</h1>
        <p>Lo importante de tu local en los últimos 14 días.</p>
        <div className="av-ld-c">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="av-ld-r"><i /><span><b /><b /><b /></span></div>)}
        </div>
      </div>
      <div className="av-ld1"><RootLoading /></div>
    </>
  );
}
