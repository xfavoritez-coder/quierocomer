"use client";

import type { PageBlock } from "@/lib/ecommerce/page-blocks";

/** Renderiza un array de bloques de contenido de una página personalizada.
 *  Agnóstico al tema — usa variables CSS del storefront para colores. */
export default function PageContentRenderer({ blocks, primaryColor, title }: { blocks: PageBlock[]; primaryColor: string; title?: string }) {
  if (!blocks.length && !title) return null;

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px 60px" }}>
      {title && (
        <h1 style={{ fontSize: "clamp(24px, 5vw, 32px)", fontWeight: 800, color: "var(--ink, #111)", margin: "0 0 24px", lineHeight: 1.2, letterSpacing: "-0.5px" }}>
          {title}
        </h1>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {blocks.map((block) => {
          switch (block.type) {
            case "text":
              return (
                <div key={block.id}>
                  {block.data.heading && (
                    <h2 style={{ fontSize: "clamp(18px, 4vw, 24px)", fontWeight: 700, color: "var(--ink, #111)", margin: "0 0 8px", lineHeight: 1.3 }}>
                      {block.data.heading}
                    </h2>
                  )}
                  {block.data.body && (
                    <div
                      style={{ fontSize: 16, lineHeight: 1.7, color: "var(--ink-2, #444)", whiteSpace: "pre-wrap" }}
                      dangerouslySetInnerHTML={{ __html: sanitizeBasic(block.data.body) }}
                    />
                  )}
                </div>
              );

            case "image":
              return (
                <figure key={block.id} style={{ margin: 0 }}>
                  <img
                    src={block.data.url}
                    alt={block.data.alt || block.data.caption || ""}
                    style={{ width: "100%", borderRadius: 14, objectFit: "cover", maxHeight: 480 }}
                    loading="lazy"
                  />
                  {block.data.caption && (
                    <figcaption style={{ fontSize: 13, color: "var(--ink-3, #888)", marginTop: 8, textAlign: "center" }}>
                      {block.data.caption}
                    </figcaption>
                  )}
                </figure>
              );

            case "cta_button":
              return (
                <div key={block.id} style={{ display: "flex", justifyContent: "center" }}>
                  <a
                    href={block.data.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      padding: "14px 32px", borderRadius: 14, fontSize: 16, fontWeight: 700,
                      textDecoration: "none", cursor: "pointer", transition: "transform 0.15s, opacity 0.15s",
                      ...(block.data.style === "outline"
                        ? { background: "transparent", color: primaryColor, border: `2px solid ${primaryColor}` }
                        : { background: primaryColor, color: "#fff", border: "none", boxShadow: `0 4px 14px ${primaryColor}30` }
                      ),
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-1px)"; e.currentTarget.style.opacity = "0.9"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.opacity = "1"; }}
                  >
                    {block.data.label}
                  </a>
                </div>
              );

            case "gallery":
              return (
                <div key={block.id} style={{ display: "grid", gridTemplateColumns: `repeat(${block.data.columns || 2}, 1fr)`, gap: 8, borderRadius: 14, overflow: "hidden" }}>
                  {block.data.images.map((img, i) => (
                    <img key={i} src={img.url} alt={img.caption || ""} style={{ width: "100%", aspectRatio: "1", objectFit: "cover" }} loading="lazy" />
                  ))}
                </div>
              );

            case "embed":
              return (
                <div key={block.id} style={{ borderRadius: 14, overflow: "hidden" }}>
                  <iframe
                    src={block.data.url}
                    style={{ width: "100%", height: block.data.height || 400, border: "none" }}
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
              );

            case "separator":
              return <hr key={block.id} style={{ border: "none", borderTop: "1px solid var(--line, #e5e5e5)", margin: "4px 0" }} />;

            default:
              return null;
          }
        })}
      </div>
    </div>
  );
}

/** Sanitización básica: permite <b>, <i>, <a>, <br>, <strong>, <em> */
function sanitizeBasic(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/on\w+="[^"]*"/gi, "")
    .replace(/on\w+='[^']*'/gi, "");
}
