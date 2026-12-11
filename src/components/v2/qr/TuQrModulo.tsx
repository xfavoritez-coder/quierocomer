"use client";
// «Tu QR» de cada módulo (dueño, dic 2026): Tienda online, Pedidos Wsp, Loyalty y Página de links tienen la misma
// pantalla. A la izquierda, el QR con el logo del local al centro, el link para copiar, «Descargar QR» y los escaneos
// del mes. A la derecha, para imprimir: el cartel (texto editable y tres tamaños, con el logo y el color del local) o,
// como en Menú digital › Generar QR, una hoja de QR solos para recortar (con o sin logo, tamaño y cantidad).
// El QR apunta a quierocomer.com/q/<m>/<slug> (src/app/q), que cuenta el escaneo y lleva al destino real.
// Los QR que el local ya imprimió (links directos) siguen funcionando igual.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, Minus, Plus, Printer } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, PageHead, Toast, V2Styles } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

export type ModuloTuQr = "tienda" | "whatsapp" | "loyalty" | "links";
type Op = { id: string; label: string; qr: string; destino: string; clave: string; sub: string };
type Datos = { local: { nombre: string; logo: string | null; color: string }; modulos: Record<ModuloTuQr, Op[]>; escaneos: Record<string, number> };
type Tam = "mesa" | "media" | "carta" | "otro";

const TEXTOS: Record<ModuloTuQr, { crumb: string; lead: string; card: string; titulo: (n: string) => string; frase: string; vacio: string; elegir?: string }> = {
  tienda: { crumb: "Tienda online", lead: "Para que tus clientes abran tu tienda con la cámara del celular: en el mostrador, las bolsas o los flyers.",
    card: "QR de tu tienda online", titulo: () => "Pide aquí y te lo llevamos", frase: "Delivery o retiro, directo desde tu celular.",
    vacio: "Activa la Tienda online para tener el QR de tu tienda.", elegir: "¿De qué tienda?" },
  whatsapp: { crumb: "Pedidos Wsp", lead: "Para que tus clientes te pidan por WhatsApp escaneando con la cámara: en el mostrador, la vitrina o los flyers.",
    card: "QR de tus pedidos por WhatsApp", titulo: () => "Pídenos por WhatsApp", frase: "Elige tu pedido y nos llega al toque.", vacio: "" },
  loyalty: { crumb: "Loyalty", lead: "Para que tus clientes se inscriban en tu tarjeta de premios: en la caja, las mesas o el envase.",
    card: "QR para inscribirse", titulo: () => "Únete y gana premios", frase: "Guarda tu tarjeta en el celular y suma en cada compra.", vacio: "" },
  links: { crumb: "Página de links", lead: "Para tu vitrina, bolsas, flyers o tarjetas: muestra todo lo de tu local.",
    card: "QR de tu página de links", titulo: (n) => `Todo de ${n} aquí`, frase: "Carta, pedidos, horarios y redes en un solo lugar.", vacio: "" },
};
const LADOS: [number, string][] = [[50, "5×5 cm"], [80, "8×8 cm"], [120, "12×12 cm"]];
const PAD_MM = 5, MARGEN_MM = 10;
// Tamaño personalizado (dueño, dic 2026): cartel de 5 a 60 cm por lado; QR para recortar de 2 a 18 cm (cabe en A4).
const cm = (v: string, min: number, max: number, def: number) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const porHoja = (lado: number) => { const c = lado + PAD_MM * 2; return Math.floor((210 - MARGEN_MM * 2) / c) * Math.floor((297 - MARGEN_MM * 2) / c); };
// Colores para el cartel (dueño, dic 2026): el de la marca va primero; también se puede elegir cualquiera.
const COLORES = ["#E63946", "#E4572E", "#F59E0B", "#1FA855", "#0E9F8E", "#2563EB", "#7C3AED", "#DB2777", "#57534E"];
const TAMANOS: [Tam, string, number, number][] = [["mesa", "Mesa 10×15", 100, 150], ["media", "Media carta", 140, 216], ["carta", "Carta", 216, 279]];

const iniciales = (n: string) => n.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "QC";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const colorOk = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#E4572E");

function cargarImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const t = setTimeout(() => ok(null), 3000);
    img.onload = () => { clearTimeout(t); ok(img); };
    img.onerror = () => { clearTimeout(t); ok(null); };
    // Igual que Generar QR: los logos fuera de Supabase pasan por el proxy para poder dibujarse en el canvas.
    img.src = src.includes("supabase.co") || src.startsWith("data:") ? src : `/api/proxy-image?url=${encodeURIComponent(src)}`;
  });
}

/** QR en PNG (1024 px) con el logo del local al centro (o sus iniciales sobre su color si el logo no se puede usar).
 *  Con centro = false, el QR solo, sin nada al medio. */
async function componerQr(url: string, color: string, logo: string | null, ini: string, centro = true): Promise<string> {
  const QR = (await import("qrcode")).default;
  const pintar = async (img: HTMLImageElement | null) => {
    const S = 1024, cv = document.createElement("canvas");
    await QR.toCanvas(cv, url, { width: S, margin: 1, errorCorrectionLevel: "H", color: { dark: "#3F3A36", light: "#ffffff" } });
    if (!centro) return cv.toDataURL("image/png");
    const c = cv.getContext("2d")!;
    const caja = Math.round(S * 0.22), pad = Math.round(S * 0.022), x = (S - caja) / 2;
    const rr = (px: number, w: number, r: number) => { c.beginPath(); c.roundRect(px, px, w, w, r); };
    c.fillStyle = "#fff"; rr(x - pad, caja + pad * 2, caja * 0.3); c.fill();
    if (img) {
      c.save(); rr(x, caja, caja * 0.26); c.clip();
      const k = Math.max(caja / img.width, caja / img.height), w = img.width * k, h = img.height * k;
      c.fillStyle = "#fff"; c.fillRect(x, x, caja, caja);
      c.drawImage(img, x + (caja - w) / 2, x + (caja - h) / 2, w, h); c.restore();
    } else {
      c.fillStyle = color; rr(x, caja, caja * 0.26); c.fill();
      c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = `800 ${Math.round(caja * (ini.length > 1 ? 0.38 : 0.46))}px Inter, system-ui, sans-serif`;
      c.fillText(ini, S / 2, S / 2 + caja * 0.02);
    }
    return cv.toDataURL("image/png");
  };
  if (logo && centro) {
    const img = await cargarImg(logo);
    if (img) { try { return await pintar(img); } catch { /* logo sin permiso para dibujarse: van las iniciales */ } }
  }
  return pintar(null);
}

function htmlCartel(o: { png: string; titulo: string; frase: string; nombre: string; logo: string | null; color: string; destino: string; w: number; h: number }) {
  // Se diseña a 330 px de ancho (proporción media carta); en tamaños anchos o bajos se achica para caber a lo alto.
  const base = Math.min(o.w, o.h / 1.46);
  const u = (v: number) => `${((v * base) / 330).toFixed(2)}mm`;
  const ini = iniciales(o.nombre);
  const logo = o.logo
    ? `<img class="lgi" src="${esc(o.logo)}" alt="" onerror="this.outerHTML='<i>${esc(ini)}</i>'">`
    : `<i>${esc(ini)}</i>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(o.titulo)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800;900&family=JetBrains+Mono:wght@500&display=swap">
<style>
@page{size:${o.w}mm ${o.h}mm;margin:0}
html,body{margin:0;padding:0}body{font-family:Inter,system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;color:#57534E}
@media screen{body{background:#E9E7E2;display:flex;justify-content:center;padding:24px}.p{box-shadow:0 18px 40px -18px rgba(60,50,40,.45)}}
.p{width:${o.w}mm;height:${o.h}mm;box-sizing:border-box;background:#fff;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:${u(30)} ${u(24)} ${u(34)}}
.p:before{content:"";position:absolute;left:0;right:0;top:0;height:${u(8)};background:${o.color}}
.lg{display:flex;align-items:center;gap:${u(9)};max-width:100%}
.lg i,.lg .lgi{width:${u(40)};height:${u(40)};border-radius:${u(12)};flex:none}
.lg i{background:${o.color};color:#fff;font:800 ${u(15)} Inter,sans-serif;display:flex;align-items:center;justify-content:center;font-style:normal}
.lg .lgi{object-fit:cover}
.lg b{font:700 ${u(15)} Inter,sans-serif;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h1{font:900 ${u(31)}/1.04 Inter,sans-serif;letter-spacing:-.03em;color:${o.color};margin:${u(20)} 0 ${u(8)};max-width:100%;overflow-wrap:break-word}
.s{font:500 ${u(13.5)}/1.4 Inter,sans-serif;color:#6B675F;margin:0 0 ${u(16)};max-width:${u(250)}}
.qr{padding:${u(9)};border-radius:${u(18)};box-shadow:0 0 0 ${u(3)} ${o.color};line-height:0}
.qr img{width:${u(170)};height:${u(170)}}
.url{position:absolute;left:0;right:0;bottom:${u(14)};font:500 ${u(10.5)} 'JetBrains Mono',monospace;color:#9a968d}
</style></head><body><div class="p">
<div class="lg">${logo}<b>${esc(o.nombre)}</b></div>
<h1>${esc(o.titulo)}</h1>${o.frase ? `<p class="s">${esc(o.frase)}</p>` : ""}
<div class="qr"><img src="${o.png}" alt="QR"></div>
<div class="url">${esc(o.destino)}</div>
</div><script>window.addEventListener("load",function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print()},250)})})</script></body></html>`;
}

/** Vista previa del QR sin logo (para la hoja de recorte). */
function QrSolo({ url }: { url: string }) {
  const [u, setU] = useState("");
  useEffect(() => { let vivo = true; componerQr(url, "#000", null, "", false).then((x) => { if (vivo) setU(x); }).catch(() => {}); return () => { vivo = false; }; }, [url]);
  return u ? <img src={u} alt="" /> : null;
}

export default function TuQrModulo({ modulo }: { modulo: ModuloTuQr }) {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || "";
  const tx = TEXTOS[modulo];
  const [d, setD] = useState<Datos | null>(null);
  const [estado, setEstado] = useState<"cargando" | "ok" | "error">("cargando");
  const [sel, setSel] = useState("");
  const [png, setPng] = useState("");
  const [titulo, setTitulo] = useState("");
  const [frase, setFrase] = useState("");
  const [tam, setTam] = useState<Tam>("media");
  const [colorCartel, setColorCartel] = useState<string | null>(null); // null = el color de la marca
  const [tipo, setTipo] = useState<"cartel" | "hoja">("cartel");
  const [conLogo, setConLogo] = useState(true);
  const [lado, setLado] = useState(80);
  const [ladoOtro, setLadoOtro] = useState(false);
  const [ladoCm, setLadoCm] = useState("10");
  const [anchoCm, setAnchoCm] = useState("20");
  const [altoCm, setAltoCm] = useState("30");
  const [cant, setCant] = useState(6);
  const [haciendo, setHaciendo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2400); };
  const llave = `qc-cartel-${modulo}-${rid}`;

  const load = useCallback(async () => {
    if (!rid) return;
    setEstado("cargando");
    try {
      const r = await fetch(`/api/panel/tu-qr?restaurantId=${encodeURIComponent(rid)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j: Datos = await r.json();
      setD(j); setEstado("ok");
      setSel((s) => (j.modulos[modulo].some((o) => o.id === s) ? s : j.modulos[modulo][0]?.id || ""));
      let guardado: { titulo?: string; frase?: string; tam?: Tam; color?: string | null; ancho?: string; alto?: string } = {};
      try { guardado = JSON.parse(localStorage.getItem(llave) || "{}"); } catch { /* sin almacenamiento */ }
      setTitulo(guardado.titulo ?? tx.titulo(j.local.nombre));
      setFrase(guardado.frase ?? tx.frase);
      if (guardado.tam && (guardado.tam === "otro" || TAMANOS.some(([k]) => k === guardado.tam))) setTam(guardado.tam);
      if (guardado.ancho) setAnchoCm(guardado.ancho);
      if (guardado.alto) setAltoCm(guardado.alto);
      setColorCartel(guardado.color && /^#[0-9a-f]{6}$/i.test(guardado.color) ? guardado.color : null);
    } catch { setEstado("error"); }
  }, [rid, modulo, llave, tx]);
  useEffect(() => { load(); }, [load]);

  const ops = d?.modulos[modulo] || [];
  const op = ops.find((o) => o.id === sel) || ops[0];
  const color = colorOk(d?.local.color || "");
  const ini = d ? iniciales(d.local.nombre) : "";
  const colorC = colorCartel || color;
  const ladoMm = ladoOtro ? Math.round(cm(ladoCm, 2, 18, 10) * 10) : lado;
  const [cW, cH] = tam === "otro" ? [Math.round(cm(anchoCm, 5, 60, 20) * 10), Math.round(cm(altoCm, 5, 60, 30) * 10)] : TAMANOS.find(([k]) => k === tam)!.slice(2) as number[];
  const paleta = [color, ...COLORES.filter((c) => c.toLowerCase() !== color.toLowerCase())];

  useEffect(() => {
    if (!op || !d) return;
    let vivo = true;
    setPng("");
    componerQr(op.qr, color, d.local.logo, ini).then((u) => { if (vivo) setPng(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [op?.qr, color, d, ini]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recuerda el texto y el tamaño del cartel en este navegador.
  useEffect(() => {
    if (estado !== "ok") return;
    try { localStorage.setItem(llave, JSON.stringify({ titulo, frase, tam, color: colorCartel, ancho: anchoCm, alto: altoCm })); } catch { /* sin almacenamiento */ }
  }, [titulo, frase, tam, colorCartel, anchoCm, altoCm, estado, llave]);

  const mes = useMemo(() => new Date().toLocaleString("es-CL", { month: "long", timeZone: "America/Santiago" }), []);
  const n = op ? d?.escaneos[op.clave] || 0 : 0;

  const copiar = async () => {
    if (!op) return;
    try { await navigator.clipboard.writeText(`https://${op.destino}`); say("Link copiado"); } catch { say("No se pudo copiar"); }
  };
  const descargar = () => {
    if (!png || !op) return;
    const a = document.createElement("a");
    a.href = png; a.download = `qr-${modulo}-${op.id.split(":")[1] || "local"}.png`; a.click();
  };
  // Hoja A4 de QR solos para recortar (como Menú digital › Generar QR): líneas punteadas de corte, varias páginas si hace falta.
  const hoja = async () => {
    if (!op || !d || haciendo) return;
    setHaciendo(true);
    try {
      const img = conLogo ? png || await componerQr(op.qr, color, d.local.logo, ini) : await componerQr(op.qr, color, null, ini, false);
      const { jsPDF } = await import("jspdf");
      const celda = ladoMm + PAD_MM * 2;
      const cols = Math.floor((210 - MARGEN_MM * 2) / celda), filas = Math.floor((297 - MARGEN_MM * 2) / celda);
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      for (let k = 0; k < cant; k++) {
        const enPag = k % (cols * filas);
        if (k > 0 && enPag === 0) pdf.addPage();
        const x = MARGEN_MM + (enPag % cols) * celda, y = MARGEN_MM + Math.floor(enPag / cols) * celda;
        pdf.setDrawColor(200); pdf.setLineDashPattern([2, 2], 0); pdf.setLineWidth(0.3);
        pdf.rect(x, y, celda, celda);
        pdf.addImage(img, "PNG", x + PAD_MM, y + PAD_MM, ladoMm, ladoMm);
      }
      pdf.save(`qr-${modulo}-${op.id.split(":")[1] || "local"}-x${cant}.pdf`);
    } catch (e) { console.error("[tu-qr] hoja:", e); say("No se pudo armar la hoja"); }
    setHaciendo(false);
  };
  const imprimir = () => {
    if (!png || !op || !d) return;
    const w = cW, h = cH;
    const win = window.open("", "_blank");
    if (!win) { say("Permite las ventanas emergentes para imprimir"); return; }
    win.document.write(htmlCartel({ png, titulo: titulo.trim() || tx.titulo(d.local.nombre), frase: frase.trim(), nombre: d.local.nombre, logo: d.local.logo, color: colorC, destino: op.destino, w, h }));
    win.document.close();
  };

  return (
    <div className="q tq">
      <V2Styles />
      <div className="tq-crumb">{tx.crumb}</div>
      <PageHead title="Tu QR" lead={tx.lead} />
      {!rid || estado === "cargando" ? <CargaQC enPagina />
        : estado === "error" || !d ? <Box><Empty title="No pudimos cargar tu QR" text="Revisa tu conexión e inténtalo de nuevo." action={<Btn onClick={load}>Reintentar</Btn>} /></Box>
        : !op ? <Box><Empty title="Aún no hay QR" text={tx.vacio || "Este módulo no está activo en tu local."} /></Box>
        : (<>
          {ops.length > 1 && (
            <div className="tq-suc"><span>{tx.elegir || "¿Cuál?"}</span>
              {ops.map((o) => <button key={o.id} type="button" className={`tq-chip${o.id === op.id ? " on" : ""}`} onClick={() => setSel(o.id)}>{o.label}</button>)}
            </div>
          )}
          <div className="tq-g">
            <section className="tq-card">
              <h2>{tx.card}</h2><p className="tq-sub">{op.sub}</p>
              <div className="tq-qrw">
                <div className="tq-qr">{png ? <img src={png} alt={`QR: ${tx.card}`} /> : <span className="tq-ph" />}</div>
                <div className="tq-info">
                  <div className="tq-lnk"><b title={op.destino}>{op.destino}</b><button type="button" onClick={copiar}>Copiar</button></div>
                  <div className="tq-acts">
                    <Btn kind="pri" onClick={descargar} disabled={!png}><Download />Descargar QR</Btn>
                    <a className="q-btn q-ghost" href={`https://${op.destino}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Abrir</a>
                  </div>
                  <div className="tq-stat">
                    {n > 0 ? <><b>{n}</b><small>{n === 1 ? "persona entró" : "personas entraron"} por este QR en {mes}</small></>
                      : <small>Aquí verás cuántas personas entran por este QR cada mes. Cuenta los QR descargados o impresos desde esta pantalla.</small>}
                  </div>
                </div>
              </div>
            </section>
            <section className="tq-card">
              <h2>Para imprimir</h2>
              <div className="tq-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tipo === "cartel"} className={`tq-chip${tipo === "cartel" ? " on" : ""}`} onClick={() => setTipo("cartel")}>Cartel</button>
                <button type="button" role="tab" aria-selected={tipo === "hoja"} className={`tq-chip${tipo === "hoja" ? " on" : ""}`} onClick={() => setTipo("hoja")}>Solo QR para recortar</button>
              </div>
              {tipo === "hoja" ? (<>
              <p className="tq-sub">Una hoja con varios QR iguales, sin texto, con líneas para recortar. Para pegar en mesas, bolsas o envases.</p>
              <div className="tq-cart">
                <div className="tq-hoja">
                  <div className="tq-hg" style={{ gridTemplateColumns: `repeat(${Math.floor(190 / (ladoMm + PAD_MM * 2))},1fr)` }}>
                    {Array.from({ length: Math.min(cant, porHoja(ladoMm)) }, (_, k) => (
                      <span key={k}>{conLogo ? (png ? <img src={png} alt="" /> : null) : <QrSolo url={op.qr} />}</span>
                    ))}
                  </div>
                </div>
                <div className="tq-form">
                  <div className="tq-lbl">Logo al centro</div>
                  <div className="tq-sz"><button type="button" className={`tq-chip${conLogo ? " on" : ""}`} onClick={() => setConLogo(true)}>Con logo</button><button type="button" className={`tq-chip${!conLogo ? " on" : ""}`} onClick={() => setConLogo(false)}>Sin logo</button></div>
                  <div className="tq-lbl">Tamaño de cada QR</div>
                  <div className="tq-sz">{LADOS.map(([v, l]) => <button key={v} type="button" className={`tq-chip${!ladoOtro && lado === v ? " on" : ""}`} onClick={() => { setLado(v); setLadoOtro(false); }}>{l}</button>)}
                    <button type="button" className={`tq-chip${ladoOtro ? " on" : ""}`} onClick={() => setLadoOtro(true)}>Personalizado</button></div>
                  {ladoOtro && (
                    <div className="tq-med"><input inputMode="decimal" aria-label="Lado del QR en centímetros" value={ladoCm} onChange={(e) => setLadoCm(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4))} /><span>cm por lado</span>
                      <small>De 2 a 18 cm.</small></div>
                  )}
                  <div className="tq-lbl">Cantidad</div>
                  <div className="tq-cnt">
                    <button type="button" aria-label="Menos" onClick={() => setCant((c) => Math.max(1, c - 1))}><Minus /></button>
                    <input inputMode="numeric" aria-label="Cantidad de QR" value={cant} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, ""), 10); setCant(Number.isFinite(v) ? Math.min(200, Math.max(1, v)) : 1); }} />
                    <button type="button" aria-label="Más" onClick={() => setCant((c) => Math.min(200, c + 1))}><Plus /></button>
                    <small>{porHoja(ladoMm)} por hoja · {Math.ceil(cant / porHoja(ladoMm))} {Math.ceil(cant / porHoja(ladoMm)) === 1 ? "hoja" : "hojas"}</small>
                  </div>
                  <Btn onClick={hoja} disabled={haciendo || (conLogo && !png)}><Download />{haciendo ? "Armando…" : "Descargar PDF"}</Btn>
                </div>
              </div>
              </>) : (<>
              <p className="tq-sub">Listo con tu logo y tu color. Lo imprimes en cualquier impresora o lo guardas en PDF.</p>
              <div className="tq-cart">
                <div className="tq-mini" style={{ ["--c" as string]: colorC, aspectRatio: `${cW}/${cH}` }}>
                  {/* Igual que el cartel impreso: en tamaños anchos o bajos el contenido se achica para caber. */}
                  <div className="tq-mz" style={{ zoom: Math.min(1, cH / cW / 1.46) }}>
                    {d.local.logo ? <img className="tq-ml" src={d.local.logo} alt="" /> : <span className="tq-ml">{ini}</span>}
                    <span className="tq-mn">{d.local.nombre}</span>
                    <span className="tq-mt">{titulo || tx.titulo(d.local.nombre)}</span>
                    {frase && <span className="tq-mf">{frase}</span>}
                    {png ? <img className="tq-mq" src={png} alt="" /> : <span className="tq-mq" />}
                  </div>
                </div>
                <div className="tq-form">
                  <label className="tq-lbl" htmlFor={`tq-t-${modulo}`}>Texto del cartel</label>
                  <input id={`tq-t-${modulo}`} className="tq-in" value={titulo} maxLength={48} onChange={(e) => setTitulo(e.target.value)} />
                  <label className="tq-lbl" htmlFor={`tq-f-${modulo}`}>Frase</label>
                  <input id={`tq-f-${modulo}`} className="tq-in" value={frase} maxLength={80} placeholder="Opcional" onChange={(e) => setFrase(e.target.value)} />
                  <div className="tq-lbl">Color</div>
                  <div className="tq-col">
                    {paleta.map((c, k) => (
                      <button key={c} type="button" title={k === 0 ? "Color de tu marca" : c} aria-label={k === 0 ? "Color de tu marca" : `Color ${c}`}
                        className={colorC.toLowerCase() === c.toLowerCase() ? "on" : ""} style={{ background: c }} onClick={() => setColorCartel(k === 0 ? null : c)} />
                    ))}
                    <label className={`tq-colx${!paleta.some((c) => c.toLowerCase() === colorC.toLowerCase()) ? " on" : ""}`} title="Otro color" style={paleta.some((c) => c.toLowerCase() === colorC.toLowerCase()) ? undefined : { background: colorC }}>
                      <input type="color" aria-label="Elegir otro color" value={colorC} onChange={(e) => setColorCartel(e.target.value)} />
                    </label>
                  </div>
                  <div className="tq-lbl">Tamaño</div>
                  <div className="tq-sz">{TAMANOS.map(([k, l]) => <button key={k} type="button" className={`tq-chip${tam === k ? " on" : ""}`} onClick={() => setTam(k)}>{l}</button>)}
                    <button type="button" className={`tq-chip${tam === "otro" ? " on" : ""}`} onClick={() => setTam("otro")}>Personalizado</button></div>
                  {tam === "otro" && (
                    <div className="tq-med">
                      <input inputMode="decimal" aria-label="Ancho en centímetros" value={anchoCm} onChange={(e) => setAnchoCm(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4))} /><span>×</span>
                      <input inputMode="decimal" aria-label="Alto en centímetros" value={altoCm} onChange={(e) => setAltoCm(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4))} /><span>cm (ancho × alto)</span>
                      <small>De 5 a 60 cm por lado.</small>
                    </div>
                  )}
                  <Btn onClick={imprimir} disabled={!png}><Printer />Imprimir cartel</Btn>
                </div>
              </div>
              </>)}
            </section>
          </div>
          <p className="tq-note">Los QR que ya imprimiste siguen funcionando igual.</p>
        </>)}
      <Toast text={toast} />
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.tq-crumb{font-size:12.5px;font-weight:600;color:var(--amber-ink);margin-bottom:2px}
.tq-suc{display:flex;gap:6px;align-items:center;margin-bottom:16px;overflow-x:auto;scrollbar-width:none}
.tq-suc>span{white-space:nowrap;flex:none;font-size:12.5px;color:var(--ink3);font-weight:600;margin-right:4px}
.tq .tq-chip{display:inline-flex;align-items:center;flex:none;height:32px;padding:0 12px;border-radius:999px;font-weight:600;font-size:13px;background:#fff;color:var(--ink2);box-shadow:inset 0 0 0 1px var(--pline);white-space:nowrap}
.tq .tq-chip.on{background:#FFF4D6;color:#A86E00;box-shadow:inset 0 0 0 1px #F7DD9A}
.tq-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}
.tq-card{background:#fff;border-radius:16px;box-shadow:inset 0 0 0 1px var(--line);padding:22px;min-width:0}
.tq-card h2{font-size:16px;font-weight:700;margin:0;color:var(--ink)}
.tq-sub{margin:3px 0 16px;font-size:13px;color:var(--ink3);line-height:1.45}
.tq-qrw{display:flex;gap:20px;align-items:center}
.tq-qr{padding:10px;border-radius:16px;box-shadow:inset 0 0 0 1px var(--line);line-height:0;flex:none}
.tq-qr img,.tq-ph{width:176px;height:176px;display:block}.tq-ph{border-radius:8px;background:var(--hover)}
.tq-info{min-width:0;flex:1;display:flex;flex-direction:column;gap:12px}
.tq-lnk{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--hover);font:500 12.5px var(--mono);color:var(--ink2);min-width:0}
.tq-lnk b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.tq .tq-lnk button{color:var(--amber-ink);font-weight:700;font-size:12.5px;flex:none}
.tq-acts{display:flex;gap:8px;flex-wrap:wrap}.tq-acts .q-btn{text-decoration:none;white-space:nowrap}
.tq-stat{display:flex;align-items:center;gap:10px;padding:11px 12px;border-radius:12px;background:var(--amber-tint2);box-shadow:inset 0 0 0 1px #F7E3B0}
.tq-stat b{font-size:20px;letter-spacing:-.02em;color:var(--ink)}.tq-stat small{color:var(--ink2);font-size:12.5px;line-height:1.4}
.tq-cart{display:grid;grid-template-columns:150px minmax(0,1fr);gap:18px;align-items:start}
.tq-mini{width:150px;aspect-ratio:148/216;border-radius:8px;box-shadow:0 10px 24px -10px rgba(87,83,78,.35),inset 0 0 0 1px var(--line);overflow:hidden;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 10px;text-align:center;position:relative}
.tq-mini:before{content:"";position:absolute;left:0;right:0;top:0;height:4px;background:var(--c)}
.tq-mz{display:flex;flex-direction:column;align-items:center;max-width:100%}
.tq-ml{width:24px;height:24px;border-radius:7px;background:var(--c);color:#fff;font:800 9px Inter,sans-serif;display:flex;align-items:center;justify-content:center;object-fit:cover}
.tq-mn{font-weight:700;font-size:7.5px;color:var(--ink2);margin-top:4px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tq-mt{font-weight:900;font-size:13px;line-height:1.08;color:var(--c);margin:7px 0 4px;letter-spacing:-.02em;overflow-wrap:anywhere}
.tq-mf{font-size:6.5px;color:var(--ink3);margin-bottom:6px;line-height:1.35}
.tq-mq{width:72px;height:72px;padding:3px;border-radius:7px;box-shadow:0 0 0 1.5px var(--c);display:block;background:#fff}
.tq-form{min-width:0}
.tq-lbl{display:block;font-size:12px;font-weight:700;color:var(--ink3);margin:0 0 6px;text-transform:uppercase;letter-spacing:.04em}
.tq-in{width:100%;padding:10px 12px;border-radius:10px;border:0;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;font-size:16px;color:var(--ink);background:#fff;margin-bottom:14px;outline:none;box-sizing:border-box}
.tq-in:focus{box-shadow:inset 0 0 0 2px var(--amber)}
.tq-sz{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.tq-col{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:16px;align-items:center}
.tq .tq-col button,.tq-colx{width:28px;height:28px;border-radius:999px;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);cursor:pointer;position:relative}
.tq .tq-col button.on,.tq-colx.on{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--amber)}
.tq-colx{background:conic-gradient(#E63946,#F59E0B,#1FA855,#2563EB,#7C3AED,#DB2777,#E63946);display:inline-block;overflow:hidden}
.tq-colx input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;border:0;padding:0}
.tq-tabs{display:flex;gap:6px;margin:10px 0 12px;flex-wrap:wrap}
.tq-hoja{width:150px;aspect-ratio:210/297;border-radius:6px;background:#fff;box-shadow:0 10px 24px -10px rgba(87,83,78,.35),inset 0 0 0 1px var(--line);padding:7px;box-sizing:border-box;overflow:hidden}
.tq-hg{display:grid;gap:0}.tq-hg span{aspect-ratio:1;border:.5px dashed #c9c5bd;padding:8%;box-sizing:border-box;line-height:0}.tq-hg img{width:100%;height:100%}
.tq-med{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-6px 0 16px}
.tq-med input{width:58px;height:34px;text-align:center;border:0;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;font-size:16px;font-weight:700;color:var(--ink);outline:none}
.tq-med input:focus{box-shadow:inset 0 0 0 2px var(--amber)}
.tq-med span{font-size:13px;color:var(--ink2);font-weight:600}.tq-med small{flex-basis:100%;font-size:12px;color:var(--ink3)}
.tq-cnt{display:flex;align-items:center;gap:6px;margin-bottom:16px;flex-wrap:wrap}
.tq .tq-cnt button{width:34px;height:34px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;display:inline-flex;align-items:center;justify-content:center;color:var(--ink2)}
.tq-cnt button svg{width:15px;height:15px}
.tq-cnt input{width:56px;height:34px;text-align:center;border:0;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;font-size:16px;font-weight:700;color:var(--ink);outline:none}
.tq-cnt small{flex-basis:100%;font-size:12px;color:var(--ink3)}
.tq-note{margin-top:14px;font-size:12.5px;color:var(--ink3)}
@media(max-width:760px){
  .tq-g{grid-template-columns:minmax(0,1fr)}
  .tq-card{padding:18px}
  .tq-qrw{flex-direction:column;align-items:stretch}.tq-qr{align-self:center}
  .tq-acts .q-btn{flex:1;justify-content:center}
  .tq-cart{grid-template-columns:110px minmax(0,1fr);gap:14px}
  .tq-mini,.tq-hoja{width:110px}.tq-mini{padding:9px 7px}.tq-mt{font-size:10px}.tq-mq{width:54px;height:54px}.tq-mf{display:none}
  .tq .tq-chip{padding:0 10px}
}`;
