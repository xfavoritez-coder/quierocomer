"use client";
// Menú digital › Llamar al garzón (dueño, dic 2026): página simple con el nuevo diseño. Lo que era el recorrido largo
// «Cómo funciona · 3 pasos» pasa a un modal centrado (link «¿Cómo funciona?» al lado del título, URL ?como=1), igual
// que en Loyalty y Recuperación. En la página queda solo lo que el dueño tiene que hacer: conectar el celular del garzón.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { V2Styles } from "@/components/v2/ui";
import { BotonComoFunciona, CSS_COMO } from "@/components/v2/loyalty/ComoFuncionaLoyalty";

export default function Garzon() {
  const { restaurants, selectedRestaurantId } = useAdminSession();
  const r = restaurants.find((x) => x.id === selectedRestaurantId);
  const link = r ? `https://quierocomer.com/qr/${r.slug}/garzon` : "";
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [como, setComoSt] = useState(false);

  useEffect(() => { if (new URLSearchParams(window.location.search).get("como") === "1") setComoSt(true); }, []);
  const setComo = (v: boolean) => {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set("como", "1"); else u.searchParams.delete("como");
    window.history.replaceState(window.history.state, "", u.pathname + u.search); setComoSt(v);
  };
  useEffect(() => {
    if (!link) return;
    import("qrcode").then((m) => m.default.toDataURL(link, { width: 480, margin: 1, errorCorrectionLevel: "H", color: { dark: "#292524", light: "#ffffff" } }).then(setQr)).catch(() => {});
  }, [link]);
  const copiar = () => { navigator.clipboard?.writeText(link).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800); }).catch(() => {}); };

  if (!r) return null;

  return (
    <div className="q gz">
      <V2Styles />
      <div className="gz-ttl"><h1>Llamar al garzón</h1><BotonComoFunciona onClick={() => setComo(true)} /></div>
      <p className="q-lead">Tus clientes llaman al garzón desde la carta y a él le llega el aviso al celular con el número de mesa.</p>

      <section className="gz-card">
        <div className="gz-qr">
          {qr ? <img src={qr} alt="QR del panel del garzón" /> : <span className="gz-qr-ph" />}
          {qr && <a className="q-btn q-ghost gz-sm" href={qr} download={`qr-garzon-${r.slug}.png`}><Download size={15} />Descargar QR</a>}
        </div>
        <div className="gz-der">
          <h2>Conecta el celular de tu garzón</h2>
          <p className="gz-sub">Se hace una sola vez por cada garzón. Después le llegan los llamados solos.</p>
          <div className="gz-link">
            <code>{link.replace(/^https?:\/\//, "")}</code>
            <button type="button" className={`q-btn gz-sm ${copiado ? "gz-ok" : "q-ghost"}`} onClick={copiar}>{copiado ? <><Check size={15} />Copiado</> : <><Copy size={15} />Copiar link</>}</button>
          </div>
          <ol className="gz-pasos">
            <li><b>Abre el link en su celular</b><span>Que escanee este QR o envíale el link por WhatsApp.</span></li>
            <li><b>Lo agrega a la pantalla de inicio</b>
              <span><em>iPhone:</em> Safari › Compartir › «Agregar a inicio»<br /><em>Android:</em> Chrome › menú ⋮ › «Agregar a pantalla de inicio»</span>
              <span className="gz-tip">Así le llegan los avisos aunque tenga el celular bloqueado.</span></li>
            <li><b>Activa las notificaciones</b><span>Toca «Activar notificaciones» y, cuando el celular pregunte, «Permitir».</span></li>
          </ol>
        </div>
      </section>

      <ComoFuncionaGarzon open={como} onClose={() => setComo(false)} />
      <style>{CSS}</style>
    </div>
  );
}

function ComoFuncionaGarzon({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;

  const pasos = [
    { n: "1", t: "Escanea la carta", tono: "#2E90FA", d: <>El cliente abre tu carta digital con el <b>QR de la mesa</b>. Sin descargar nada.</>,
      ico: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg> },
    { n: "2", t: "Toca «Llamar garzón»", tono: "#F5A300", d: <>El botón aparece en la carta. Lo presiona desde su asiento, <b>sin levantar la mano</b>.</>,
      ico: <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg> },
    { n: "3", t: "Tu garzón llega", tono: "#0E9384", d: <>Le suena una <b>notificación con el número de mesa</b> en su celular, al instante.</>,
      ico: <svg viewBox="0 0 24 24"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg> },
  ];

  return createPortal(
    <div className="lf-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lf-m gzm" role="dialog" aria-modal="true" aria-labelledby="gzm-t">
        <button type="button" className="lf-x" onClick={onClose} aria-label="Cerrar">×</button>
        <div className="lf-hero">
          <div className="lf-hl">
            <span className="lf-tag">Menú digital · llamar al garzón</span>
            <h2 id="gzm-t">El cliente pide ayuda.<br />Tu equipo llega al tiro.</h2>
            <p>Sin timbres ni manos en alto. Un botón en la carta y el aviso le llega al garzón con el número de mesa.</p>
          </div>
          {/* El celular del garzón, dibujado, recibiendo el llamado. */}
          <div className="gzm-cel" aria-hidden>
            <i className="gzm-notch" />
            <span className="gzm-hora">21:34</span>
            <div className="gzm-not">
              <span className="gzm-ap"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg></span>
              <span><small>QuieroComer · ahora</small><b>Mesa 4 te está llamando</b><em>Llamada de garzón</em></span>
            </div>
            <div className="gzm-not gzm-not2"><span className="gzm-ap" /><span><small>QuieroComer · hace 3 min</small><b>Mesa 9 te está llamando</b></span></div>
          </div>
          <div className="lf-deco" aria-hidden><i /><i /></div>
        </div>
        <ol className="lf-pasos gzm-p3">
          {pasos.map((p) => <li key={p.n} style={{ ["--t" as string]: p.tono }}><span className="lf-ic">{p.ico}<em>{p.n}</em></span><b>{p.t}</b><p>{p.d}</p></li>)}
        </ol>
        <div className="lf-pie">
          <p>Para que funcione, cada garzón conecta su celular una vez con el link o QR de esta página.</p>
          <button type="button" className="lf-ok" onClick={onClose}>Entendido</button>
        </div>
      </div>
      <style>{CSS_COMO + CSS_MODAL}</style>
    </div>,
    document.body,
  );
}

const CSS = `
.gz{max-width:880px}
.q .lc-como{border:1px solid #FDDD8C!important;background:#FFF6DD!important;padding:3px 11px 3px 8px!important;color:#8A5A00!important;font-size:13px;border-radius:999px!important}.q .lc-como:hover{background:#FFECB3!important}
.gz-ttl{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:4px}.gz-ttl h1{margin:0!important}
.gz-card{display:flex;gap:28px;align-items:flex-start;margin-top:22px;background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px}
.gz-qr{flex:none;display:flex;flex-direction:column;align-items:center;gap:12px}
.gz-qr img,.gz-qr-ph{display:block;width:184px;height:184px;border-radius:14px;border:1px solid var(--line);padding:10px;background:#fff}
.gz-der{flex:1;min-width:0}
.gz-der h2{margin:0;font-size:18px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}
.gz-sub{margin:4px 0 14px;color:var(--ink3);font-size:14px;line-height:1.5}
.gz-link{display:flex;align-items:center;gap:8px}
.gz-link code{flex:1;min-width:0;font-family:var(--mono);font-size:12.5px;color:var(--ink2);background:var(--hover);border-radius:10px;padding:9px 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q .gz-sm{padding:7px 12px;font-size:13.5px;gap:6px;text-decoration:none}
.q .gz-ok{background:#ECFDF3!important;color:#067647!important;box-shadow:inset 0 0 0 1px #ABEFC6}
.gz-pasos{list-style:none;counter-reset:p;margin:20px 0 0;padding:0;display:flex;flex-direction:column;gap:14px}
.gz-pasos li{counter-increment:p;position:relative;padding-left:40px;display:flex;flex-direction:column;gap:3px;font-size:13.5px;line-height:1.5;color:var(--ink3)}
.gz-pasos li::before{content:counter(p);position:absolute;left:0;top:0;width:26px;height:26px;border-radius:50%;background:var(--amber-tint);color:var(--amber-ink);font-weight:800;font-size:13px;display:grid;place-items:center}
.gz-pasos b{font-size:14.5px;color:var(--ink)}.gz-pasos em{font-style:normal;font-weight:600;color:var(--ink2)}
.gz-tip{font-size:12.5px;color:var(--ink3);background:var(--amber-tint2);border-radius:8px;padding:6px 10px;margin-top:4px;align-self:flex-start}
@media(max-width:720px){
  .gz-card{flex-direction:column;align-items:stretch;padding:18px;gap:18px;margin-top:16px}
  .gz-qr{order:2}.gz-der{order:1}
  .gz-link{flex-direction:column;align-items:stretch}.q .gz-link .gz-sm{justify-content:center}
}
`;

const CSS_MODAL = `
.gzm .lf-pasos.gzm-p3{grid-template-columns:repeat(3,1fr)}
.gzm .lf-pasos.gzm-p3::before{left:calc(26px + 16.66% - 8px);right:calc(26px + 16.66% - 8px)}
.gzm-cel{position:relative;z-index:1;flex:none;width:228px;height:236px;border-radius:30px 30px 0 0;background:#292524;padding:30px 12px 0;box-shadow:0 18px 40px -12px rgba(120,72,0,.45);border:6px solid #3a3532;border-bottom:0;overflow:hidden}
.gzm-notch{position:absolute;top:8px;left:50%;width:64px;height:7px;margin-left:-32px;border-radius:9px;background:#141210}
.gzm-hora{display:block;text-align:center;color:#fff;font-size:34px;font-weight:300;letter-spacing:-.02em;margin-bottom:12px}
.gzm-not{display:flex;gap:9px;align-items:flex-start;background:rgba(255,255,255,.94);border-radius:14px;padding:9px 10px;animation:gzN 3.4s ease-in-out infinite}
.gzm-not span{min-width:0;display:flex;flex-direction:column}
.gzm-not small{font-size:9.5px;color:#78716C;font-weight:600}.gzm-not b{font-size:12.5px;color:#292524;font-weight:800}.gzm-not em{font-style:normal;font-size:11px;color:#57534E}
.gzm-ap{flex:none;width:26px;height:26px;border-radius:8px;background:#FEAC01;display:grid!important;place-items:center}
.gzm-ap svg{width:15px;height:15px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.gzm-not2{margin-top:7px;opacity:.6;transform:scale(.96);animation:none}
@keyframes gzN{0%,100%{transform:translateY(0)}8%{transform:translateY(-3px) rotate(-1deg)}14%{transform:translateY(0) rotate(1deg)}20%{transform:rotate(0)}}
@media(max-width:720px){
  .gzm .lf-pasos.gzm-p3{grid-template-columns:1fr}
  .gzm-cel{align-self:center;width:220px;height:200px}
}
`;
