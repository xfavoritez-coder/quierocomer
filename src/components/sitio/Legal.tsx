import Link from "next/link";
import type { SeccionLegal } from "@/lib/legal/terminos";

/** Página legal del sitio (Términos y Privacidad): texto simple, legible en celular, con índice arriba. */
export default function Legal({ titulo, bajada, fecha, version, secciones, otra }: {
  titulo: string; bajada: string; fecha: string; version: string; secciones: SeccionLegal[]; otra: { href: string; label: string };
}) {
  return (
    <section className="sec lg-sec">
      <style>{`
.qs .lg-sec{padding:72px 0 96px}
.qs .lg{max-width:760px;margin:0 auto}
.qs .lg h1{font-size:clamp(32px,5vw,44px);letter-spacing:-.03em;line-height:1.1}
.qs .lg .lg-b{margin-top:14px;font-size:17px;color:var(--ink2);line-height:1.55}
.qs .lg .lg-m{margin-top:14px;font-size:13px;color:var(--ink3)}
.qs .lg .lg-i{margin:28px 0 8px;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--bg);display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px 18px}
.qs .lg .lg-i a{font-size:14px;color:var(--ink2);text-decoration:none;line-height:1.4}
.qs .lg .lg-i a:hover{color:var(--ink)}
.qs .lg h2{font-size:20px;letter-spacing:-.02em;margin-top:40px;scroll-margin-top:90px}
.qs .lg p{margin-top:12px;font-size:16px;line-height:1.7;color:#44403C}
.qs .lg .lg-f{margin-top:48px;padding-top:20px;border-top:1px solid var(--line);font-size:14px;color:var(--ink2)}
.qs .lg .lg-f a{color:var(--aink);font-weight:600;text-decoration:none}
@media (max-width:640px){.qs .lg-sec{padding:44px 0 72px}.qs .lg .lg-i{grid-template-columns:1fr}}
`}</style>
      <div className="w">
        <article className="lg">
          <h1>{titulo}</h1>
          <p className="lg-b">{bajada}</p>
          <p className="lg-m">Vigente desde el {fecha} · Versión {version}</p>
          <nav className="lg-i" aria-label="Índice">
            {secciones.map((s, i) => <a key={i} href={`#s${i + 1}`}>{s.t}</a>)}
          </nav>
          {secciones.map((s, i) => (
            <div key={i}>
              <h2 id={`s${i + 1}`}>{s.t}</h2>
              {s.p.map((x, j) => <p key={j}>{x}</p>)}
            </div>
          ))}
          <p className="lg-f">Ver también: <Link href={otra.href}>{otra.label}</Link></p>
        </article>
      </div>
    </section>
  );
}
