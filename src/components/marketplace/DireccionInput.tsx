"use client";
// Dirección con autocompletar de Google Maps (dueño, dic 2026): mientras se escribe sugiere direcciones de Chile y, al
// elegir una, trae latitud, longitud y comuna. La búsqueda pasa por /api/geo/search y /api/geo/place (la llave de Google
// queda en el servidor). Lo usan el formulario de /marketplace y la ficha del local en el CRM de /ventas.
import { useEffect, useRef, useState } from "react";

export type Direccion = { texto: string; lat: number | null; lng: number | null; comuna: string; placeId: string };
export const DIR_VACIA: Direccion = { texto: "", lat: null, lng: null, comuna: "", placeId: "" };

type Sug = { place_id: string | number; display_name: string; lat?: string; lon?: string; address?: Record<string, string> };

const sinPais = (s: string) => s.replace(/,\s*Chile$/i, "");
const partes = (s: string) => { const t = sinPais(s); const i = t.indexOf(","); return i < 0 ? [t, ""] : [t.slice(0, i), t.slice(i + 1).trim()]; };

const Pin = ({ s = 16, c = "currentColor" }: { s?: number; c?: string }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
  </svg>
);
const Check = ({ s = 14 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

export default function DireccionInput({ value, onChange, id, inputClass, inputStyle, placeholder = "Ej: Seminario 118, Providencia", autoFocus, pedir = 0 }: {
  value: Direccion;
  onChange: (d: Direccion) => void;
  id?: string;
  inputClass?: string;
  inputStyle?: React.CSSProperties;
  placeholder?: string;
  autoFocus?: boolean;
  /** Al cambiar (contador), enfoca el campo y vuelve a abrir la lista: «elige tu dirección de la lista». */
  pedir?: number;
}) {
  const [res, setRes] = useState<Sug[]>([]);
  const [open, setOpen] = useState(false);
  const [act, setAct] = useState(-1);
  const [buscando, setBuscando] = useState(false);
  const [ubicando, setUbicando] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tCierre = useRef<ReturnType<typeof setTimeout> | null>(null); // cierre de la lista al salir del campo
  const seq = useRef(0);
  const inRef = useRef<HTMLInputElement | null>(null);
  const subido = useRef(false);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (tCierre.current) clearTimeout(tCierre.current); }, []);
  useEffect(() => {
    if (!pedir) return;
    if (tCierre.current) clearTimeout(tCierre.current);
    inRef.current?.focus();
    if (res.length && value.lat == null) { setAct(0); setOpen(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedir]);

  const cambiar = (t: string) => {
    // Si se vuelve a escribir, la ubicación anterior ya no corresponde.
    onChange({ ...DIR_VACIA, texto: t });
    if (timer.current) clearTimeout(timer.current);
    const q = t.trim();
    if (q.length < 3) { seq.current++; setRes([]); setOpen(false); setBuscando(false); return; }
    timer.current = setTimeout(async () => {
      const n = ++seq.current;
      setBuscando(true);
      try {
        const d = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`).then((r) => r.json());
        if (n !== seq.current) return;
        const lista = (Array.isArray(d) ? d : []).slice(0, 5) as Sug[];
        setRes(lista); setAct(lista.length ? 0 : -1); setOpen(true);
      } catch {
        if (n === seq.current) { setRes([]); setOpen(false); }
      } finally {
        if (n === seq.current) setBuscando(false);
      }
    }, 260);
  };

  const elegir = async (s: Sug) => {
    seq.current++;
    setOpen(false); setRes([]); setBuscando(false);
    const base: Direccion = { ...DIR_VACIA, texto: sinPais(s.display_name), placeId: String(s.place_id) };
    onChange(base);
    setUbicando(true);
    try {
      if (s.lat && s.lat !== "0") {
        const a = s.address || {};
        onChange({ ...base, lat: Number(s.lat), lng: Number(s.lon), comuna: a.city || a.town || a.suburb || a.village || "" });
        return;
      }
      const d = await fetch(`/api/geo/place?place_id=${encodeURIComponent(String(s.place_id))}`).then((r) => r.json());
      if (d && d.lat) onChange({ ...base, texto: sinPais(d.display_name || s.display_name), lat: Number(d.lat), lng: Number(d.lon), comuna: d.address?.city || d.address?.suburb || "" });
    } catch { /* queda el texto sin ubicación */ } finally {
      setUbicando(false);
    }
  };

  // En el celular, al abrir la lista se sube el campo para que el teclado no tape las sugerencias.
  useEffect(() => {
    if (!open || !res.length || subido.current || !inRef.current || window.innerWidth > 700) return;
    subido.current = true;
    const y = inRef.current.getBoundingClientRect().top + window.scrollY - 90;
    if (Math.abs(window.scrollY - y) > 40) window.scrollTo({ top: y, behavior: "smooth" });
  }, [open, res.length]);

  const tecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !res.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setAct((i) => (i + 1) % res.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAct((i) => (i <= 0 ? res.length - 1 : i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); elegir(res[act >= 0 ? act : 0]); }
    else if (e.key === "Escape") setOpen(false);
  };

  const ok = value.lat != null && value.lng != null;
  const google = res.some((s) => typeof s.place_id === "string" && !/^\d+$/.test(s.place_id));
  const lid = id ? `${id}-lista` : undefined;
  return (
    <div style={{ position: "relative", display: "grid", gap: 6 }}>
      <div style={{ position: "relative" }}>
        <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", display: "flex", color: ok ? "#15803D" : "#A8A29E", pointerEvents: "none" }}><Pin s={18} /></span>
        <input
          ref={inRef} id={id} className={inputClass} value={value.texto} placeholder={placeholder} autoFocus={autoFocus}
          onChange={(e) => cambiar(e.target.value)} onKeyDown={tecla}
          onFocus={() => { if (tCierre.current) clearTimeout(tCierre.current); if (res.length && !ok) setOpen(true); }}
          onBlur={() => { if (tCierre.current) clearTimeout(tCierre.current); tCierre.current = setTimeout(() => setOpen(false), 160); }}
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
          role="combobox" aria-autocomplete="list" aria-expanded={open && res.length > 0} aria-controls={lid}
          aria-activedescendant={open && act >= 0 && lid ? `${lid}-${act}` : undefined}
          style={{ ...inputStyle, paddingLeft: 42, paddingRight: buscando || ubicando ? 40 : undefined }}
        />
        {buscando || ubicando ? <span aria-hidden="true" style={{ position: "absolute", right: 14, top: "50%", width: 16, height: 16, marginTop: -8, borderRadius: "50%", border: "2px solid #F7DD9A", borderTopColor: "#FEAC01", animation: "dirgira .7s linear infinite" }} /> : null}
        <style>{"@keyframes dirgira{to{transform:rotate(360deg)}}"}</style>
      </div>

      {open && res.length ? (
        <div id={lid} role="listbox" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 40, background: "#fff", border: "1px solid #E7E5E4", borderRadius: 14, boxShadow: "0 14px 36px rgba(28,25,23,.16)", padding: 6, textAlign: "left" }}>
          {res.map((s, i) => {
            const [a, b] = partes(s.display_name);
            return (
              <button
                key={String(s.place_id) + i} id={lid ? `${lid}-${i}` : undefined} type="button" role="option" aria-selected={i === act}
                onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setAct(i)} onClick={() => elegir(s)}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 10px", border: 0, borderRadius: 10, background: i === act ? "#FFF8E6" : "transparent", cursor: "pointer", textAlign: "left", font: "inherit", color: "#57534E" }}
              >
                <span style={{ width: 30, height: 30, borderRadius: "50%", background: i === act ? "#FFF4D6" : "#F5F4F1", color: i === act ? "#A86E00" : "#78716C", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Pin s={15} /></span>
                <span style={{ minWidth: 0, display: "grid", gap: 1 }}>
                  <b style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a}</b>
                  {b ? <small style={{ fontSize: 12.5, fontWeight: 500, color: "#78716C", lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b}</small> : null}
                </span>
              </button>
            );
          })}
          {google ? <div style={{ fontSize: 10.5, color: "#A8A29E", textAlign: "right", padding: "4px 8px 2px", fontWeight: 500 }}>powered by Google</div> : null}
        </div>
      ) : null}

      {ok ? (
        <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#15803D" }}>
          <Check s={13} />Ubicada en el mapa{value.comuna ? ` · ${value.comuna}` : ""}
        </span>
      ) : ubicando ? (
        <span style={{ fontSize: 12.5, fontWeight: 500, color: "#78716C" }}>Ubicando en el mapa…</span>
      ) : value.texto.trim().length >= 3 && !open && !buscando && res.length ? (
        <span style={{ fontSize: 12.5, fontWeight: 600, color: "#A86E00" }}>Elige tu dirección de la lista para ubicarla en el mapa.</span>
      ) : null}
    </div>
  );
}
