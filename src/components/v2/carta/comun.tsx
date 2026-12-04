"use client";
// Piezas compartidas de Mi carta › Modificadores, Ofertas y Multi-carta (004 · prototipo v53).
// Misma estructura que HorariosEspeciales.tsx: dirección con pushState/popstate, panel lateral del kit,
// confirmación propia (no window.confirm) y un buscador de categorías/productos dentro del panel.
import { useCallback, useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS as DndCss } from "@dnd-kit/utilities";
import { Btn, fmt } from "@/components/v2/ui";

export type CartaCat = { id: string; name: string };
export type CartaProd = { id: string; name: string; price: number; categoryId: string; foto: string | null };

/** Cambia parámetros de la dirección sin recargar. push=true deja una entrada para «Atrás». */
export function irA(params: Record<string, string | null>, push = false) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
}

/** Lee la dirección al cargar y cada vez que el usuario va Atrás/Adelante. */
export function useUrl() {
  const [sp, setSp] = useState<URLSearchParams | null>(null);
  const leer = useCallback(() => setSp(new URLSearchParams(window.location.search)), []);
  useEffect(() => { leer(); window.addEventListener("popstate", leer); return () => window.removeEventListener("popstate", leer); }, [leer]);
  const set = useCallback((p: Record<string, string | null>, push = false) => { irA(p, push); leer(); }, [leer]);
  return { sp, set };
}

/** Categorías y productos de la carta (lista liviana que ya usa Mi carta › Productos). */
export function useCarta(rid: string | null) {
  const [cats, setCats] = useState<CartaCat[]>([]);
  const [prods, setProds] = useState<CartaProd[]>([]);
  useEffect(() => {
    if (!rid) return;
    fetch(`/api/panel/carta?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      setCats((d.categorias || []).map((c: CartaCat) => ({ id: c.id, name: c.name })));
      setProds((d.productos || []).map((p: CartaProd) => ({ id: p.id, name: p.name, price: p.price, categoryId: p.categoryId, foto: p.foto })));
    }).catch(() => {});
  }, [rid]);
  return { cats, prods };
}

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Buscador dentro del panel: elige una categoría o un producto. */
export function Buscador({ cats, prods, sinCats, quitar, onCat, onProd, onCerrar, placeholder }: {
  cats: CartaCat[]; prods: CartaProd[]; sinCats?: boolean; quitar: Set<string>;
  onCat?: (c: CartaCat) => void; onProd: (p: CartaProd) => void; onCerrar: () => void; placeholder: string;
}) {
  const [q, setQ] = useState("");
  const t = norm(q);
  const oc = sinCats ? [] : cats.filter((c) => !quitar.has(c.id) && norm(c.name).includes(t));
  const op = prods.filter((p) => !quitar.has(p.id) && norm(p.name).includes(t)).slice(0, 40);
  const n = (id: string) => prods.filter((p) => p.categoryId === id).length;
  return (
    <div className="mc-pick">
      <div className="mc-srch"><Search /><input autoFocus value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} /><button type="button" aria-label="Cerrar" onClick={onCerrar}><X /></button></div>
      <div className="mc-ops">
        {oc.map((c) => <button key={c.id} type="button" onClick={() => onCat?.(c)}><b>{c.name}</b><small>Categoría · {n(c.id)} producto{n(c.id) === 1 ? "" : "s"}</small></button>)}
        {op.map((p) => <button key={p.id} type="button" onClick={() => onProd(p)}><b>{p.name}</b><small>{fmt(p.price)}</small></button>)}
        {!oc.length && !op.length && <p className="mc-mut">No hay coincidencias.</p>}
      </div>
    </div>
  );
}

/** Confirmación chica sobre el panel (como en Horarios especiales). */
export function Confirmar({ titulo, texto, si, onSi, onNo, peligro = true }: { titulo: string; texto: string; si: string; onSi: () => void; onNo: () => void; peligro?: boolean }) {
  return (
    <div className="mc-mod" onMouseDown={(e) => { if (e.target === e.currentTarget) onNo(); }}>
      <div className="mc-modb" role="dialog" aria-modal="true"><h3>{titulo}</h3><p>{texto}</p>
        <div className="mc-row" style={{ justifyContent: "flex-end" }}><Btn onClick={onNo}>Cancelar</Btn><Btn kind={peligro ? "danger" : "pri"} onClick={onSi}>{si}</Btn></div></div>
    </div>
  );
}

/** Fila que se puede arrastrar (dnd-kit); el hijo pone el asa donde quiere. */
export function Arrastrable({ id, children }: { id: string; children: (asa: Record<string, unknown>) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <div ref={setNodeRef} style={{ transform: DndCss.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1, position: "relative", zIndex: isDragging ? 5 : "auto" }}>{children({ ...attributes, ...listeners })}</div>;
}

export async function subirImagen(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Usa una imagen JPG, PNG o WebP");
  if (file.size > 10 * 1024 * 1024) throw new Error("La imagen pesa más de 10 MB");
  const fd = new FormData(); fd.append("file", file); fd.append("folder", "general");
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.url) throw new Error(d.error || "No se pudo subir la imagen");
  return d.url as string;
}

export const DIAS: [number, string][] = [[1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"]];
/** Días 0=Dom … 6=Sáb (convención de daysOfWeek). */
export function diasTxt(d: number[]) {
  const s = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const k = s.map((x) => (x + 6) % 7).join(",");
  if (s.length === 7 || s.length === 0) return "Todos los días";
  if (k === "0,1,2,3,4") return "Lun a vie";
  if (k === "5,6") return "Sáb y dom";
  return s.map((x) => DIAS.find((y) => y[0] === x)![1]).join(", ");
}

/** Estilos compartidos (prefijo mc-). */
export function EstilosComun() {
  return <style>{`
    .mc-hd{display:flex;align-items:flex-end;gap:16px;margin-bottom:16px}.mc-hd h1{margin:0 0 4px}.mc-hd .q-lead{margin:0}.mc-hd-a{display:flex;gap:8px;flex:none}
    .mc-mut{color:var(--ink3);font-size:13.5px;padding:14px;margin:0}
    .mc-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .mc-opt{font:500 11px var(--mono);color:var(--ink3);margin-left:4px}
    .mc-pick{border:1px solid var(--line);border-radius:12px;margin-top:10px;overflow:hidden;background:#fff}
    .mc-srch{display:flex;align-items:center;gap:8px;padding:0 10px;border-bottom:1px solid var(--line)}.mc-srch svg{width:15px;height:15px;color:var(--ink3)}
    .q .mc-srch input{border:0!important;box-shadow:none!important;padding:9px 0;margin:0;flex:1;font:inherit;font-size:14px;outline:none;background:none}
    .q .mc-srch button{padding:4px;color:var(--ink3)}
    .mc-ops{max-height:240px;overflow:auto}
    .q .mc-ops button{display:flex;justify-content:space-between;gap:10px;width:100%;padding:9px 12px;border-top:1px solid #F3F1EC;font-size:13.5px;text-align:left;color:var(--ink)}
    .q .mc-ops button:first-child{border-top:0}.q .mc-ops button:hover{background:#FAF9F7}.mc-ops small{color:var(--ink3);white-space:nowrap}
    .mc-it{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-bottom:1px dashed #E7E5E0;font-size:13.5px;color:var(--ink3)}.mc-it b{color:var(--ink)}
    .q .mc-lnk{padding:0;color:var(--ink2);font-size:13px}.q .mc-lnk:hover{color:var(--ink)}
    .mc-dias{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
    .q .mc-dias button{padding:6px 12px;border-radius:999px;border:1px solid var(--pline);background:#fff;font-size:13px;font-weight:600;color:var(--ink2)}
    .q .mc-dias button.is-on{background:#FFF7E6;border-color:#F5C27A;color:#B45309}
    .mc-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;background:#F1EFEA;border-radius:10px;padding:3px;gap:2px}
    .q .mc-seg button{padding:8px 6px;border-radius:8px;font-size:13.5px;font-weight:600;color:var(--ink2)}
    .q .mc-seg button.is-on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
    .mc-mod{position:fixed;inset:0;z-index:180;background:rgba(28,25,23,.4);display:grid;place-items:center;padding:16px}
    .mc-modb{background:#fff;border-radius:16px;max-width:420px;width:100%;padding:20px}.mc-modb h3{margin:0 0 8px;font-size:17px}.mc-modb p{margin:0 0 14px;color:var(--ink2);font-size:14px;line-height:1.5}
    .mc-asa{color:#B9B5AC;cursor:grab;touch-action:none;display:grid;place-items:center;width:18px;flex:none;user-select:none}.mc-asa svg{width:15px;height:15px}
    .mc-ok{background:#ECFDF3;color:#15803D;border-radius:10px;padding:10px 12px;font-size:13.5px}
    .mc-aviso{background:#FDF3E1;color:#9A5200;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.5}
    .mc-aviso a{color:#9A5200;font-weight:700;white-space:nowrap}
    .mc-swr{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #F3F1EC;font-size:14px}
    @media(max-width:760px){.mc-hd{flex-direction:column;align-items:stretch}.mc-hd-a{justify-content:flex-start}}
  `}</style>;
}
