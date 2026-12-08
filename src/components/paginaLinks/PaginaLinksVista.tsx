"use client";
// Página de links (dic 2026): lo que ve el cliente en quierocomer.com/<slug>. La misma vista se usa como
// vista previa en vivo en el panel (Canales de venta › Página de links), con `previa`.
import { useEffect, useState } from "react";
import { BookOpen, Calendar, Camera, ChevronDown, ChevronRight, Gift, Heart, Link2, MapPin, MessageCircle, Music, Phone, ShoppingBag, Star } from "lucide-react";
import { DIAS, ahoraChile, estadoHoy, urlsRedes, type Boton, type Horas, type Redes } from "@/lib/paginaLinks/tipos";

const ICONO: Record<string, React.ComponentType<{ className?: string }>> = {
  tienda: ShoppingBag, carta: BookOpen, whatsapp: MessageCircle, fidelidad: Gift, resena: Star,
  link: Link2, calendario: Calendar, mapa: MapPin, estrella: Star, regalo: Gift, corazon: Heart, musica: Music, camara: Camera, telefono: Phone, bolsa: ShoppingBag,
};

// Íconos de marca simples (lucide ya no trae logos de marcas).
function IcoRed({ k }: { k: string }) {
  const p = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (k === "instagram") return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".6" fill="currentColor" /></svg>;
  if (k === "tiktok") return <svg {...p}><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" /><path d="M14 3c.4 2.6 2.2 4.4 5 4.6" /></svg>;
  if (k === "facebook") return <svg {...p}><path d="M15 8h-2a2 2 0 0 0-2 2v11" /><path d="M8 13h6" /></svg>;
  if (k === "whatsapp") return <svg {...p}><path d="M4 20l1.3-3.8A8 8 0 1 1 8 19z" /><path d="M9.5 9.5c.3 1.8 2.2 3.8 4 4.2l1.2-1.1 1.8.9c-.3 1-1.2 1.6-2.2 1.5-3-.4-5.5-2.9-5.9-5.9-.1-1 .5-1.9 1.5-2.2l.9 1.8z" /></svg>;
  // Mismo tamaño y grosor que los demás íconos de redes.
  return <svg {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></svg>;
}

/** Texto legible sobre el color de acento: oscuro sobre colores claros (ámbar), blanco sobre oscuros (verde, azul). */
function textoSobre(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return "#2B2118";
  const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] > .4 ? "#2B2118" : "#fff";
}

export type VistaProps = {
  nombre: string; logoUrl: string | null; frase?: string; portada?: string; botones: Boton[]; redes: Redes; horas: Horas | null; mostrarHorario: boolean;
  oscuro: boolean; acento: string; previa?: boolean;
  /** Para contar los clics más adelante (estadísticas). */
  onClic?: (id: string) => void;
};

export default function PaginaLinksVista({ nombre, logoUrl, frase, portada, botones, redes, horas, mostrarHorario, oscuro, acento, previa, onClic }: VistaProps) {
  const [verHoras, setVerHoras] = useState(false);
  // El estado de hoy se calcula en el navegador (hora de Chile), para no dejarlo fijo en la caché.
  const [hoy, setHoy] = useState<{ abierto: boolean; txt: string } | null>(null);
  const [diaHoy, setDiaHoy] = useState<number | null>(null);
  useEffect(() => { if (horas) { setHoy(estadoHoy(horas)); setDiaHoy(ahoraChile().dia); } }, [horas]);
  const iniciales = nombre.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const rs = urlsRedes(redes);
  const orden = [1, 2, 3, 4, 5, 6, 0]; // lunes a domingo
  return (
    <main className={`pl${oscuro ? " pl-d" : ""}${previa ? " pl-prev" : ""}${portada ? " pl-cv" : ""}`} style={{ ["--ac" as string]: acento, ["--act" as string]: textoSobre(acento) }}>
      <div className="pl-glow" aria-hidden />
      {portada && <div className="pl-cov" aria-hidden><img src={portada} alt="" /></div>}
      <div className="pl-in">
        {logoUrl ? <img className="pl-logo" src={logoUrl} alt={nombre} /> : <div className="pl-logo pl-ini">{iniciales}</div>}
        <h1>{nombre}</h1>
        {frase && <p className="pl-frase">{frase}</p>}
        {mostrarHorario && horas && hoy && (
          <button type="button" className={`pl-hoy${hoy.abierto ? " ok" : ""}`} onClick={() => setVerHoras(!verHoras)} aria-expanded={verHoras}>
            <i />{hoy.txt}<ChevronDown className={verHoras ? "up" : undefined} />
          </button>
        )}
        {verHoras && horas && (
          <div className="pl-horas">
            {orden.map((d) => { const x = horas[String(d)]; return (
              <div key={d} className={d === diaHoy ? "hoy" : undefined}><span>{DIAS[d]}</span><b>{x?.open ? `${x.from} – ${x.to}` : "Cerrado"}</b></div>
            ); })}
          </div>
        )}
        {rs.length > 0 && (
          <div className="pl-redes">
            {rs.map((r) => <a key={r.k} href={r.url} target="_blank" rel="noopener noreferrer" aria-label={r.nombre} title={r.nombre} onClick={() => onClic?.(`red:${r.k}`)}><IcoRed k={r.k} /></a>)}
          </div>
        )}
        <div className="pl-bts">
          {botones.map((b) => {
            const I = ICONO[b.icono] || Link2;
            // Dueño (dic 2026): todos iguales, sin destacado ni subtexto; ícono y título centrados en el botón pero alineados
            // entre sí (columna central compartida con subgrid: la marca el título más largo).
            return (
              <a key={b.id} className="pl-bt" href={b.url} {...(b.externo ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => onClic?.(b.id)}>
                <span className="pl-bx"><span className="pl-bi"><I /></span><b>{b.titulo}</b></span>
                <ChevronRight className="pl-ar" />
              </a>
            );
          })}
        </div>
        <a className="pl-pw" href="https://quierocomer.com" target="_blank" rel="noopener noreferrer">Hecho con <b>QuieroComer</b></a>
      </div>
      <style>{CSS}</style>
    </main>
  );
}

const CSS = `
.pl{--tx:#3F3A36;--tx2:#78716C;--bt:#fff;--btl:rgba(68,64,60,.1);min-height:100svh;background:#F9F7F4;color:var(--tx);font-family:Inter,system-ui,-apple-system,sans-serif;position:relative;overflow:hidden;display:flex;justify-content:center}
.pl-d{--tx:#fff;--tx2:rgba(255,255,255,.68);--bt:rgba(255,255,255,.07);--btl:rgba(255,255,255,.12);background:linear-gradient(165deg,#1d1a17 0%,#24201c 55%,#171513 100%)}
.pl-prev{min-height:100%}
.pl-cov{position:absolute;left:0;right:0;top:0;height:250px;overflow:hidden;-webkit-mask-image:linear-gradient(to bottom,#000 35%,transparent);mask-image:linear-gradient(to bottom,#000 35%,transparent)}
.pl-cov img{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.04)}
.pl-cv .pl-in{padding-top:96px}.pl-prev.pl-cv .pl-in{padding-top:84px}
.pl-prev .pl-cov{height:220px}
.pl-cv .pl-logo{box-shadow:0 0 0 4px var(--bg0,#F9F7F4),0 12px 30px -12px rgba(0,0,0,.45)}
.pl-d.pl-cv .pl-logo{box-shadow:0 0 0 4px #1d1a17,0 12px 30px -12px rgba(0,0,0,.6)}
.pl-cv .pl-ini{background:#F9F7F4}.pl-d.pl-cv .pl-ini{background:#1d1a17}
.pl-glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 85% 0%,color-mix(in srgb,var(--ac) 22%,transparent) 0%,transparent 50%),radial-gradient(ellipse at 0% 100%,color-mix(in srgb,var(--ac) 12%,transparent) 0%,transparent 45%)}
.pl-in{position:relative;width:100%;max-width:440px;padding:32px 20px 40px;display:flex;flex-direction:column;align-items:center;text-align:center}
.pl-prev .pl-in{padding:26px 16px 28px}
.pl-logo{width:92px;height:92px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 4px color-mix(in srgb,var(--ac) 35%,transparent),0 12px 30px -12px rgba(0,0,0,.4);background:#fff}
.pl-ini{display:grid;place-items:center;font-size:30px;font-weight:800;color:var(--ac);background:var(--bt)}
main.pl h1{color:var(--tx);margin:12px 0 0;font-size:25px;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.pl-frase{margin:6px 0 0;font-size:14.5px;color:var(--tx2);line-height:1.45;max-width:340px}
.pl-hoy{margin-top:12px;display:inline-flex;align-items:center;gap:7px;border:0;cursor:pointer;font:inherit;font-size:12.5px;font-weight:600;color:var(--tx2);background:var(--bt);box-shadow:inset 0 0 0 1px var(--btl);border-radius:999px;padding:6px 12px}
.pl-hoy i{width:7px;height:7px;border-radius:50%;background:#A8A29E}.pl-hoy.ok{color:#15803D}.pl-d .pl-hoy.ok{color:#86EFAC}.pl-hoy.ok i{background:#22C55E}
.pl-hoy svg{width:14px;height:14px;transition:transform .15s}.pl-hoy svg.up{transform:rotate(180deg)}
.pl-horas{margin-top:10px;width:100%;max-width:300px;background:var(--bt);box-shadow:inset 0 0 0 1px var(--btl);border-radius:14px;padding:8px 14px;text-align:left}
.pl-horas div{display:flex;justify-content:space-between;font-size:13px;padding:5px 0;color:var(--tx2)}.pl-horas b{font-weight:600;color:var(--tx);font-variant-numeric:tabular-nums}
.pl-horas div.hoy span,.pl-horas div.hoy b{color:var(--ac);font-weight:700}
.pl-redes{display:flex;gap:10px;margin-top:16px}
.pl-redes a{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;color:var(--tx);background:var(--bt);box-shadow:inset 0 0 0 1px var(--btl);transition:transform .15s}.pl-redes a:hover{transform:translateY(-2px)}
.pl-bts{width:100%;display:flex;flex-direction:column;gap:10px;margin-top:34px}
@supports (grid-template-columns:subgrid){
.pl-bts{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}
.pl-bts .pl-bt{grid-column:1/-1;display:grid;grid-template-columns:subgrid;column-gap:0}
.pl-bts .pl-bx{grid-column:2;flex:none}
.pl-bts .pl-ar{grid-column:3;justify-self:end}
}
.pl-bt{position:relative;display:flex;align-items:center;gap:14px;text-align:left;text-decoration:none;color:var(--tx);background:var(--bt);box-shadow:inset 0 0 0 1px var(--btl);border-radius:18px;padding:14px 16px;min-height:64px;transition:transform .15s}
.pl-bt:hover{transform:translateY(-1px)}
.pl-bt.pr{background:var(--ac);color:var(--act,#2B2118);box-shadow:0 10px 24px -12px color-mix(in srgb,var(--ac) 80%,transparent)}
.pl-bi{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--ac) 16%,transparent);color:var(--ac)}
.pl-bt.pr .pl-bi{background:rgba(255,255,255,.28);color:var(--act,#2B2118)}.pl-bt.pr small{color:var(--act,#2B2118);opacity:.8}
.pl-bi svg{width:19px;height:19px}
.pl-bx{flex:1;min-width:0;display:flex;align-items:center;gap:14px}.pl-bx b{display:block;font-size:15.5px;font-weight:700;line-height:1.25}.pl-bx small{display:block;font-size:12.5px;opacity:.75;margin-top:2px}
.pl-ar{flex:none;width:18px;height:18px;opacity:.45}
.pl-pw{margin-top:34px;font-size:11.5px;color:var(--tx2);text-decoration:none;opacity:.8}.pl-pw b{font-weight:700}
`;
