"use client";

import { useState, useEffect, useCallback } from "react";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { toast } from "sonner";
import { Plus, Trash2, ExternalLink, FileText, GripVertical, Eye, EyeOff, ChevronDown, ChevronUp, Search } from "lucide-react";
import type { PageBlock } from "@/lib/ecommerce/page-blocks";
import { subirImagen } from "@/components/v2/carta/comun";
import crypto from "crypto";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const GOLD = "#F4A623";

interface Page {
  id: string;
  slug: string;
  title: string;
  pageType: "external_link" | "content";
  externalUrl: string | null;
  content: PageBlock[];
  position: number;
  published: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
}

function uid() { return Math.random().toString(36).slice(2, 10); }

const BLOCK_TYPES = [
  { type: "text", label: "Texto", icon: "📝" },
  { type: "image", label: "Imagen", icon: "🖼️" },
  { type: "cta_button", label: "Botón", icon: "🔗" },
  { type: "separator", label: "Separador", icon: "—" },
] as const;

function newBlock(type: string): PageBlock {
  const id = uid();
  switch (type) {
    case "text": return { type: "text", id, data: { heading: "", body: "" } };
    case "image": return { type: "image", id, data: { url: "", caption: "" } };
    case "cta_button": return { type: "cta_button", id, data: { label: "Ver más", url: "", style: "primary" } };
    case "separator": return { type: "separator", id, data: {} as Record<string, never> };
    default: return { type: "text", id, data: { heading: "", body: "" } };
  }
}

// ── Inline Block Editor ──
function BlockEditor({ block, onChange, onDelete, onMoveUp, onMoveDown, isFirst, isLast }: {
  block: PageBlock; onChange: (b: PageBlock) => void; onDelete: () => void;
  onMoveUp: () => void; onMoveDown: () => void; isFirst: boolean; isLast: boolean;
}) {
  const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" };
  const lbl: React.CSSProperties = { fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 3 };

  return (
    <div style={{ padding: "12px 14px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, display: "flex", gap: 10 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center", paddingTop: 2 }}>
        <button onClick={onMoveUp} disabled={isFirst} style={{ background: "none", border: "none", cursor: isFirst ? "default" : "pointer", opacity: isFirst ? 0.3 : 1, padding: 2 }}><ChevronUp size={14} color="var(--adm-text3)" /></button>
        <span style={{ fontSize: 10, color: "var(--adm-text3)", fontWeight: 600 }}>{block.type === "text" ? "📝" : block.type === "image" ? "🖼️" : block.type === "cta_button" ? "🔗" : "—"}</span>
        <button onClick={onMoveDown} disabled={isLast} style={{ background: "none", border: "none", cursor: isLast ? "default" : "pointer", opacity: isLast ? 0.3 : 1, padding: 2 }}><ChevronDown size={14} color="var(--adm-text3)" /></button>
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
        {block.type === "text" && (
          <>
            <div><label style={lbl}>Título</label><input value={block.data.heading || ""} onChange={e => onChange({ ...block, data: { ...block.data, heading: e.target.value } })} placeholder="Título de la sección" style={inp} /></div>
            <div><label style={lbl}>Contenido</label><textarea value={block.data.body || ""} onChange={e => onChange({ ...block, data: { ...block.data, body: e.target.value } })} placeholder="Escribe el contenido..." rows={4} style={{ ...inp, resize: "vertical", fontFamily: FB }} /></div>
          </>
        )}
        {block.type === "image" && (
          <>
            <div><label style={lbl}>Imagen</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 38, padding: "0 14px", borderRadius: 10, background: "#FEAC01", color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {block.data.url ? "Cambiar imagen" : "Subir imagen"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={async e => {
                    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
                    const t = toast.loading("Subiendo imagen…");
                    try { const url = await subirImagen(f); onChange({ ...block, data: { ...block.data, url } }); toast.success("Imagen subida", { id: t }); }
                    catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo subir la imagen", { id: t }); }
                  }} />
                </label>
                <span style={{ fontSize: 12, color: "var(--adm-text3)" }}>JPG, PNG o WebP · máx. 10 MB</span>
              </div>
            </div>
            <div><label style={lbl}>O pega el link de una imagen</label><input value={block.data.url} onChange={e => onChange({ ...block, data: { ...block.data, url: e.target.value } })} placeholder="https://..." style={inp} /></div>
            {block.data.url && <img src={block.data.url} alt="" style={{ maxHeight: 120, borderRadius: 8, objectFit: "cover" }} />}
            <div><label style={lbl}>Pie de foto (opcional)</label><input value={block.data.caption || ""} onChange={e => onChange({ ...block, data: { ...block.data, caption: e.target.value } })} style={inp} /></div>
          </>
        )}
        {block.type === "cta_button" && (
          <>
            <div><label style={lbl}>Texto del botón</label><input value={block.data.label} onChange={e => onChange({ ...block, data: { ...block.data, label: e.target.value } })} style={inp} /></div>
            <div><label style={lbl}>URL destino</label><input value={block.data.url} onChange={e => onChange({ ...block, data: { ...block.data, url: e.target.value } })} placeholder="https://..." style={inp} /></div>
            <div><label style={lbl}>Estilo</label>
              <select value={block.data.style || "primary"} onChange={e => onChange({ ...block, data: { ...block.data, style: e.target.value as "primary" | "outline" } })} style={{ ...inp, cursor: "pointer" }}>
                <option value="primary">Relleno</option>
                <option value="outline">Contorno</option>
              </select>
            </div>
          </>
        )}
        {block.type === "separator" && (
          <div style={{ padding: "8px 0", textAlign: "center", color: "var(--adm-text3)", fontSize: 12 }}>Línea separadora</div>
        )}
      </div>
      <button onClick={onDelete} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, alignSelf: "flex-start" }}>
        <Trash2 size={14} color="#ef4444" />
      </button>
    </div>
  );
}

// ── Main Page Editor ──
function PageEditor({ page, onSave, onCancel }: { page: Partial<Page>; onSave: (p: Partial<Page>) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(page.title || "");
  const [pageType, setPageType] = useState<"content" | "external_link">(page.pageType || "content");
  const [externalUrl, setExternalUrl] = useState(page.externalUrl || "");
  const [blocks, setBlocks] = useState<PageBlock[]>((page.content as PageBlock[]) || []);
  const [published, setPublished] = useState(page.published !== false);
  const [seoTitle, setSeoTitle] = useState(page.seoTitle || "");
  const [seoDesc, setSeoDesc] = useState(page.seoDescription || "");
  const [showSeo, setShowSeo] = useState(false);
  const [showAddBlock, setShowAddBlock] = useState(false);

  const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", outline: "none", boxSizing: "border-box" };
  const lbl: React.CSSProperties = { fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 };

  const updateBlock = (idx: number, b: PageBlock) => { const next = [...blocks]; next[idx] = b; setBlocks(next); };
  const removeBlock = (idx: number) => setBlocks(blocks.filter((_, i) => i !== idx));
  const moveBlock = (from: number, to: number) => { const next = [...blocks]; const [item] = next.splice(from, 1); next.splice(to, 0, item); setBlocks(next); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Title + Type */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 2, minWidth: 200 }}><label style={lbl}>Título de la página</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej: Reservas, Nosotros..." style={inp} autoFocus /></div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <label style={lbl}>Tipo</label>
          <select value={pageType} onChange={e => setPageType(e.target.value as "content" | "external_link")} style={{ ...inp, cursor: "pointer" }}>
            <option value="content">Contenido propio</option>
            <option value="external_link">Link externo</option>
          </select>
        </div>
      </div>

      {/* External URL */}
      {pageType === "external_link" && (
        <div><label style={lbl}>URL destino</label><input value={externalUrl} onChange={e => setExternalUrl(e.target.value)} placeholder="https://reservas.ejemplo.com" style={inp} /></div>
      )}

      {/* Blocks editor */}
      {pageType === "content" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={lbl}>Contenido</label>
          {blocks.map((b, i) => (
            <BlockEditor key={b.id} block={b} onChange={nb => updateBlock(i, nb)} onDelete={() => removeBlock(i)} onMoveUp={() => i > 0 && moveBlock(i, i - 1)} onMoveDown={() => i < blocks.length - 1 && moveBlock(i, i + 1)} isFirst={i === 0} isLast={i === blocks.length - 1} />
          ))}
          <div style={{ position: "relative" }}>
            <button onClick={() => setShowAddBlock(!showAddBlock)} style={{ width: "100%", padding: "10px", border: "2px dashed var(--adm-card-border)", borderRadius: 10, background: "none", cursor: "pointer", fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text3)", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Plus size={15} /> Agregar bloque
            </button>
            {showAddBlock && (
              <div style={{ position: "absolute", top: "calc(100% + 4px)", left: "50%", transform: "translateX(-50%)", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, boxShadow: "0 4px 20px rgba(0,0,0,0.12)", zIndex: 10, padding: 4, display: "flex", gap: 4 }}>
                {BLOCK_TYPES.map(bt => (
                  <button key={bt.type} onClick={() => { setBlocks([...blocks, newBlock(bt.type)]); setShowAddBlock(false); }} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "none", cursor: "pointer", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)", display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}
                    onMouseEnter={e => e.currentTarget.style.background = "var(--adm-hover)"}
                    onMouseLeave={e => e.currentTarget.style.background = "none"}
                  >
                    <span>{bt.icon}</span> {bt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SEO (collapsible, optional) */}
      <button onClick={() => setShowSeo(!showSeo)} style={{ background: "none", border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", display: "flex", alignItems: "center", gap: 5, padding: "4px 0" }}>
        <Search size={12} /> Avanzado (opcional) {showSeo ? "▲" : "▼"}
      </button>
      {showSeo && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "8px 12px", background: "var(--adm-hover)", borderRadius: 10 }}>
          <div><label style={lbl}>Título SEO (Google)</label><input value={seoTitle} onChange={e => setSeoTitle(e.target.value)} placeholder="Se usa el título de la página si está vacío" style={inp} maxLength={120} /></div>
          <div><label style={lbl}>Descripción SEO</label><textarea value={seoDesc} onChange={e => setSeoDesc(e.target.value)} placeholder="Breve descripción para Google" rows={2} style={{ ...inp, resize: "vertical" }} maxLength={300} /></div>
        </div>
      )}

      {/* Published toggle */}
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text)" }}>
        <input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} />
        Publicada (visible en la tienda)
      </label>

      {/* Actions */}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button onClick={onCancel} style={{ padding: "8px 20px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "none", cursor: "pointer", fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)" }}>Cancelar</button>
        <button onClick={() => onSave({ ...page, title, pageType, externalUrl: pageType === "external_link" ? externalUrl : null, content: blocks, published, seoTitle: seoTitle || null, seoDescription: seoDesc || null })} disabled={!title.trim()} style={{ padding: "8px 24px", borderRadius: 10, border: "none", background: GOLD, color: "#fff", cursor: "pointer", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, opacity: title.trim() ? 1 : 0.5 }}>
          {page.id ? "Guardar" : "Crear página"}
        </button>
      </div>
    </div>
  );
}

// ── Main Component ──
export default function EcommercePagesAdmin() {
  const { selectedRestaurantId } = usePanelSession();
  const [pages, setPages] = useState<Page[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Page> | null>(null);

  const fetchPages = useCallback(async () => {
    if (!selectedRestaurantId) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/panel/ecommerce/pages?restaurantId=${selectedRestaurantId}`);
      if (r.ok) setPages(await r.json());
    } catch {}
    setLoading(false);
  }, [selectedRestaurantId]);

  useEffect(() => { fetchPages(); }, [fetchPages]);

  const savePage = async (p: Partial<Page>) => {
    if (!selectedRestaurantId) return;
    const isNew = !p.id;
    const url = "/api/panel/ecommerce/pages";
    const r = await fetch(url, {
      method: isNew ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isNew ? { ...p, restaurantId: selectedRestaurantId } : p),
    });
    if (r.ok) {
      toast.success(isNew ? "Página creada" : "Página guardada");
      setEditing(null);
      fetchPages();
    } else {
      toast.error("Error al guardar");
    }
  };

  const deletePage = async (id: string) => {
    if (!confirm("¿Eliminar esta página?")) return;
    const r = await fetch("/api/panel/ecommerce/pages", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (r.ok) { toast.success("Página eliminada"); fetchPages(); }
  };

  const togglePublished = async (p: Page) => {
    await fetch("/api/panel/ecommerce/pages", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, published: !p.published }),
    });
    fetchPages();
  };

  if (!selectedRestaurantId) return null;

  return (
    <div style={{ padding: "0 16px 40px", maxWidth: 700 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <h1 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Páginas</h1>
        {!editing && (
          <button onClick={() => setEditing({})} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 10, border: "none", background: GOLD, color: "#fff", cursor: "pointer", fontFamily: F, fontSize: "0.82rem", fontWeight: 700 }}>
            <Plus size={15} /> Nueva página
          </button>
        )}
      </div>

      {editing ? (
        <PageEditor page={editing} onSave={savePage} onCancel={() => setEditing(null)} />
      ) : loading ? (
        <p style={{ fontFamily: FB, color: "var(--adm-text3)", fontSize: 14 }}>Cargando...</p>
      ) : pages.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--adm-text3)" }}>
          <p style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 600 }}>Sin páginas</p>
          <p style={{ fontFamily: FB, fontSize: "0.8rem", marginTop: 4 }}>Crea páginas como "Reservas", "Nosotros" o "Eventos" que aparecerán en tu tienda online.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {pages.map(p => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, opacity: p.published ? 1 : 0.6 }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>{p.pageType === "external_link" ? "🔗" : "📄"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 600, color: "var(--adm-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</p>
                <p style={{ fontFamily: FB, fontSize: "0.7rem", color: "var(--adm-text3)", margin: 0 }}>
                  /{p.slug} {p.pageType === "external_link" && <span>→ {p.externalUrl}</span>}
                </p>
              </div>
              <button onClick={() => togglePublished(p)} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }} title={p.published ? "Ocultar" : "Publicar"}>
                {p.published ? <Eye size={15} color="var(--adm-text3)" /> : <EyeOff size={15} color="var(--adm-text3)" />}
              </button>
              <button onClick={() => setEditing(p)} style={{ background: "none", border: "none", cursor: "pointer", padding: "4px 8px", fontFamily: F, fontSize: "0.72rem", color: GOLD, fontWeight: 700 }}>Editar</button>
              <button onClick={() => deletePage(p.id)} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}><Trash2 size={14} color="#ef4444" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
