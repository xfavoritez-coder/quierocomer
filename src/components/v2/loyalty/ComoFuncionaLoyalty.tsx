"use client";
// Loyalty › Configuración › «¿Cómo funciona?» (dueño, dic 2026): la antigua página «Cómo funciona» pasa a un modal
// centrado, igual al de Recuperación: cabecera ámbar con la tarjeta dibujada, los pasos como recorrido gráfico y el
// link/QR para que los clientes se inscriban. URL propia: ?como=1.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";

export function BotonComoFunciona({ onClick }: { onClick: () => void }) {
  return <button type="button" className="lc-como" onClick={onClick}><CircleHelp />¿Cómo funciona?<style>{BTN_CSS}</style></button>;
}

type Props = { open: boolean; onClose: () => void; slug?: string | null; meta: number; icono: string; premio?: string | null; nombre?: string | null };

export default function ComoFuncionaLoyalty({ open, onClose, slug, meta, icono, premio, nombre }: Props) {
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const url = slug && typeof window !== "undefined" ? `${process.env.NEXT_PUBLIC_BASE_URL || window.location.origin}/fidelidad/${slug}` : "";
  useEffect(() => {
    if (!open || !url) return;
    import("qrcode").then((m) => m.default.toDataURL(url, { width: 320, margin: 1, errorCorrectionLevel: "H", color: { dark: "#292524", light: "#ffffff" } }).then(setQr)).catch(() => {});
  }, [open, url]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;

  const m = Math.max(3, Math.min(12, meta || 8));
  const llenos = Math.max(1, m - 2);
  const pasos: { n: string; t: string; d: React.ReactNode; ico: React.ReactNode; tono: string }[] = [
    { n: "1", t: "Se inscribe en segundos", tono: "#2E90FA", ico: <svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>,
      d: <>Escanea tu QR y la tarjeta queda en su <b>Apple Wallet o Google Wallet</b>. Sin descargar ninguna app.</> },
    { n: "2", t: "Suma sellos al comprar", tono: "#F5A300", ico: <svg viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><path d="M7 12h10" /></svg>,
      d: <>En caja abres <b>Escanear</b> y apuntas a su tarjeta: un sello al instante. También suma solo en la tienda online.</> },
    { n: "3", t: "Gana su premio", tono: "#0E9384", ico: <svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></svg>,
      d: <>Con <b>{m} sellos</b> {premio ? <>se lleva <b>{premio}</b></> : "se lleva el premio que tú eliges"}. La tarjeta se reinicia y vuelve a empezar.</> },
    { n: "4", t: "Vuelve más seguido", tono: "#9E77ED", ico: <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>,
      d: <>Le mandas <b>notificaciones</b> a su celular con promos, o le avisamos solos cuando pasa cerca de tu local.</> },
  ];
  const copiar = () => { if (!url) return; navigator.clipboard?.writeText(url).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800); }).catch(() => {}); };

  return createPortal(
    <div className="lf-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lf-m" role="dialog" aria-modal="true" aria-labelledby="lf-t">
        <button type="button" className="lf-x" onClick={onClose} aria-label="Cerrar">×</button>
        <div className="lf-hero">
          <div className="lf-hl">
            <span className="lf-tag">Loyalty · tarjeta de sellos</span>
            <h2 id="lf-t">Tus clientes vuelven.<br />Sin app y sin papel.</h2>
            <p>Una tarjeta de sellos digital que vive en el celular de tu cliente. La configuras una vez y funciona sola.</p>
          </div>
          {/* La tarjeta dibujada, con la meta y el sello de este local. */}
          <div className="lf-card" aria-hidden>
            <div className="lf-card-h"><span><small>Tarjeta de premios</small><b>{(nombre || "Tu local").slice(0, 22)}</b></span><i>{icono || "★"}</i></div>
            <div className="lf-st" style={{ ["--c" as string]: Math.min(m, 6) }}>{Array.from({ length: m }, (_, i) => <span key={i} className={i < llenos ? "on" : ""}>{i < llenos ? (icono || "★") : ""}</span>)}</div>
            <div className="lf-card-f"><span>{llenos} / {m} sellos</span><em>¡Te faltan {m - llenos}!</em></div>
          </div>
          <div className="lf-deco" aria-hidden><i /><i /></div>
        </div>
        <ol className="lf-pasos">
          {pasos.map((p) => <li key={p.n} style={{ ["--t" as string]: p.tono }}><span className="lf-ic">{p.ico}<em>{p.n}</em></span><b>{p.t}</b><p>{p.d}</p></li>)}
        </ol>
        {url && <div className="lf-qr">
          {qr ? <img src={qr} alt="QR para inscribirse en tu tarjeta de premios" /> : <span className="lf-qr-ph" />}
          <div>
            <b>Ponlo en tu local</b>
            <p>Imprime este QR en la caja, las mesas o el envase. Tus clientes lo escanean y quedan inscritos.</p>
            <div className="lf-qr-l"><code>{url.replace(/^https?:\/\//, "")}</code><button type="button" onClick={copiar}>{copiado ? "¡Copiado!" : "Copiar link"}</button>{qr && <a href={qr} download={`qr-loyalty-${slug}.png`}>Descargar QR</a>}</div>
          </div>
        </div>}
        <div className="lf-pie">
          <p>Funciona con Apple Wallet y Google Wallet. Tú defines la meta de sellos, los premios y cuándo vence la tarjeta.</p>
          <button type="button" className="lf-ok" onClick={onClose}>Entendido</button>
        </div>
      </div>
      <style>{CSS_COMO}</style>
    </div>,
    document.body,
  );
}

const BTN_CSS = `.lc-como{display:inline-flex;align-items:center;gap:5px;border:1px solid #FDDD8C;background:#FFF6DD;padding:3px 11px 3px 8px;border-radius:999px;font:inherit;font-size:13px;font-weight:600;color:#8A5A00;cursor:pointer;white-space:nowrap;transition:background .15s;font-family:Inter,system-ui,sans-serif}
.lc-como:hover{background:#FFECB3;border-color:#FEAC01}.lc-como svg{width:15px;height:15px;color:#E09A00}`;

export const CSS_COMO = `
.lf-ov{position:fixed;inset:0;z-index:1000;background:rgba(41,37,36,.45);backdrop-filter:blur(3px);display:grid;place-items:center;padding:16px;animation:lfF .18s ease}
.lf-m{position:relative;width:min(860px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:#fff;border-radius:24px;box-shadow:0 30px 80px rgba(41,37,36,.28);animation:lfU .26s cubic-bezier(.2,.9,.3,1.2);font-family:Inter,system-ui,sans-serif;color:#292524}
.lf-m *{font-family:inherit;box-sizing:border-box}
@keyframes lfF{from{opacity:0}}@keyframes lfS{from{transform:translateY(40px);opacity:.5}}@keyframes lfU{from{opacity:0;transform:translateY(14px) scale(.98)}}
.lf-x{position:absolute;top:14px;right:14px;z-index:3;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.75);color:#57534E;font-size:22px;line-height:1;cursor:pointer;padding:0}
.lf-x:hover{background:#fff}
.lf-hero{position:relative;overflow:hidden;display:flex;align-items:center;gap:26px;padding:30px 32px 28px;background:radial-gradient(120% 140% at 0% 0%,#FFF1C2 0%,#FFF8E6 50%,#fff 100%);border-bottom:1px solid #F3EEE2;color:#3B2A00}
.lf-hl{flex:1;min-width:0;position:relative;z-index:1}
.lf-tag{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#A86E00;background:#FFF4D6;padding:4px 10px;border-radius:99px}
.lf-hero h2{margin:12px 0 8px;font-size:27px;line-height:1.15;font-weight:800;letter-spacing:-.02em}
.lf-hero p{margin:0;font-size:14.5px;max-width:400px;color:#5C4300;line-height:1.5}
.lf-deco i{position:absolute;border-radius:50%;background:rgba(254,172,1,.08)}
.lf-deco i:nth-child(1){width:200px;height:200px;right:-50px;top:-80px}.lf-deco i:nth-child(2){width:120px;height:120px;left:42%;bottom:-70px;background:rgba(254,172,1,.06)}
.lf-card{position:relative;z-index:1;flex:none;width:250px;border-radius:20px;padding:16px 16px 14px;background:linear-gradient(150deg,#FFFFFF 0%,#FFF7E3 100%);box-shadow:0 18px 40px -12px rgba(120,72,0,.45);transform:rotate(3deg);animation:lfC 3.2s ease-in-out infinite}
@keyframes lfC{0%,100%{transform:rotate(3deg) translateY(0)}50%{transform:rotate(2deg) translateY(-5px)}}
.lf-card-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.lf-card-h span{min-width:0}
.lf-card-h small{display:block;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:#A8A29E;font-weight:700}
.lf-card-h b{display:block;font-size:15px;font-weight:800;color:#292524;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lf-card-h i{font-style:normal;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:#FEAC01;color:#fff;font-size:15px;flex:none}
.lf-st{display:grid;grid-template-columns:repeat(var(--c),1fr);gap:7px}
.lf-st span{aspect-ratio:1;border-radius:50%;border:1.5px dashed #E7DCC4;display:grid;place-items:center;font-size:13px;color:#fff}
.lf-st span.on{border:0;background:linear-gradient(145deg,#FFC94D,#FEAC01);box-shadow:0 2px 6px -2px rgba(217,119,6,.6)}
.lf-card-f{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11.5px;color:#78716C;font-weight:600}.lf-card-f em{font-style:normal;color:#B45309}
.lf-pasos{list-style:none;margin:0;padding:28px 26px 8px;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;position:relative}
.lf-pasos::before{content:"";position:absolute;top:56px;left:calc(26px + 12.5% - 8px);right:calc(26px + 12.5% - 8px);border-top:2px dashed #EAD9B0}
.lf-pasos li{position:relative;text-align:center}
.lf-ic{position:relative;display:grid;place-items:center;width:58px;height:58px;margin:0 auto 12px;border-radius:18px;background:color-mix(in srgb,var(--t) 14%,#fff);color:var(--t);box-shadow:0 0 0 5px #fff}
.lf-ic svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lf-ic em{position:absolute;top:-7px;right:-7px;width:22px;height:22px;border-radius:50%;background:var(--t);color:#fff;font-style:normal;font-size:12px;font-weight:800;display:grid;place-items:center;box-shadow:0 0 0 3px #fff}
.lf-pasos b{display:block;font-size:15px;margin-bottom:5px}
.lf-pasos p{margin:0;font-size:13px;line-height:1.5;color:#57534E}.lf-pasos p b{display:inline;font-size:inherit;margin:0}
.lf-qr{display:flex;align-items:center;gap:18px;margin:18px 26px 0;border-radius:18px;background:#FFF8E6;border:1px solid #FDE7A8;padding:16px 18px}
.lf-qr img,.lf-qr-ph{width:104px;height:104px;border-radius:12px;background:#fff;padding:6px;flex:none;display:block}
.lf-qr b{display:block;font-size:15px;margin-bottom:3px}.lf-qr p{margin:0 0 10px;font-size:13px;color:#57534E;line-height:1.45}
.lf-qr-l{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lf-qr-l code{font-size:12.5px;background:#fff;border:1px solid #F3E3B8;border-radius:8px;padding:6px 10px;color:#57534E;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lf-qr-l button,.lf-qr-l a{font:inherit;font-size:12.5px;font-weight:700;color:#8A5A00;background:#fff;border:1px solid #FDDD8C;border-radius:8px;padding:6px 11px;cursor:pointer;text-decoration:none}
.lf-qr-l button:hover,.lf-qr-l a:hover{border-color:#FEAC01}
.lf-pie{display:flex;align-items:center;gap:18px;padding:18px 26px 24px}
.lf-pie p{flex:1;margin:0;font-size:12.5px;color:#78716C;line-height:1.5}
.lf-ok{flex:none;border:0;background:#FEAC01;color:#fff;font:inherit;font-weight:700;font-size:14.5px;padding:11px 22px;border-radius:12px;cursor:pointer;box-shadow:0 6px 16px rgba(254,172,1,.35)}
.lf-ok:hover{background:#F5A300}
@media(max-width:720px){
  /* Celular: hoja que sube desde abajo, alto según la pantalla visible (100dvh) para que no se corte arriba ni abajo. */
  .lf-ov{place-items:end center;padding:12px 0 0}
  .lf-m{width:100%;max-height:calc(100dvh - 64px);border-radius:22px 22px 0 0;animation:lfS .28s cubic-bezier(.2,.9,.3,1)}
  .lf-x{position:sticky;top:10px;float:right;margin:10px 10px -44px 0;background:rgba(255,255,255,.85)}
  .lf-hero{flex-direction:column;align-items:flex-start;padding:26px 20px 24px}.lf-hero h2{font-size:22px;padding-right:30px}
  .lf-card{width:230px;align-self:center}
  .lf-pasos{grid-template-columns:1fr;gap:0;padding:20px 20px 4px}.lf-pasos::before{display:none}
  .lf-pasos li{text-align:left;display:grid;grid-template-columns:58px 1fr;column-gap:14px;padding-bottom:16px}
  .lf-pasos li:not(:last-child)::after{content:"";position:absolute;left:28px;top:64px;bottom:4px;border-left:2px dashed #EAD9B0}
  .lf-ic{grid-row:1/3;margin:0}.lf-pasos b{align-self:end}
  .lf-qr{margin:14px 20px 0;flex-direction:column;align-items:flex-start}
  .lf-pie{flex-direction:column;align-items:stretch;padding:16px 20px calc(20px + env(safe-area-inset-bottom))}
}
`;
