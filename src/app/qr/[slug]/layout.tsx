import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { destinoCarta, esHostApp, urlCartaEnDominio, vaAPaginaDeLinks } from "@/lib/qr/cartaDominio";

// Carta en el dominio propio del local (dic 2026, src/lib/qr/cartaDominio.ts).
// El reenvío quierocomer.com/qr/<slug> → handroll.cl/carta-qr se hace aquí y no en page.tsx porque el layout corre
// antes de la pantalla de carga (loading.tsx): así es una redirección inmediata del servidor (307) y no una página
// a medio cargar que redirige después. La URL completa la deja src/proxy.ts en «x-qc-url» (el layout no la recibe).
export default async function CartaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const h = await headers();
  const raw = h.get("x-qc-url");
  if (!raw || !esHostApp(h.get("host") || "")) return children;
  const { slug } = await params;
  let u: URL;
  try { u = new URL(raw, "http://x"); } catch { return children; }
  let ruta = u.pathname;
  try { ruta = decodeURIComponent(ruta); } catch { /* tal cual */ }
  // Solo la carta misma (no /garzon, /carta imprimible ni /mesa, que vuelve aquí con ?mesa).
  if (ruta.replace(/\/$/, "") !== `/qr/${slug}`) return children;
  const sp = u.searchParams;
  if (sp.get("embed") === "mobile" || sp.get("showcase") === "1") return children; // vistas previas del panel
  const destino = await destinoCarta(slug);
  if (!destino) return children;
  if (!sp.get("carta") && !sp.get("mesa") && (await vaAPaginaDeLinks(slug))) return children; // abre la página de links
  const todos: Record<string, string[]> = {};
  for (const [k, v] of sp) (todos[k] ||= []).push(v);
  const gid = (await cookies()).get("quierocomer_guest_id")?.value;
  let g: string | null = null;
  try { g = gid ? decodeURIComponent(gid) : null; } catch { g = null; }
  redirect(urlCartaEnDominio(destino, slug, todos, g));
}
