"use client";
// ═══════════════════════════════════════════════════════════
//  Landing «Marketplace QuieroComer · Muy pronto» (/marketplace, dic 2026).
//  Muestra a los locales lo que se viene sin contar el detalle (la ve la competencia) y junta interesados:
//  el formulario deja al local en el CRM como «nuevo» para que ventas lo llame (POST /api/public/marketplace-lead).
//  La carta es opcional: si la suben (link, fotos o PDF) pasa por el mismo conversor de «Sube tu carta»
//  (/api/subircarta → PATCH /api/subircarta/[id] → /api/subircarta/process), igual que la landing de siempre.
//  Sin imports de «@/»: así el mismo componente se puede ver fuera de Next para revisar el diseño.
// ═══════════════════════════════════════════════════════════
import { useRef, useState } from "react";

const SB = "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/";
// Platos reales de locales que ya venden con QuieroComer (mismas fotos que /demo).
const PLATOS = [
  { n: "Deluxe (60 piezas)", l: "Kojo Sushi", p: "$25.900", km: "1,2 km", im: SB + "cmubc0yoq0001jv041si8zicn-1790000451814-deluxe-60-piezas.webp", tag: "Vegano" },
  { n: "Pizza carbonara", l: "Tío Tomate", p: "$12.500", km: "2,4 km", im: SB + "cmqesetra0003en70npua2tfj-1781505140615-pizza-carbonara.webp" },
  { n: "Promo 60", l: "Hand Roll", p: "$19.900", km: "3,1 km", im: SB + "cmo22e53z0000l404vsw2cksk-1793536633594-promo-60.webp", of: "-57%" },
  { n: "Completo italiano", l: "El Menú de la Esquina", p: "$3.900", km: "0,8 km", im: SB + "cmph49k9600m6jf04jhuzc6g7-1796953910363-completo-italiano.webp" },
];
const PEDIDO_IM = SB + "cmubc0yoq0001jv041si8zicn-1790000452987-sake-bowl.webp";

type Ico = "search" | "photo" | "bag" | "star" | "map" | "tag" | "trophy" | "lock" | "check" | "upload" | "link" | "arrow" | "plus" | "x";
const P: Record<Ico, string> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3",
  photo: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 16l5-5 4 4 2-2 5 5M15.5 8.5h.01",
  bag: "M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
  map: "M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20",
  tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  arrow: "M5 12h14M13 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6 6 18",
};
function I({ n, s = 20, c = "currentColor", w = 2 }: { n: Ico; s?: number; c?: string; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;
}

const VIENE: { i: Ico; t: string; d: string }[] = [
  { i: "trophy", t: "Lo más pedido", d: "Rankings por comuna y por tipo de comida." },
  { i: "star", t: "Valoraciones QuieroComer", d: "Opiniones de personas que pidieron de verdad." },
  { i: "tag", t: "Ofertas del día", d: "Tus promociones frente a gente con hambre." },
  { i: "map", t: "Mapa de antojos", d: "Los locales abiertos cerca, de un vistazo." },
  { i: "photo", t: "Local destacado", d: "Un espacio en la portada para aparecer primero." },
];

// Misma compresión que «Sube tu carta»: fotos de máx. 1600 px en JPG (Vercel corta los archivos grandes).
async function comprimir(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      let { width, height } = img;
      const max = 1600;
      if (width > max || height > max) { const r = Math.min(max / width, max / height); width = Math.round(width * r); height = Math.round(height * r); }
      const cv = document.createElement("canvas");
      cv.width = width; cv.height = height;
      const ctx = cv.getContext("2d");
      if (!ctx) { resolve(file); return; }
      ctx.drawImage(img, 0, 0, width, height);
      cv.toBlob((b) => resolve(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file), "image/jpeg", 0.85);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

export default function MarketplaceLanding({ raw = false }: { raw?: boolean }) {
  const im = (u: string, w = 384) => (raw ? u : `/_next/image?url=${encodeURIComponent(u)}&w=${w}&q=75`);
  const [f, setF] = useState({ local: "", nombre: "", wa: "", email: "", comuna: "", web: "" });
  const [carta, setCarta] = useState<"no" | "link" | "foto">("no");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [paso, setPaso] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState<null | { carta: boolean }>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const irForm = (e?: React.MouseEvent) => { e?.preventDefault(); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const elegirFotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nuevos = Array.from(e.target.files || []);
    e.target.value = "";
    setFiles((prev) => {
      const todos = [...prev, ...nuevos].slice(0, 10);
      if (todos.reduce((s, x) => s + x.size, 0) > 50 * 1024 * 1024) { setErr("Las fotos pesan más de 50 MB en total."); return prev; }
      setErr("");
      return todos;
    });
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr("");
    const wa = f.wa.replace(/\D/g, "").replace(/^56/, "");
    if (f.local.trim().length < 2) return setErr("Escribe el nombre de tu local.");
    if (f.nombre.trim().length < 2) return setErr("Escribe tu nombre.");
    if (!/^9\d{8}$/.test(wa)) return setErr("Revisa tu WhatsApp: son 9 dígitos y parte con 9.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr("Revisa tu correo.");
    if (carta === "link" && link.trim().length < 4) return setErr("Pega el link de tu carta o elige «Después».");
    if (carta === "foto" && !files.length) return setErr("Sube al menos una foto de tu carta o elige «Después».");
    setBusy(true);
    let leadId: string | null = null;
    let nota = "";
    try {
      // 1) Carta (opcional) por el conversor de siempre. Si el correo ya tiene carta, no se crea otra.
      if (carta !== "no") {
        const chk = await fetch(`/api/subircarta/check-email?email=${encodeURIComponent(f.email.trim())}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (chk?.hasActive || chk?.isDemo) nota = "Ya tenía una carta en QuieroComer con este correo; no se subió otra.";
        else if (carta === "link") {
          setPaso("Revisando tu carta…");
          let url = link.trim();
          if (!/^https?:\/\//i.test(url)) url = "https://" + url;
          const r = await fetch("/api/subircarta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cartaType: "LINK", cartaUrl: url }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.id) throw new Error(d.error || "No pudimos leer ese link. Revísalo o elige «Después».");
          leadId = d.id;
        } else {
          for (let i = 0; i < files.length; i++) {
            setPaso(`Subiendo foto ${i + 1} de ${files.length}…`);
            const fd = new FormData();
            fd.append("file", await comprimir(files[i]));
            if (leadId) fd.append("leadId", leadId);
            const r = await fetch("/api/subircarta/upload", { method: "POST", body: fd });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.id) throw new Error(d.error || `No pudimos subir ${files[i].name}.`);
            if (!leadId) leadId = d.id;
          }
        }
        if (leadId) {
          setPaso("Guardando tus datos…");
          const r = await fetch(`/api/subircarta/${leadId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localName: f.local.trim(), ownerName: f.nombre.trim(), email: f.email.trim(), whatsapp: wa }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || "No pudimos guardar tus datos.");
          // Igual que «Sube tu carta»: el conversor corre aparte y le llega el correo cuando la carta está lista.
          fetch("/api/subircarta/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId }), keepalive: true }).catch(() => {});
        }
      }
      // 2) Al CRM como «nuevo» (o nota en el lead de la carta).
      setPaso("Enviando…");
      const r = await fetch("/api/public/marketplace-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ local: f.local, nombre: f.nombre, whatsapp: wa, email: f.email, comuna: f.comuna, web: f.web, leadId, nota }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pudimos enviar tus datos. Intenta de nuevo.");
      setOk({ carta: !!leadId });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No pudimos enviar tus datos. Intenta de nuevo.");
    } finally {
      setBusy(false); setPaso("");
    }
  };

  return (
    <div className="mkl">
      <header className="mkl-top">
        <a className="mkl-logo" href="https://quierocomer.com"><img src="/logo.png" alt="" width={26} height={26} /><span>QuieroComer</span></a>
        <a className="mkl-btn sm" href="#publicar" onClick={irForm}>Publicar mi local</a>
      </header>

      <section className="mkl-hero">
        <div className="mkl-hero-tx">
          <span className="mkl-pill"><i />Muy pronto en Santiago</span>
          <h1>Tus platos, donde la gente decide qué comer.</h1>
          <p>Estamos preparando el Marketplace de QuieroComer: las personas buscan por antojo y encuentran tus platos con foto, precio y distancia. Y te piden directo a ti.</p>
          <div className="mkl-ctas">
            <a className="mkl-btn" href="#publicar" onClick={irForm}>Publicar mi local <I n="arrow" s={18} c="#fff" w={2.4} /></a>
            <a className="mkl-btn gh" href="#como">Cómo va a funcionar</a>
          </div>
        </div>

        <div className="mkl-vis" aria-hidden="true">
          <div className="mkl-phone">
            <div className="mkl-ph-top">
              <div className="mkl-ph-q"><I n="search" s={15} c="#A8A29E" w={2.4} /><span>sushi cerca de mí</span></div>
              <div className="mkl-ph-ch"><span className="on">Pide online</span><span>Abierto ahora</span><span>Ofertas</span></div>
            </div>
            <div className="mkl-ph-grid">
              {PLATOS.map((d) => (
                <div className="mkl-dc" key={d.n}>
                  <div className="ph"><img src={im(d.im)} alt="" loading="eager" />{d.of ? <span className="of">{d.of}</span> : null}<span className="add"><I n="plus" s={14} c="#fff" w={3} /></span></div>
                  <b>{d.n}</b>
                  <small>{d.l} · {d.km}</small>
                  <span className="pr">{d.p}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mkl-noti">
            <img src={im(PEDIDO_IM, 128)} alt="" />
            <div><small>Nuevo pedido · hace 1 min</small><b>2× Sake bowl</b><span>Despacho a Providencia</span></div>
          </div>
        </div>
      </section>

      <section className="mkl-sec" id="como">
        <h2>Cómo va a funcionar</h2>
        <div className="mkl-pasos">
          <div><span className="n">1</span><h3>Buscan un antojo</h3><p>Escriben lo que quieren comer o eligen una categoría. No necesitan conocer tu local para encontrarte.</p></div>
          <div><span className="n">2</span><h3>Ven tus platos</h3><p>Con foto, precio, distancia y si estás abierto. Tus ofertas aparecen destacadas.</p></div>
          <div><span className="n">3</span><h3>Te piden directo</h3><p>El pedido llega a tu tienda QuieroComer, con tus precios. Tú despachas o lo retiran en tu local.</p></div>
        </div>
      </section>

      <section className="mkl-sec">
        <h2>Lo que se viene</h2>
        <div className="mkl-viene">
          {VIENE.map((v) => (
            <div key={v.t}><span className="ic"><I n={v.i} s={20} c="#A86E00" w={2.2} /></span><h3>{v.t}</h3><p>{v.d}</p></div>
          ))}
          <div className="lk"><span className="ic"><I n="lock" s={20} c="#A8A29E" w={2.2} /></span><h3>Y algo más</h3><p>Todavía no lo podemos contar.</p></div>
        </div>
      </section>

      <section className="mkl-sec mkl-pub" id="publicar" ref={formRef}>
        <div className="mkl-pub-tx">
          <h2>Publica tu local</h2>
          <p>Déjanos tus datos y te contactamos para contarte cómo entrar antes del lanzamiento.</p>
          <ul>
            <li><I n="check" s={17} c="#15803D" w={2.6} />Te llamamos para contarte los detalles</li>
            <li><I n="check" s={17} c="#15803D" w={2.6} />Si subes tu carta, la dejamos lista para publicar</li>
            <li><I n="check" s={17} c="#15803D" w={2.6} />Sin compromiso</li>
          </ul>
        </div>

        <div className="mkl-card">
          {ok ? (
            <div className="mkl-ok">
              <span className="ic"><I n="check" s={28} c="#15803D" w={2.8} /></span>
              <h3>¡Listo, {f.nombre.trim().split(" ")[0]}!</h3>
              <p>{ok.carta ? "Recibimos tus datos y tu carta. Te llegará un correo cuando esté lista, y te escribiremos por WhatsApp para contarte los próximos pasos." : "Recibimos tus datos. Te escribiremos por WhatsApp para contarte los próximos pasos."}</p>
            </div>
          ) : (
            <form onSubmit={enviar} noValidate>
              <label>Nombre del local<input value={f.local} onChange={set("local")} autoComplete="organization" placeholder="Ej: Sushi del Barrio" /></label>
              <label>Tu nombre<input value={f.nombre} onChange={set("nombre")} autoComplete="name" placeholder="Nombre y apellido" /></label>
              <div className="mkl-2">
                <label>WhatsApp<span className="mkl-wa"><em>+56</em><input value={f.wa} onChange={set("wa")} inputMode="tel" autoComplete="tel-national" placeholder="9 1234 5678" /></span></label>
                <label><span>Comuna <small>(opcional)</small></span><input value={f.comuna} onChange={set("comuna")} placeholder="Ej: Providencia" /></label>
              </div>
              <label>Correo<input value={f.email} onChange={set("email")} type="email" inputMode="email" autoComplete="email" placeholder="tu@correo.cl" /></label>
              <input className="mkl-hp" tabIndex={-1} autoComplete="off" value={f.web} onChange={set("web")} aria-hidden="true" />

              <div className="mkl-carta">
                <b>Tu carta <small>(opcional, pero ayuda mucho)</small></b>
                <div className="mkl-seg" role="radiogroup" aria-label="Tu carta">
                  <button type="button" className={carta === "link" ? "on" : ""} onClick={() => setCarta("link")}><I n="link" s={15} />Link</button>
                  <button type="button" className={carta === "foto" ? "on" : ""} onClick={() => setCarta("foto")}><I n="photo" s={15} />Fotos o PDF</button>
                  <button type="button" className={carta === "no" ? "on" : ""} onClick={() => setCarta("no")}>Después</button>
                </div>
                {carta === "link" ? <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="Link de tu carta, Instagram o tienda" /> : null}
                {carta === "foto" ? (
                  <>
                    <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf" onChange={elegirFotos} hidden />
                    <button type="button" className="mkl-drop" onClick={() => fileRef.current?.click()}><I n="upload" s={18} c="#A86E00" w={2.4} />{files.length ? "Agregar más fotos" : "Elegir fotos o PDF"}</button>
                    {files.length ? (
                      <div className="mkl-files">{files.map((x, i) => <span key={x.name + i}>{x.name}<button type="button" aria-label={`Quitar ${x.name}`} onClick={() => setFiles((a) => a.filter((_, j) => j !== i))}><I n="x" s={12} w={2.6} /></button></span>)}</div>
                    ) : null}
                  </>
                ) : null}
                {carta !== "no" ? <small className="mkl-note">La convertimos en una carta digital con fotos y te avisamos por correo cuando esté lista.</small> : null}
              </div>

              {err ? <div className="mkl-err" role="alert">{err}</div> : null}
              <button className="mkl-btn full" type="submit" disabled={busy}>{busy ? paso || "Enviando…" : "Publicar mi local"}</button>
              <small className="mkl-legal">Solo usamos tus datos para contactarte sobre el Marketplace.</small>
            </form>
          )}
        </div>
      </section>

      <footer className="mkl-ft">QuieroComer · Hecho en Chile</footer>
    </div>
  );
}
