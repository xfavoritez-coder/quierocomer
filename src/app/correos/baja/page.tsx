// Página que ve un cliente al pedir no recibir más correos de las campañas de un local (/api/campanas/baja).
export const metadata = { title: "Dejar de recibir correos", robots: { index: false } };

export default async function BajaCampanas({ searchParams }: { searchParams: Promise<{ name?: string; t?: string; ok?: string }> }) {
  const { name, t, ok } = await searchParams;
  const local = (name || "").slice(0, 80);
  const token = t && /^[a-z0-9]{24}$/.test(t) ? t : null;
  const listo = ok === "1" || !token;
  return (
    <main style={{ minHeight: "100vh", background: "#F7F6F3", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "Inter, system-ui, sans-serif" }}>
      <div style={{ background: "#fff", border: "1px solid #ECEAE5", borderRadius: 18, padding: "34px 28px", maxWidth: 420, width: "100%", textAlign: "center" }}>
        <div style={{ fontSize: 44, marginBottom: 12 }}>{listo ? "📭" : "✉️"}</div>
        <h1 style={{ fontSize: 21, fontWeight: 800, color: "#17160F", margin: "0 0 8px", letterSpacing: "-.02em" }}>
          {listo ? "Listo, te diste de baja" : "¿Dejar de recibir correos?"}
        </h1>
        <p style={{ fontSize: 15, color: "#6B675F", lineHeight: 1.55, margin: 0 }}>
          {listo
            ? <>Ya no recibirás más correos de promociones{local ? <> de <b style={{ color: "#17160F" }}>{local}</b></> : null}. Seguirás recibiendo los avisos de tus pedidos.</>
            : <>No te enviaremos más promociones{local ? <> de <b style={{ color: "#17160F" }}>{local}</b></> : null}. Los avisos de tus pedidos siguen llegando.</>}
        </p>
        {!listo && (
          <form method="post" action={`/api/campanas/baja?t=${token}`} style={{ marginTop: 22 }}>
            <input type="hidden" name="pagina" value="1" />
            <button type="submit" style={{ width: "100%", padding: "13px 18px", border: 0, borderRadius: 12, background: "#FEAC01", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              Sí, no quiero recibir más correos
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
