"use client";
/**
 * Buscador de locales para el admin (reemplaza al <select> «Todos los locales»).
 * Escribes parte del nombre y aparece la lista filtrada; «Todos los locales» siempre está arriba.
 * Teclado: ↑ ↓ para moverse, Enter para elegir, Esc para cerrar.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, Check } from "lucide-react";

type Local = { id: string; name: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function BuscadorLocal({ locales, value, onChange, font }: { locales: Local[]; value: string; onChange: (id: string) => void; font?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [act, setAct] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  const elegido = locales.find((l) => l.id === value) || null;
  const filtrados = useMemo(() => {
    const t = norm(q);
    const base = [...locales].sort((a, b) => a.name.localeCompare(b.name, "es"));
    return t ? base.filter((l) => norm(l.name).includes(t)) : base;
  }, [locales, q]);
  // Opciones visibles: «Todos» (solo sin búsqueda) + locales filtrados.
  const opciones: (Local | null)[] = q.trim() ? filtrados : [null, ...filtrados];

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) cerrar(); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  useEffect(() => { setAct(0); }, [q]);
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>(`[data-i="${act}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [act]);

  function abrir() { setAbierto(true); setQ(""); setAct(0); setTimeout(() => input.current?.focus(), 0); }
  function cerrar() { setAbierto(false); setQ(""); }
  function elegir(l: Local | null) { onChange(l ? l.id : ""); cerrar(); }

  function tecla(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setAct((a) => Math.min(a + 1, opciones.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAct((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (opciones.length) elegir(opciones[act] ?? null); }
    else if (e.key === "Escape") { e.preventDefault(); cerrar(); }
  }

  return (
    <div ref={caja} className="bl-caja" style={{ position: "relative", fontFamily: font }}>
      <style>{`
        .bl-caja{min-width:240px}
        .bl-cmp{display:flex;align-items:center;gap:8px;width:100%;height:36px;padding:0 10px 0 12px;background:var(--adm-select-bg);border:1px solid var(--adm-card-border);border-radius:10px;color:var(--adm-text);font-size:.8rem;cursor:text;box-sizing:border-box}
        .bl-cmp:focus-within{border-color:#FEAC01;box-shadow:0 0 0 3px rgba(254,172,1,.15)}
        .bl-cmp input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;padding:0}
        .bl-cmp input::placeholder{color:var(--adm-text3)}
        .bl-tx{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}
        .bl-x{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;border:0;background:transparent;color:var(--adm-text3);cursor:pointer;flex:none}
        .bl-x:hover{background:rgba(0,0,0,.05)}
        .bl-pop{position:absolute;top:calc(100% + 6px);left:0;right:0;min-width:260px;max-height:320px;overflow-y:auto;background:var(--adm-card,#fff);border:1px solid var(--adm-card-border);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.12);padding:6px;z-index:60}
        .bl-op{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:var(--adm-text);font:inherit;font-size:.82rem;text-align:left;cursor:pointer}
        .bl-op.act{background:#FFF4D6}
        .bl-op .bl-n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .bl-op.todos{font-weight:700}
        .bl-vacio{padding:12px 10px;font-size:.8rem;color:var(--adm-text3)}
        @media (max-width:640px){.bl-caja{flex:1;min-width:0}.bl-cmp{height:40px}}
      `}</style>
      <div className="bl-cmp" onClick={() => !abierto && abrir()}>
        <Search size={15} style={{ color: "var(--adm-text3)", flex: "none" }} />
        {abierto ? (
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={tecla} placeholder={elegido ? elegido.name : "Buscar local…"} aria-label="Buscar local" />
        ) : (
          <span className="bl-tx" style={{ fontWeight: elegido ? 600 : 400 }}>{elegido ? elegido.name : "Todos los locales"}</span>
        )}
        {elegido && !abierto && (
          <button type="button" className="bl-x" title="Ver todos los locales" onClick={(e) => { e.stopPropagation(); onChange(""); }}><X size={14} /></button>
        )}
      </div>
      {abierto && (
        <div className="bl-pop" ref={lista} role="listbox">
          {opciones.length === 0 && <div className="bl-vacio">No hay locales con «{q}»</div>}
          {opciones.map((l, i) => {
            const sel = l ? l.id === value : !value;
            return (
              <button type="button" key={l ? l.id : "__todos"} data-i={i} className={`bl-op${i === act ? " act" : ""}${l ? "" : " todos"}`}
                onMouseEnter={() => setAct(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(l)}>
                <span className="bl-n">{l ? l.name : "Todos los locales"}</span>
                {sel && <Check size={14} style={{ color: "#C98500", flex: "none" }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
