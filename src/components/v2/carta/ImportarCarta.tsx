"use client";
// Mi carta › «Importar carta» v2 (004: «Sube fotos o PDF de tu carta, o pega el link»).
// Usa las mismas APIs que ImportMenuModal: /api/admin/upload-menu-photo (una foto a la vez) y
// /api/admin/import-menu. OJO: import-menu REEMPLAZA la carta entera (borra productos y categorías),
// así que si el local ya tiene productos se pide una confirmación explícita.
// Dirección propia: ?importar=1 (pushState + popstate).

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Btn, Field, Panel, Seg } from "@/components/v2/ui";

function abierto() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("importar") === "1";
}

export function useImportar() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(abierto());
    const f = () => setOpen(abierto());
    window.addEventListener("popstate", f);
    return () => window.removeEventListener("popstate", f);
  }, []);
  const ir = useCallback((v: boolean) => {
    const p = new URLSearchParams(window.location.search);
    if (v) p.set("importar", "1"); else p.delete("importar");
    const q = p.toString();
    window.history.pushState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
    setOpen(v);
  }, []);
  return { open, abrir: () => ir(true), cerrar: () => ir(false) };
}

/** La lectura de la carta (subir fotos o PDF, o pasar un link, y llamar a import-menu). La usan este panel y
 *  la bienvenida de Mi carta. */
export function useLectorCarta(restaurantId: string | null, onDone: (msg: string) => void, onClose: () => void, open = true) {
  const [modo, setModo] = useState<"fotos" | "link">("fotos");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [acepto, setAcepto] = useState(false);
  const [paso, setPaso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!open) { setFiles([]); setLink(""); setAcepto(false); setError(null); setPaso(null); } }, [open]);

  const hayFuente = modo === "link" ? /^https?:\/\/\S+\.\S+/.test(link.trim()) : files.length > 0;

  async function importar() {
    if (!restaurantId || !hayFuente) return;
    setError(null);
    try {
      let res: Response;
      if (modo === "link") {
        setPaso("Leyendo tu carta… puede tardar un par de minutos");
        res = await fetch("/api/admin/import-menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, cartaUrl: link.trim() }) });
      } else {
        const urls: string[] = [];
        for (let i = 0; i < files.length; i++) {
          setPaso(`Subiendo ${files.length > 1 ? `archivo ${i + 1} de ${files.length}` : "tu archivo"}…`);
          const fd = new FormData();
          fd.append("file", files[i]);
          const up = await fetch("/api/admin/upload-menu-photo", { method: "POST", body: fd });
          const d = await up.json().catch(() => ({}));
          if (!up.ok || !d.url) throw new Error(d.error || `No se pudo subir ${files[i].name}`);
          urls.push(d.url);
        }
        setPaso("Leyendo tu carta… puede tardar un par de minutos");
        res = await fetch("/api/admin/import-menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, urls }) });
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "No pudimos leer tu carta");
      const n = Number(d.dishes) || 0, c = Number(d.categories) || 0;
      setPaso(null);
      onDone(n ? `Listo: ${n} productos en ${c} categorías. Revisa precios y fotos.` : "Carta importada. Revisa precios y fotos.");
      onClose();
    } catch (e) {
      setPaso(null);
      setError(e instanceof Error ? e.message : "No pudimos leer tu carta");
    }
  }

  return { modo, setModo, link, setLink, files, setFiles, acepto, setAcepto, paso, error, setError, ref, hayFuente, importar };
}

export default function ImportarCarta({ open, onClose, restaurantId, productos, onDone }: { open: boolean; onClose: () => void; restaurantId: string | null; productos: number; onDone: (msg: string) => void }) {
  const { modo, setModo, link, setLink, files, setFiles, acepto, setAcepto, paso, error, setError, ref, hayFuente, importar } = useLectorCarta(restaurantId, onDone, onClose, open);
  const reemplaza = productos > 0;
  const listo = hayFuente && (!reemplaza || acepto);

  return (
    <Panel open={open} onClose={() => { if (!paso) onClose(); }} title="Importar carta"
      footer={<><Btn onClick={onClose} disabled={!!paso}>Cancelar</Btn><Btn kind="pri" disabled={!listo || !!paso} onClick={importar}>{paso ? "Importando…" : "Importar carta"}</Btn></>}>
      <style>{`.ic-ay{margin:0 0 14px;color:var(--ink3);font-size:13.5px;line-height:1.5}
.q button.ic-drop{display:flex;flex-direction:column;align-items:center;gap:6px;width:100%;padding:26px 16px;border:1.5px dashed var(--pline);border-radius:14px;background:#FAF9F7;cursor:pointer;font:inherit;color:var(--ink2);text-align:center}
.q button.ic-drop:hover{border-color:#FEAC01}.ic-drop svg{width:22px;height:22px;color:#A86E00}.ic-drop b{font-weight:600;color:var(--ink)}.ic-drop small{color:var(--ink3);font-size:12.5px}
.ic-fs{margin:10px 0 0;padding:0;list-style:none;font-size:13px;color:var(--ink2)}.ic-fs li{padding:3px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.q .ic-p input[type=url]{width:100%;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;background:#fff;color:var(--ink);box-sizing:border-box}
.ic-av{margin:16px 0 0;padding:12px 14px;border:1px solid #F5C9A0;background:#FFF8F0;border-radius:12px;font-size:13.5px;line-height:1.5;color:var(--ink2)}
.ic-av b{color:var(--ink)}.ic-av label{display:flex;gap:8px;align-items:flex-start;margin-top:8px;cursor:pointer;color:var(--ink)}.ic-av input{accent-color:#D97706;width:16px;height:16px;margin-top:2px;flex:none}
.ic-paso{margin:14px 0 0;font-size:13.5px;color:var(--ink2)}`}</style>
      <div className="ic-p">
        <p className="ic-ay">Sube fotos o PDF de tu carta, o pega el link. Leemos los productos, precios y categorías por ti.</p>
        <Seg value={modo} options={[["fotos", "Fotos o PDF"], ["link", "Link"]]} onChange={(v) => { setModo(v); setError(null); }} />
        <div style={{ marginTop: 14 }}>
          {modo === "fotos" ? (
            <>
              <input ref={ref} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 15))} />
              <button type="button" className="ic-drop" disabled={!!paso} onClick={() => ref.current?.click()}>
                <Upload /><b>{files.length ? "Cambiar archivos" : "Elegir fotos o PDF"}</b><small>Hasta 15 archivos. Que se lean bien los precios.</small>
              </button>
              {files.length > 0 && <ul className="ic-fs">{files.map((f) => <li key={f.name + f.size}>{f.name}</li>)}</ul>}
            </>
          ) : (
            <Field label="Link de tu carta" hint="Tu web, una carta en línea o un Google Drive público."><input type="url" placeholder="https://…" value={link} disabled={!!paso} onChange={(e) => setLink(e.target.value)} /></Field>
          )}
        </div>
        {reemplaza && (
          <div className="ic-av">
            <b>Esto reemplaza tu carta actual.</b> Se borran tus {productos} productos y sus categorías, con sus fotos, modificadores y códigos de Toteat, y quedan los que leamos.
            <label><input type="checkbox" checked={acepto} disabled={!!paso} onChange={(e) => setAcepto(e.target.checked)} /> Entiendo, quiero reemplazar mi carta</label>
          </div>
        )}
        {paso && <p className="ic-paso">{paso}</p>}
        {error && <p className="q-err">{error}</p>}
      </div>
    </Panel>
  );
}
