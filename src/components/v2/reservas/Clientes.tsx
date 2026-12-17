"use client";
// Reservas › Clientes (dic 2026): todos los que reservaron (o se importaron desde resOS u otra planilla), con sus
// visitas, no-shows y notas del local. Se busca, se ordena, se descarga en CSV y se importa una planilla.
import { useCallback, useEffect, useRef, useState } from "react";
import { Btn, Empty, Field, Girando, PageHead, Panel, Seg, Stats, Toast, V2Styles } from "@/components/v2/ui";
import { api, Chip, fCorta, RS_CSS, useRid, waLink } from "./base";

type Cliente = { clave: string; nombre: string; email: string; telefono: string; notas: string; etiquetas: string[]; marketing: boolean; visitas: number; noShows: number; canceladas: number; reservas: number; ultima: string | null; proxima: string | null; personas: number };
type Datos = { total: number; pagina: number; cifras: { clientes: number; recurrentes: number; conCorreo: number; noShows: number }; clientes: Cliente[] };
type Resultado = { leidas: number; guardadas: number; repetidas: number; malas: number; ejemplosMalos: string[] };

/** Lee un CSV (comillas, saltos de línea dentro de comillas, separador «,» o «;»). */
function leerCsv(txt: string): Record<string, string>[] {
  const t = txt.replace(/^\uFEFF/, "");
  const primera = t.split(/\r?\n/, 1)[0] || "";
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ";" : primera.includes("\t") && !primera.includes(",") ? "\t" : ",";
  const filas: string[][] = [];
  let fila: string[] = [], campo = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else q = false; }
      else campo += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { fila.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo); campo = "";
      if (fila.some((c) => c.trim())) filas.push(fila);
      fila = [];
    } else campo += ch;
  }
  fila.push(campo);
  if (fila.some((c) => c.trim())) filas.push(fila);
  if (filas.length < 2) return [];
  const cab = filas[0].map((c) => c.trim());
  return filas.slice(1).map((f) => Object.fromEntries(cab.map((c, i) => [c || `col${i}`, (f[i] ?? "").trim()])));
}

function Importar({ rid, onListo, onCerrar }: { rid: string; onListo: () => void; onCerrar: () => void }) {
  const [tipo, setTipo] = useState<"reservas" | "clientes">("reservas");
  const [filas, setFilas] = useState<Record<string, string>[] | null>(null);
  const [archivo, setArchivo] = useState("");
  const [err, setErr] = useState("");
  const [avance, setAvance] = useState<number | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const elegir = async (f: File | undefined) => {
    setErr(""); setRes(null); setFilas(null);
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) { setErr("El archivo es muy grande (máximo 25 MB)."); return; }
    const txt = await f.text();
    let out: Record<string, string>[] = [];
    if (/\.json$/i.test(f.name)) {
      try { const j = JSON.parse(txt); out = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : []; } catch { /* abajo */ }
    } else out = leerCsv(txt);
    if (!out.length) { setErr("No encontramos filas. Sube la planilla en CSV (en Excel: Guardar como › CSV)."); return; }
    setArchivo(f.name); setFilas(out);
  };

  const subir = async () => {
    if (!filas) return;
    setErr(""); setAvance(0);
    const total: Resultado = { leidas: 0, guardadas: 0, repetidas: 0, malas: 0, ejemplosMalos: [] };
    try {
      for (let i = 0; i < filas.length; i += 500) {
        const r = await api<Resultado>("/api/panel/reservas/importar", { method: "POST", json: { restaurantId: rid, tipo, filas: filas.slice(i, i + 500) } });
        total.leidas += r.leidas; total.guardadas += r.guardadas; total.repetidas += r.repetidas; total.malas += r.malas;
        total.ejemplosMalos = [...total.ejemplosMalos, ...r.ejemplosMalos].slice(0, 5);
        setAvance(Math.min(filas.length, i + 500));
      }
      setRes(total); onListo();
    } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo importar."); }
    setAvance(null);
  };

  const columnas = filas ? Object.keys(filas[0]).slice(0, 8) : [];
  return (
    <Panel open onClose={onCerrar} title="Importar planilla" lead="Trae tus reservas y clientes desde resOS u otro sistema."
      footer={res ? <Btn kind="pri" onClick={onCerrar}>Listo</Btn> : <><Btn onClick={onCerrar}>Cancelar</Btn><Btn kind="pri" disabled={!filas || avance !== null} onClick={subir}>{avance !== null ? `Importando ${avance} de ${filas?.length}…` : filas ? `Importar ${filas.length} filas` : "Importar"}</Btn></>}>
      {res ? (
        <div className="rc-res">
          <b>{res.guardadas} {tipo === "reservas" ? "reservas" : "clientes"} importados</b>
          <p>{res.leidas} filas leídas{res.repetidas ? ` · ${res.repetidas} ya estaban (no se duplican)` : ""}{res.malas ? ` · ${res.malas} sin datos suficientes` : ""}.</p>
          {res.ejemplosMalos.length > 0 && <small>Ejemplos que no se pudieron leer: {res.ejemplosMalos.join(" · ")}</small>}
        </div>
      ) : (
        <>
          <Field label="¿Qué vas a importar?">
            <Seg value={tipo} onChange={setTipo} options={[["reservas", "Reservas"], ["clientes", "Clientes"]]} />
          </Field>
          <div className="rc-guia">
            {tipo === "reservas"
              ? <>En resOS: <b>Reservas › Exportar</b> y elige el rango de fechas. Las pasadas cuentan como visitas en la ficha de cada cliente y las futuras aparecen en tu calendario (sin enviar correos).</>
              : <>En resOS: <b>Clientes › Exportar</b>. Se guardan nombre, correo, teléfono y notas; si un cliente ya existe, solo se completan los datos que faltan.</>}
            {" "}Sirve cualquier CSV con columnas como nombre, correo, teléfono{tipo === "reservas" ? ", fecha, hora y personas" : ""}.
          </div>
          <input ref={input} type="file" accept=".csv,.txt,.json,text/csv" hidden onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="rc-drop" onClick={() => input.current?.click()}>
            {archivo ? <><b>{archivo}</b><span>{filas?.length} filas · toca para cambiar</span></> : <><b>Elegir archivo CSV</b><span>Desde tu computador o celular</span></>}
          </button>
          {filas && <p className="rs-muted" style={{ fontSize: 12.5, marginTop: 8, overflowWrap: "anywhere" }}>Columnas: {columnas.join(", ")}{Object.keys(filas[0]).length > 8 ? "…" : ""}</p>}
        </>
      )}
      {err && <div className="rs-err" style={{ marginTop: 10 }}>{err}</div>}
    </Panel>
  );
}

function Detalle({ rid, c, onCerrar, onGuardado }: { rid: string; c: Cliente; onCerrar: () => void; onGuardado: (c: Cliente) => void }) {
  const [notas, setNotas] = useState(c.notas);
  const [etq, setEtq] = useState(c.etiquetas.join(", "));
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState("");
  const wa = c.telefono ? waLink(c.telefono) : null;
  const guardar = async () => {
    setGuardando(true); setErr("");
    const etiquetas = etq.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
    try {
      await api("/api/panel/reservas/clientes", { method: "PATCH", json: { restaurantId: rid, clave: c.clave, notas, etiquetas } });
      onGuardado({ ...c, notas, etiquetas });
    } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo guardar."); setGuardando(false); }
  };
  return (
    <Panel open onClose={onCerrar} title={c.nombre || "Sin nombre"} lead={[c.email, c.telefono].filter(Boolean).join(" · ") || undefined}
      footer={<><Btn onClick={onCerrar}>Cerrar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></>}>
      <div className="rs-g3 rc-num">
        <div><b>{c.visitas}</b><small>Visitas</small></div>
        <div><b className={c.noShows ? "q-dn" : ""}>{c.noShows}</b><small>No llegó</small></div>
        <div><b>{c.canceladas}</b><small>Canceló</small></div>
      </div>
      <div className="rc-datos">
        {c.ultima && <div><span>Última visita</span><b>{fCorta(c.ultima)}</b></div>}
        {c.proxima && <div><span>Próxima reserva</span><b>{fCorta(c.proxima)}</b></div>}
        {c.personas > 0 && <div><span>Suele venir con</span><b>{c.personas} {c.personas === 1 ? "persona" : "personas"}</b></div>}
        <div><span>Novedades por correo</span><b>{c.marketing ? "Acepta" : "No"}</b></div>
      </div>
      {(c.telefono || c.email) && (
        <div className="rc-cont">
          {c.telefono && <a className="q-btn q-ghost" href={`tel:${c.telefono}`}>Llamar</a>}
          {wa && <a className="q-btn q-ghost" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {c.email && <a className="q-btn q-ghost" href={`mailto:${c.email}`}>Correo</a>}
        </div>
      )}
      <Field label="Notas del local" opt hint="Solo las ve tu equipo. Aparecen cuando vuelve a reservar.">
        <textarea className="rs-in" rows={4} maxLength={1000} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: alérgico al maní, prefiere terraza" />
      </Field>
      <Field label="Etiquetas" opt hint="Separadas por coma. Ej.: VIP, cumpleaños, vegano">
        <input className="rs-in" value={etq} maxLength={300} onChange={(e) => setEtq(e.target.value)} />
      </Field>
      {err && <div className="rs-err">{err}</div>}
    </Panel>
  );
}

export default function Clientes() {
  const rid = useRid();
  const [d, setD] = useState<Datos | null>(null);
  const [q, setQ] = useState("");
  const [qq, setQq] = useState("");
  const [orden, setOrden] = useState<"ultima" | "visitas" | "nombre">("ultima");
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState("");
  const [abierto, setAbierto] = useState<Cliente | null>(null);
  const [importar, setImportar] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2500); return () => clearTimeout(t); }, [toast]);

  useEffect(() => { const t = setTimeout(() => { setQq(q.trim()); setPagina(1); }, 300); return () => clearTimeout(t); }, [q]);

  const cargar = useCallback(async () => {
    if (!rid) return;
    setCargando(true); setErr("");
    try { setD(await api<Datos>(`/api/panel/reservas/clientes?restaurantId=${rid}&q=${encodeURIComponent(qq)}&orden=${orden}&pagina=${pagina}`)); }
    catch { setErr("No se pudieron cargar los clientes."); }
    setCargando(false);
  }, [rid, qq, orden, pagina]);
  useEffect(() => { void cargar(); }, [cargar]);

  const paginas = d ? Math.max(1, Math.ceil(d.total / 50)) : 1;
  const csvHref = rid ? `/api/panel/reservas/clientes?restaurantId=${rid}&formato=csv&orden=${orden}&q=${encodeURIComponent(qq)}` : "#";

  return (
    <div className="q rc">
      <V2Styles /><style>{RS_CSS + CSS}</style>
      <PageHead title="Clientes" lead="Todos los que han reservado, con sus visitas y lo que tu equipo sabe de ellos."
        actions={<><a className="q-btn q-ghost" href={csvHref}>Descargar</a><Btn kind="pri" onClick={() => setImportar(true)}>Importar</Btn></>} />
      {d && (
        <Stats items={[
          { label: "Clientes", value: d.cifras.clientes },
          { label: "Volvieron 2 o más veces", value: d.cifras.recurrentes, tone: d.cifras.recurrentes ? "up" : undefined },
          { label: "Con correo", value: d.cifras.conCorreo },
          { label: "No llegaron", value: d.cifras.noShows, sub: "reservas en total", tone: d.cifras.noShows ? "warn" : undefined },
        ]} />
      )}
      <div className="rc-bar">
        <input className="rs-in" type="search" placeholder="Buscar por nombre, correo o teléfono" value={q} onChange={(e) => setQ(e.target.value)} />
        <Seg value={orden} onChange={(v) => { setOrden(v); setPagina(1); }} options={[["ultima", "Recientes"], ["visitas", "Más visitas"], ["nombre", "A-Z"]]} />
      </div>
      {err && <div className="q-err">{err}</div>}
      {!d && !err && <Girando />}
      {d && !d.clientes.length && (
        qq ? <Empty title="Nadie con ese nombre" text="Prueba con el correo o el teléfono." />
          : <Empty title="Aún no hay clientes" text="Aparecen solos con cada reserva. Si venías de resOS, importa tu planilla para no partir de cero." action={<Btn kind="pri" onClick={() => setImportar(true)}>Importar planilla</Btn>} />
      )}
      {d && d.clientes.length > 0 && (
        <div className={`q-box rc-lista${cargando ? " cargando" : ""}`}>
          {d.clientes.map((c) => (
            <button key={c.clave} className="rc-fila" onClick={() => setAbierto(c)}>
              <span className="rc-av">{(c.nombre || "?").trim().charAt(0).toUpperCase()}</span>
              <span className="rc-main">
                <b>{c.nombre || "Sin nombre"}</b>
                <small>{[c.email, c.telefono].filter(Boolean).join(" · ") || "Sin contacto"}</small>
                {(c.etiquetas.length > 0 || c.notas) && <span className="rc-etq">{c.etiquetas.slice(0, 3).map((e) => <Chip key={e}>{e}</Chip>)}{c.notas && <em>{c.notas}</em>}</span>}
              </span>
              <span className="rc-der">
                <b>{c.visitas} {c.visitas === 1 ? "visita" : "visitas"}</b>
                <small>{c.proxima ? `Viene el ${fCorta(c.proxima)}` : c.ultima ? `Última: ${fCorta(c.ultima)}` : `${c.reservas} ${c.reservas === 1 ? "reserva" : "reservas"}`}</small>
                {c.noShows > 0 && <Chip tono="dn">{c.noShows} no llegó</Chip>}
              </span>
            </button>
          ))}
        </div>
      )}
      {d && paginas > 1 && (
        <div className="rc-pag">
          <Btn disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</Btn>
          <span>Página {pagina} de {paginas}</span>
          <Btn disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</Btn>
        </div>
      )}
      {abierto && rid && <Detalle key={abierto.clave} rid={rid} c={abierto} onCerrar={() => setAbierto(null)} onGuardado={(c) => { setAbierto(null); setToast("Cliente guardado"); setD((x) => x && { ...x, clientes: x.clientes.map((y) => (y.clave === c.clave ? c : y)) }); }} />}
      {importar && rid && <Importar rid={rid} onCerrar={() => setImportar(false)} onListo={() => void cargar()} />}
      <Toast text={toast || null} />
    </div>
  );
}

const CSS = `
.rc a.q-btn{text-decoration:none}
.rc-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px}
.rc-bar .rs-in{flex:1 1 240px;min-width:0}
.rc-lista.cargando{opacity:.6}
.rc-fila{display:flex;gap:12px;align-items:center;width:100%;text-align:left;background:none;border:0;border-top:1px solid #F3F1EC;padding:12px 16px;cursor:pointer;font:inherit;color:inherit}
.rc-fila:first-child{border-top:0}
.rc-fila:hover{background:#FCFBF8}
.rc-av{flex:0 0 36px;height:36px;border-radius:50%;background:#FFF4D6;color:#A86E00;display:grid;place-items:center;font-weight:700}
.rc-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rc-main b{font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rc-main small{color:var(--ink3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rc-etq{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:3px;min-width:0}
.rc-etq em{font-style:normal;font-size:12px;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.rc-der{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:3px;text-align:right}
.rc-der b{font-size:13.5px;font-weight:650;white-space:nowrap}
.rc-der small{font-size:12px;color:var(--ink3);white-space:nowrap}
.rc-pag{display:flex;justify-content:center;align-items:center;gap:12px;margin:14px 0;font-size:13px;color:var(--ink2)}
.rc-num{text-align:center;margin-bottom:14px;grid-template-columns:repeat(3,minmax(0,1fr))!important}
.rc-num div{border:1px solid var(--line);border-radius:12px;padding:10px 6px}
.rc-num b{display:block;font-size:20px;font-weight:700}
.rc-num small{font-size:12px;color:var(--ink3)}
.rc-datos{display:grid;gap:6px;margin-bottom:14px;font-size:13.5px}
.rc-datos div{display:flex;justify-content:space-between;gap:10px}
.rc-datos span{color:var(--ink3)}
.rc-cont{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}
.rc-guia{font-size:13.5px;line-height:1.5;color:var(--ink2);background:#FAFAF8;border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:4px 0 12px}
.rc-drop{display:flex;flex-direction:column;align-items:center;gap:4px;width:100%;border:1.5px dashed #D6D3D1;border-radius:14px;background:#fff;padding:22px 14px;cursor:pointer;font:inherit;color:inherit}
.rc-drop:hover{border-color:#F7DD9A;background:#FFFDF6}
.rc-drop b{font-weight:650;overflow-wrap:anywhere;text-align:center}
.rc-drop span{font-size:12.5px;color:var(--ink3)}
.rc-res b{display:block;font-size:18px;margin-bottom:6px}
.rc-res p{margin:0 0 8px;color:var(--ink2);font-size:14px}
.rc-res small{color:var(--ink3);overflow-wrap:anywhere}
@media (max-width:640px){.rc-fila{padding:12px}.rc-der small{display:none}.q-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
`;
