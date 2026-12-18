"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { resumenCotizacion, seleccionDesdeParams } from "@/lib/ventas/cotizacion";
import { aplicarPrecios } from "@/lib/precios/catalogo";
import DireccionInput, { DIR_VACIA, type Direccion } from "@/components/marketplace/DireccionInput";

type Source = "photo" | "link" | "none";

// Nuevo local (diseño A elegido por el dueño, dic 2026): arriba nombre (obligatorio) y dirección con autocompletar de
// Google; el contacto del dueño queda escondido y es opcional. Abajo «¿Cómo viene la carta?» con tres botones
// (Foto · Link · Sin carta), sin nada elegido: lo que se pide (fotos o link) aparece recién al elegir.
const Ico = ({ d }: { d: React.ReactNode }) => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>{d}</svg>
);
const ICONOS: Record<Source, React.ReactNode> = {
  photo: <><path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  none: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /><path d="M10 13h5M10 16.5h3" /></>,
};
const SOURCES: { id: Source; title: string }[] = [
  { id: "photo", title: "Foto" },
  { id: "link", title: "Link" },
  { id: "none", title: "Sin carta" },
];

export default function VentasNuevoPage() {
  const router = useRouter();
  const [source, setSource] = useState<Source | null>(null);
  const [localName, setLocalName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [dir, setDir] = useState<Direccion>(DIR_VACIA);
  const [conContacto, setConContacto] = useState(false);
  const [cartaUrl, setCartaUrl] = useState("");
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  // Si viene de la Calculadora (?pos=…&m=…), la cotización queda guardada como nota del local.
  const [cotizacion, setCotizacion] = useState<{ qs: string; resumen: string } | null>(null);
  useEffect(() => {
    const qs = window.location.search.slice(1);
    const sel = qs ? seleccionDesdeParams(new URLSearchParams(qs)) : null;
    if (!sel) return;
    // Con los precios de /admin/planes (los mismos de la calculadora).
    fetch("/api/precios").then((r) => (r.ok ? r.json() : null)).then(aplicarPrecios).catch(() => {}).finally(() => {
      const resumen = resumenCotizacion(sel);
      if (resumen) setCotizacion({ qs, resumen });
    });
  }, []);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next = [...photos, ...Array.from(files).filter((f) => f.type.startsWith("image/")).map((file) => ({ file, preview: URL.createObjectURL(file) }))].slice(0, 10);
    setPhotos(next);
  };

  const canSubmit = !busy && localName.trim().length > 0 && (source === "photo" ? photos.length > 0 : source === "link" ? cartaUrl.trim().length > 3 : source === "none");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !source) return;
    setError(null);
    try {
      const photoUrls: string[] = [];
      for (let i = 0; i < (source === "photo" ? photos.length : 0); i++) {
        setBusy(`Subiendo foto ${i + 1} de ${photos.length}…`);
        const fd = new FormData();
        fd.append("file", photos[i].file);
        const r = await fetch("/api/ventas/upload", { method: "POST", body: fd });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "No se pudo subir la foto");
        photoUrls.push(d.url);
      }
      setBusy("Creando el local…");
      const r = await fetch("/api/ventas/leads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, localName, contactName, whatsapp: contactPhone, email: contactEmail, address: dir.texto.trim(), addressLat: dir.lat, addressLng: dir.lng, addressPlaceId: dir.placeId, commune: dir.comuna, cartaUrl, photoUrls, cotizacion: cotizacion?.qs }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo crear el local");
      router.push(d.needsProcessing ? `/ventas/${d.id}/armando` : `/ventas/${d.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  };

  const label: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "var(--ink-2)", marginBottom: 6, display: "block" };
  const opc: React.CSSProperties = { color: "var(--ink-3)", fontWeight: 500 };

  return (
    <form onSubmit={submit} style={{ maxWidth: 640, margin: "0 auto", display: "grid", gap: 20 }}>
      <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, letterSpacing: "-.02em" }}>Nuevo local</h1>
      {cotizacion && (
        <div className="ventas-card" style={{ padding: "12px 14px", background: "#FFFAEB", borderColor: "#F5E6C4", color: "#57534E", fontSize: 14, display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
          <span style={{ flex: "1 1 240px" }}><b>Desde la calculadora.</b> Se guardará como nota del local: {cotizacion.resumen.replace(/^Cotización: /, "")}</span>
          <span style={{ display: "flex", gap: 12 }}>
            <Link href={`/ventas/calculadora?${cotizacion.qs}`} style={{ color: "#9A4A06", fontWeight: 700 }}>Editar</Link>
            <button type="button" onClick={() => setCotizacion(null)} style={{ border: 0, background: "none", padding: 0, font: "inherit", color: "#78716C", textDecoration: "underline", cursor: "pointer" }}>Quitar</button>
          </span>
        </div>
      )}

      <div className="ventas-card" style={{ padding: 16, display: "grid", gap: 14 }}>
        <div>
          <label htmlFor="nl-nombre" style={label}>Nombre del local <span style={{ color: "#C2410C" }}>*</span></label>
          <input id="nl-nombre" className="ventas-input" placeholder="Ej: Caléndula" autoComplete="off" value={localName} onChange={(e) => setLocalName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="nl-dir" style={label}>Dirección <span style={opc}>(opcional)</span></label>
          <DireccionInput id="nl-dir" value={dir} onChange={setDir} inputClass="ventas-input" inputStyle={{ width: "100%", color: "var(--ink)" }} placeholder="Busca la calle y el número" />
        </div>
        {conContacto ? (
          <>
            <div>
              <label htmlFor="nl-dueno" style={label}>Nombre del dueño</label>
              <input id="nl-dueno" className="ventas-input" placeholder="Con quién hablaste" autoComplete="off" value={contactName} onChange={(e) => setContactName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="nl-tel" style={label}>Teléfono / WhatsApp</label>
              <input id="nl-tel" className="ventas-input" inputMode="tel" placeholder="9 1234 5678" autoComplete="off" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
            </div>
            <div>
              <label htmlFor="nl-correo" style={label}>Correo</label>
              <input id="nl-correo" className="ventas-input" type="email" inputMode="email" placeholder="dueno@milocal.cl" autoComplete="off" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setConContacto(true)} style={{ justifySelf: "start", display: "flex", alignItems: "center", gap: 8, border: 0, background: "none", padding: "2px 0", font: "inherit", fontSize: 14, fontWeight: 600, color: "var(--amber-ink)", cursor: "pointer", textAlign: "left" }}>
            <Ico d={<path d="M12 5v14M5 12h14" />} />
            <span>Agregar contacto del dueño <span style={opc}>(opcional)</span></span>
          </button>
        )}
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ ...label, marginBottom: 0 }}>¿Cómo viene la carta?</div>
        <div role="radiogroup" aria-label="¿Cómo viene la carta?" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4, background: "var(--sunk)", borderRadius: 14, padding: 4 }}>
          {SOURCES.map((s) => {
            const on = source === s.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => { setSource(s.id); setError(null); }} style={{
                border: 0, borderRadius: 11, padding: "10px 4px", minHeight: 60, font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
                background: on ? "#fff" : "transparent", color: on ? "#44403C" : "var(--ink-2)",
                boxShadow: on ? "0 1px 2px rgba(68,64,60,.12), 0 4px 10px -6px rgba(68,64,60,.25)" : "none",
              }}>
                <span style={{ color: on ? "var(--amber-ink)" : "inherit", display: "flex" }}><Ico d={ICONOS[s.id]} /></span>
                {s.title}
              </button>
            );
          })}
        </div>

        {source === "photo" && (
          <div className="ventas-card" style={{ padding: 16 }}>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="ventas-btn" onClick={() => cameraRef.current?.click()}><Ico d={ICONOS.photo} /> Tomar foto</button>
              <button type="button" className="ventas-btn ghost" onClick={() => galleryRef.current?.click()}>Elegir fotos</button>
            </div>
            {photos.length > 0 ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                {photos.map((p, i) => (
                  <div key={p.preview} style={{ position: "relative" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt={`Foto ${i + 1}`} style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />
                    <button type="button" aria-label="Quitar foto" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} style={{ position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: "50%", border: "none", background: "#57534E", color: "#fff", cursor: "pointer", fontSize: 12 }}>✕</button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "12px 0 0" }}>Una foto por página de la carta, hasta 10.</p>
            )}
          </div>
        )}

        {source === "link" && (
          <div className="ventas-card" style={{ padding: 16 }}>
            <label htmlFor="nl-link" style={label}>Link de la carta</label>
            <input id="nl-link" className="ventas-input" inputMode="url" autoComplete="off" placeholder="fudo.cl/milocal, instagram.com/milocal…" value={cartaUrl} onChange={(e) => setCartaUrl(e.target.value)} />
            <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "10px 0 0" }}>Leemos los platos, precios y fotos desde ese link.</p>
          </div>
        )}

        {source === "none" && (
          <div className="ventas-card" style={{ padding: 16 }}>
            <p style={{ fontSize: 14, color: "var(--ink-2)", margin: 0, lineHeight: 1.45 }}>Se arma con el local de ejemplo para mostrarle cómo quedaría. Su carta la puedes subir después desde el CRM.</p>
          </div>
        )}
      </div>

      {error && <p style={{ color: "#dc2626", fontSize: 14, margin: 0 }}>{error}</p>}
      <button className="ventas-btn" type="submit" disabled={!canSubmit} style={{ fontSize: 17, padding: "16px 24px" }}>
        {busy || (source === "photo" || source === "link" ? "Armar su local" : "Crear local")}
      </button>
    </form>
  );
}
