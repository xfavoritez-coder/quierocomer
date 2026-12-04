"use client";
// Roles y permisos v2 (004). Por ahora es de consulta: muestra el catálogo completo
// y los permisos sugeridos de cada rol. Editar, crear roles y revisar cada permiso
// en las APIs necesita tablas nuevas (ver 005), así que no se ofrece un botón que no hace nada.
// Dirección: ?rol=cajero&buscar=descuento&ver=activados|delicados

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, ChevronDown, Check } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, V2Styles, initials } from "@/components/v2/ui";
import { ROL, rolDe, type RolId } from "@/components/v2/usuarios/roles";
import { SECTORES, SUGERIDOS, DELICADOS, TOTAL, conteo } from "./catalogo";

type Persona = { name: string; email: string; role: "ADMIN" | "VIEWER"; menuSections: string[] | null; posSections: string[] | null; isGarzon: boolean };
const ORDEN: RolId[] = ["duena", "admin", "cajero", "garzon", "cocina", "visor"];
const COL = ["Ver", "Editar", "Eliminar"];

function irA(params: Record<string, string | null>) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
  window.history.replaceState(null, "", u.pathname + u.search);
}

export default function Roles() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const [rol, setRol] = useState<RolId>("cajero");
  const [buscar, setBuscar] = useState("");
  const [ver, setVer] = useState<"todos" | "activados" | "delicados">("todos");
  const [gente, setGente] = useState<Record<string, string[]>>({});
  const [plegados, setPlegados] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get("rol") as RolId | null; if (r && ROL[r]) setRol(r);
    setBuscar(q.get("buscar") || ""); const v = q.get("ver"); if (v === "activados" || v === "delicados") setVer(v);
  }, []);
  const cargar = useCallback(async () => {
    if (!rid) return;
    const r = await fetch(`/api/panel/equipo?restaurantId=${rid}`).catch(() => null);
    if (!r?.ok) return;
    const d: { dueno: { name: string } | null; personas: Persona[] } = await r.json();
    const g: Record<string, string[]> = { duena: d.dueno ? [d.dueno.name] : [] };
    for (const p of d.personas) { const k = rolDe(p).rol; (g[k] ||= []).push(p.name); }
    setGente(g);
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const P = SUGERIDOS[rol];
  const q = buscar.toLowerCase().trim();
  const coincide = (t: string, h?: string) => !q || `${t} ${h || ""}`.toLowerCase().includes(q);
  const secciones = useMemo(() => SECTORES.map((s) => {
    const todoSec = coincide(s.nombre);
    let filas = s.filas.filter(([, n, h]) => todoSec || coincide(n, h));
    let esp = s.especiales.filter(([, n, h]) => todoSec || coincide(n, h));
    if (ver === "activados") { filas = filas.filter(([id, , , c]) => [...c].some((x) => P.has(`${id}.${x}`))); esp = esp.filter(([id]) => P.has(id)); }
    if (ver === "delicados") { filas = filas.filter(([id]) => DELICADOS.has(id)); esp = esp.filter((x) => x[3]); }
    return { s, filas, esp };
  }).filter((x) => x.filas.length || x.esp.length), [P, q, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const activos = [...P].length;
  const nDel = SECTORES.reduce((n, s) => n + s.filas.filter(([id]) => DELICADOS.has(id)).length + s.especiales.filter((x) => x[3]).length, 0);
  const personas = gente[rol] || [];

  return (
    <div className="q">
      <V2Styles /><Estilos />
      <div className="r-hd"><h1>Roles y permisos</h1>
        <p className="q-lead">Qué puede ver y hacer cada rol. Asignas un rol a cada persona en <Link className="r-lnk" href="/panel/usuarios">Usuarios</Link>, y lo que su rol no permite ni siquiera aparece en su menú.</p></div>

      <div className="r-aviso"><b>Por ahora, estos son los permisos sugeridos de cada rol.</b> Hoy se aplica qué secciones ve cada persona en el menú y en el punto de venta; para ajustarlo a una persona usa «Ajustar solo para esta persona» en Usuarios. Editar cada permiso y crear roles propios llega en la próxima etapa.</div>

      <div className="r-lay">
        <div className="r-list">
          <div className="q-eb r-ebl">Roles</div>
          <div className="r-ls">{ORDEN.map((k) => {
            const n = (gente[k] || []).length;
            return (
              <button key={k} type="button" className={`r-li${rol === k ? " is-on" : ""}`} onClick={() => { setRol(k); irA({ rol: k }); }}>
                <i style={{ background: ROL[k].color }} /><span><b>{ROL[k].nombre}</b><small>{n ? `${n} persona${n > 1 ? "s" : ""}` : "Nadie aún"} · {k === "duena" ? "todo" : `${SUGERIDOS[k].size} permisos`}</small></span>
              </button>);
          })}</div>
        </div>

        <div className="r-main">
          <Box className="r-card">
            <div className="r-ct"><i style={{ background: ROL[rol].color }} /><div><h2>{ROL[rol].nombre}</h2><p>{ROL[rol].desc}</p></div></div>
            <div className="r-ppl">
              {personas.length ? <>
                <span className="r-avs">{personas.slice(0, 4).map((n) => <span key={n} className="r-av" style={{ background: ROL[rol].color }}>{initials(n)}</span>)}</span>
                <span>{personas.length === 1 ? `${personas[0].split(" ")[0]} tiene este rol` : `${personas.length} personas tienen este rol`}</span>
              </> : <span className="r-mut">Nadie tiene este rol todavía</span>}
              {rol !== "duena" && <Link className="r-lnk" href="/panel/usuarios?persona=invitar">Asignar a una persona</Link>}
            </div>
            {rol === "duena" && <div className="r-own">👑 La dueña tiene todos los permisos siempre.</div>}
          </Box>

          <label className="r-srch"><Search /><input value={buscar} placeholder="Buscar permiso (ej: descuento, caja, anular)" onChange={(e) => { setBuscar(e.target.value); irA({ buscar: e.target.value || null }); }} /></label>
          <div className="r-pills">
            {([["todos", "Todos", TOTAL], ["activados", "Activados", activos], ["delicados", "Delicados", nDel]] as const).map(([k, l, n]) => (
              <button key={k} type="button" className={ver === k ? "is-on" : ""} onClick={() => { setVer(k); irA({ ver: k === "todos" ? null : k }); }}>{l}<span>{n}</span></button>))}
          </div>

          {!secciones.length && <Box className="r-empty"><b>No encontramos «{buscar}»</b><p>Prueba con «descuento», «caja», «anular» o «clientes».</p></Box>}
          {secciones.map(({ s, filas, esp }) => {
            const [on, tot] = conteo(s, P);
            const filtrando = !!q || ver !== "todos";
            const abierto = filtrando || (plegados[s.id] === undefined ? on > 0 : !plegados[s.id]);
            return (
              <Box key={s.id} className={`r-sec${abierto ? " is-open" : ""}`}>
                <button type="button" className="r-sh" onClick={() => setPlegados({ ...plegados, [s.id]: abierto })}>
                  <b>{s.nombre}</b>
                  <span className={`r-cnt${on === tot ? " all" : on ? " some" : ""}`}>{on === tot ? "Todo" : on ? `${on} de ${tot}` : "Sin acceso"}</span>
                  <ChevronDown className="r-chv" />
                </button>
                {abierto && <div className="r-sb">
                  {!!filas.length && <div className="r-mx">
                    <div className="r-mh"><span />{COL.map((c) => <span key={c}>{c}</span>)}</div>
                    {filas.map(([id, n, h, c, lb]) => (
                      <div key={id} className="r-mr">
                        <div className="r-mn"><b>{n}{DELICADOS.has(id) && <em className="r-del">Delicado</em>}</b>{h && <small>{h}</small>}</div>
                        {["v", "e", "d"].map((x, j) => c.includes(x)
                          ? <span key={x} className="r-cbw" title={j && lb?.[j - 1] ? lb[j - 1] : COL[j]}><span className={`r-cb${P.has(`${id}.${x}`) ? " on" : ""}`}>{P.has(`${id}.${x}`) && <Check />}</span>{j > 0 && lb?.[j - 1] && <em>{lb[j - 1]}</em>}</span>
                          : <span key={x} className="r-na">—</span>)}
                      </div>))}
                  </div>}
                  {!!esp.length && <div>
                    <div className="q-eb r-ebl" style={{ marginTop: 14 }}>Acciones especiales</div>
                    {esp.map(([id, n, h, dl]) => (
                      <div key={id} className="r-sp"><div className="r-mn"><b>{n}{dl && <em className="r-del">Delicado</em>}</b>{h && <small>{h}</small>}</div>
                        <span className="r-sw" style={{ background: P.has(id) ? "#16A34A" : "#D6D3CD" }} aria-label={`${n}: ${P.has(id) ? "sí" : "no"}`}><i style={{ left: P.has(id) ? 19 : 3 }} /></span></div>))}
                  </div>}
                </div>}
              </Box>);
          })}
        </div>
      </div>
    </div>
  );
}

function Estilos() {
  return <style>{`
    .r-hd h1{margin:0 0 4px}.r-hd .q-lead{margin:0 0 14px}
    .q .r-lnk{color:#B45309;font-weight:600;text-decoration:underline;text-underline-offset:2px}
    .r-aviso{background:#FFF1D1;border:1px solid #FBD786;border-radius:12px;padding:11px 14px;font-size:13.5px;color:var(--ink2);line-height:1.5;margin-bottom:14px}.r-aviso b{color:var(--ink)}
    .r-lay{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start}
    .r-lay>*{min-width:0}.r-list{position:sticky;top:0}.r-ebl{padding-left:0!important;padding-right:0!important}.r-ls{display:grid;gap:4px}
    .q .r-li{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:9px 10px;border-radius:11px;border:1px solid transparent;background:none;box-shadow:none;font:inherit;color:var(--ink);cursor:pointer}
    .r-li i{width:10px;height:10px;border-radius:50%;flex:none}.r-li b{display:block;font-size:14px}.r-li small{display:block;color:var(--ink3);font-size:12px}
    .q .r-li:hover{background:#fff;border-color:var(--pline)}.q .r-li.is-on{background:#fff;border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
    .r-card{padding:14px 16px;margin-bottom:12px}.r-ct{display:flex;gap:12px;align-items:flex-start}.r-ct>i{width:14px;height:14px;border-radius:50%;margin-top:7px;flex:none}
    .r-ct h2{margin:0;font-size:20px}.r-ct p{margin:2px 0 0;color:var(--ink2);font-size:13.5px}
    .r-ppl{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid #F3F1EC;font-size:13.5px}
    .r-avs{display:flex}.r-av{width:26px;height:26px;border-radius:50%;color:#fff;font-size:10px;font-weight:700;display:grid;place-items:center;border:2px solid #fff;margin-left:-6px}.r-av:first-child{margin-left:0}
    .r-mut{color:var(--ink3)}.r-own{margin-top:10px;background:#FAF9F7;border-radius:10px;padding:10px 12px;font-size:13.5px;color:var(--ink2)}
    .r-srch{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 12px;margin:0 0 10px}
    .r-srch svg{width:16px;height:16px;color:var(--ink3)}.q .r-srch input{border:0;outline:0;padding:9px 0;width:100%;font:inherit;font-size:14px;background:none;box-shadow:none;margin:0}
    .r-pills{display:flex;gap:6px;margin-bottom:12px}
    .q .r-pills button{padding:6px 12px;border-radius:999px;border:1px solid transparent;background:none;box-shadow:none;font:inherit;font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer}
    .r-pills button span{color:var(--ink3);font-weight:500;margin-left:5px;font-size:12px}.q .r-pills button.is-on{border-color:var(--amber);background:#fff;color:#B45309}
    .r-empty{padding:18px;text-align:center}.r-empty p{margin:4px 0 0;color:var(--ink3);font-size:13.5px}
    .r-sec{padding:0;margin-bottom:10px;overflow:hidden}
    .q .r-sh{display:flex;align-items:center;gap:10px;width:100%;padding:13px 16px;background:none;border:0;box-shadow:none;font:inherit;color:var(--ink);cursor:pointer;text-align:left}
    .r-sh b{flex:1;font-size:15px}.r-chv{width:16px;height:16px;color:var(--ink3);transition:transform .15s}.r-sec.is-open .r-chv{transform:rotate(180deg)}
    .r-cnt{font:600 11px var(--mono,ui-monospace,monospace);padding:2px 8px;border-radius:999px;background:#F1EFEA;color:var(--ink3)}.r-cnt.all{background:#ECFDF3;color:#15803D}.r-cnt.some{background:#FFF1D1;color:#B45309}
    .r-sb{padding:0 16px 14px;border-top:1px solid #F3F1EC}
    .r-mh,.r-mr{display:grid;grid-template-columns:minmax(0,1fr) 84px 84px 84px;align-items:center;gap:4px}
    .r-mh{padding:10px 0 4px}.r-mh span{text-align:center;font:600 10.5px var(--mono,ui-monospace,monospace);letter-spacing:.06em;text-transform:uppercase;color:var(--ink3)}
    .r-mr{padding:8px 0;border-top:1px solid #F7F5F0}
    .r-mn b{display:block;font-size:13.5px;font-weight:600}.r-mn small{display:block;color:var(--ink3);font-size:12px}
    .r-del{font:600 10px var(--mono,ui-monospace,monospace);font-style:normal;letter-spacing:.05em;text-transform:uppercase;color:#B91C1C;background:#FEF2F2;padding:1px 6px;border-radius:5px;margin-left:6px;vertical-align:middle}
    .r-cbw{display:flex;flex-direction:column;align-items:center;gap:2px}.r-cbw em{font-style:normal;font-size:10.5px;color:var(--ink3);text-align:center;line-height:1.2}
    .r-cb{width:18px;height:18px;border-radius:5px;box-shadow:inset 0 0 0 1.5px #D6D3CD;display:grid;place-items:center;color:#fff}.r-cb.on{background:#FEAC01;box-shadow:none}.r-cb svg{width:13px;height:13px}
    .r-na{text-align:center;color:#D6D3CD}
    .r-sp{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #F7F5F0}
    .r-sw{position:relative;width:38px;height:22px;border-radius:99px;flex:none}.r-sw i{position:absolute;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2)}
    @media(max-width:860px){.r-lay{grid-template-columns:1fr}.r-list{position:static}.r-ls{display:flex;overflow-x:auto;scrollbar-width:none;gap:6px;margin-right:-16px;padding-right:16px}.q .r-li{flex:none;width:auto;border-color:var(--pline);background:#fff}
      .r-mh,.r-mr{grid-template-columns:minmax(0,1fr) 52px 52px 52px}.r-mh span{font-size:9.5px;letter-spacing:.02em}}
  `}</style>;
}
