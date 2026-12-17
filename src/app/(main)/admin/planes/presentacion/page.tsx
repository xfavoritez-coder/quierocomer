"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import type { PricingConfig, PricePlan, PricingCategory } from "@/lib/pricing";

// Paleta (independiente del tema oscuro del admin). Nunca usar #FFF/white/rgb(255
// en backgrounds inline: una regla global del admin los fuerza a oscuro.
const CREAM = "#FBF7EF", CREAM2 = "#F3EBDB", INK = "#211E18", INKSOFT = "#6B6153";
const GOLD = "#D98A1F", GOLDB = "#E8A33A", GOLDT = "#9A5E12";
const CARD = "#FEFBF3", CARDB = "#EADFC9", PAPER = "#FDFBF6";
const CARDSHADOW = "0 12px 30px -18px rgba(90,65,20,0.4)";
const DISP = "'Fraunces', Georgia, serif";
const SANS = "'DM Sans', system-ui, -apple-system, sans-serif";

const fmt = (n: number) => `$${(Number(n) || 0).toLocaleString("es-CL")}`;
const soonPill = (
  <span style={{ fontFamily: SANS, fontSize: "clamp(0.6rem,0.75vw,0.8rem)", fontWeight: 800, letterSpacing: "0.5px", textTransform: "uppercase", color: GOLDT, background: "rgba(217,138,31,0.14)", border: `1px solid ${GOLD}`, borderRadius: 50, padding: "3px 11px", whiteSpace: "nowrap", lineHeight: 1 }}>Próximamente</span>
);
const taglineFor = (name: string) => {
  const l = name.toLowerCase();
  // POS plans
  if (l.includes("inicial")) return "Pedidos, reportes y comandas para empezar.";
  if (l.includes("evolución") || l.includes("evolucion")) return "Bodega, inventario, multicaja y reportes avanzados.";
  if (l.includes("expande")) return "KDS, multi-sucursal y conciliación bancaria.";
  // Tienda Online plans
  if (l.includes("pequeño") || l.includes("pequeno")) return "Hasta 100 pedidos/mes. Para empezar a vender online.";
  if (l.includes("crecer")) return "Hasta 500 pedidos/mes. Para locales en crecimiento.";
  if (l.includes("alto volumen")) return "Pedidos ilimitados, sin límites.";
  // Legacy
  if (l.includes("premium")) return "Sin límites de pedidos, para alto volumen.";
  if (l.includes("avanzado")) return "Para locales que ya venden y quieren crecer.";
  if (l.includes("básico") || l.includes("basico")) return "Para empezar a vender online con tu marca.";
  // Modules
  if (l.includes("carta qr")) return "Carta digital interactiva con estadísticas.";
  if (l.includes("whatsapp") || l.includes("wa")) return "Recibe pedidos directamente por WhatsApp.";
  if (l.includes("loyalty")) return "Tarjeta de sellos y fidelización de clientes.";
  if (l.includes("delivery")) return "Integración con Uber Eats, PedidosYa y Rappi.";
  if (l.includes("repartidores")) return "App propia para tu flota de delivery.";
  if (l.includes("reserva")) return "Reservas online, agenda del garzón, confirmación de asistencia y reseñas.";
  if (l.includes("mesas")) return "Gestión de mesas, cuentas y comandas.";
  if (l.includes("recuperación") || l.includes("recuperacion")) return "Emails automáticos y cupones de regreso.";
  if (l.includes("boletas")) return "Boletas electrónicas SII integradas al POS.";
  return "Herramienta de QuieroComer.";
};

/* ───────────────── Escenas animadas (una por característica) ───────────────── */
const Dot = ({ c }: { c: string }) => <span style={{ width: 11, height: 11, borderRadius: "50%", background: c, display: "inline-block" }} />;

function SceneBrowser() {
  return (
    <div style={{ width: 360, maxWidth: "100%" }}>
      <div style={{ background: PAPER, border: "1px solid #E6D9BF", borderRadius: 14, boxShadow: "0 16px 32px -18px rgba(80,55,15,.5)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "#F0E6D2" }}>
          <Dot c="#E06A5A" /><Dot c="#E8B84a" /><Dot c="#63B36a" />
          <div style={{ flex: 1, background: PAPER, border: "1px solid #E6D9BF", borderRadius: 20, padding: "6px 12px", display: "flex", alignItems: "center", gap: 6, fontFamily: SANS, fontSize: 13, color: INKSOFT }}>
            <span style={{ color: "#2E8B57" }}>🔒</span> www.turestaurante.cl
            <span style={{ width: 2, height: 14, background: INK, display: "inline-block", animation: "qcblink 1s step-end infinite" }} />
          </div>
        </div>
        <div style={{ padding: 14 }}>
          <div style={{ height: 68, borderRadius: 10, background: "linear-gradient(120deg,#E8A33A,#C9771A)", display: "flex", alignItems: "flex-end", padding: 10 }}>
            <span style={{ fontFamily: DISP, color: PAPER, fontWeight: 600, fontSize: 18 }}>Tu Restaurante</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 10 }}>
            {([["🍣", "Sushi Roll", "$6.900"], ["🍜", "Ramen", "$7.500"], ["🥟", "Gyozas", "$4.200"]] as const).map(([e, n, p]) => (
              <div key={n} style={{ background: PAPER, border: "1px solid #EFE2C6", borderRadius: 9, overflow: "hidden" }}>
                <div style={{ height: 44, background: "linear-gradient(135deg,#FBEFD6,#F2E0BC)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26 }}>{e}</div>
                <div style={{ padding: "5px 7px 7px" }}>
                  <div style={{ fontFamily: SANS, fontSize: 10, fontWeight: 700, color: INK, lineHeight: 1.1 }}>{n}</div>
                  <div style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: GOLD, marginTop: 2 }}>{p}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, textAlign: "center" }}>
            <span style={{ display: "inline-block", background: "#E8A33A", color: "#3a2a0e", fontFamily: SANS, fontWeight: 700, fontSize: 13, padding: "8px 22px", borderRadius: 30, animation: "qcpulse 2s ease-in-out infinite" }}>Pedir ahora</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneComandador() {
  const prods: [string, string][] = [["Perro Pollo", "$4.000"], ["Hamb. clásica", "$4.000"], ["Papas fritas", "$3.000"], ["Pepito", "$11.500"]];
  const chips = ["Perros", "Hamburguesas", "Pepito"];
  return (
    <div style={{ width: "100%", maxWidth: 480, display: "flex", gap: 10 }}>
      {/* Carrito */}
      <div style={{ flex: "0 0 40%", background: PAPER, border: "1px solid #E6D9BF", borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 7, boxShadow: "0 12px 22px -12px rgba(80,55,15,.35)" }}>
        <div style={{ display: "flex", gap: 5 }}>
          <span style={{ flex: 1, textAlign: "center", fontFamily: SANS, fontSize: 9, fontWeight: 700, color: PAPER, background: "#211E18", borderRadius: 7, padding: "5px 0" }}>Retiro</span>
          <span style={{ flex: 1, textAlign: "center", fontFamily: SANS, fontSize: 9, fontWeight: 700, color: INKSOFT, background: "#F0E6D2", borderRadius: 7, padding: "5px 0" }}>Delivery</span>
        </div>
        <div style={{ fontFamily: SANS, fontSize: 8, fontWeight: 700, letterSpacing: 1, color: INKSOFT, textTransform: "uppercase", marginTop: 2 }}>Pedido</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: SANS, fontSize: 10, color: INK }}><span>1× Perro Pollo</span><span>$4.000</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: SANS, fontSize: 10, color: INK, animation: "qcrise 5s ease-in-out infinite" }}><span>1× Papas fritas</span><span>$3.000</span></div>
        <div style={{ flex: 1, minHeight: 8 }} />
        <div style={{ borderTop: "1px dashed #D9CBA9", paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: INK }}>Total</span><span style={{ fontFamily: DISP, fontSize: 16, fontWeight: 600, color: GOLD }}>$7.000</span></div>
        <div style={{ background: "#211E18", color: PAPER, textAlign: "center", fontFamily: SANS, fontSize: 10, fontWeight: 700, padding: "7px 0", borderRadius: 8 }}>Agregar al pedido</div>
      </div>
      {/* Productos */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
        <div style={{ background: PAPER, border: "1px solid #E6D9BF", borderRadius: 20, padding: "6px 12px", fontFamily: SANS, fontSize: 10, color: INKSOFT }}>🔍 Buscar producto…</div>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {chips.map((c, i) => <span key={c} style={{ fontFamily: SANS, fontSize: 9, fontWeight: 700, color: i === 0 ? "#3a2a0e" : INKSOFT, background: i === 0 ? "#E8A33A" : "#F0E6D2", borderRadius: 20, padding: "4px 10px" }}>{c}</span>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
          {prods.map(([n, p], i) => (
            <div key={n} style={{ background: PAPER, border: `1px solid ${i === 2 ? "#E8A33A" : "#E6D9BF"}`, borderRadius: 9, padding: "8px 9px", display: "flex", flexDirection: "column", gap: 4, animation: i === 2 ? "qcpulse 2s ease-in-out infinite" : undefined, boxShadow: i === 2 ? "0 8px 16px -8px rgba(216,138,31,.5)" : "none" }}>
              <span style={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, color: INK, lineHeight: 1.1 }}>{n}</span>
              <span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, color: GOLD }}>{p}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScenePayment() {
  return (
    <div style={{ width: 300, display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
      <div style={{ width: 260, height: 150, borderRadius: 16, background: "linear-gradient(135deg,#2B2620,#4A4236)", padding: 18, position: "relative", boxShadow: "0 18px 32px -16px rgba(0,0,0,.5)", animation: "qcfloat 3.5s ease-in-out infinite" }}>
        <div style={{ width: 42, height: 30, borderRadius: 6, background: "linear-gradient(135deg,#E8C87a,#C99a3a)" }} />
        <div style={{ position: "absolute", bottom: 42, left: 18, fontFamily: SANS, letterSpacing: 3, color: "#E9DFC9", fontSize: 16 }}>•••• •••• •••• 4028</div>
        <div style={{ position: "absolute", bottom: 16, left: 18, fontFamily: SANS, color: "#B8AE9C", fontSize: 11, letterSpacing: 1 }}>CLIENTE</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#1F9D57", display: "flex", alignItems: "center", justifyContent: "center", color: PAPER, fontSize: 23, animation: "qcpop 2.6s ease-in-out infinite" }}>✓</div>
        <span style={{ fontFamily: SANS, fontWeight: 700, color: INK, fontSize: 16 }}>Pago aprobado</span>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        {([["Webpay", "#E52F2F"], ["MercadoPago", "#009EE3"], ["Flow", "#12A594"]] as const).map(([n, c]) => (
          <span key={n} style={{ display: "flex", alignItems: "center", gap: 6, background: PAPER, border: "1px solid #E6D9BF", borderRadius: 20, padding: "5px 12px", fontFamily: SANS, fontSize: 12, fontWeight: 700, color: INK }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: c }} />{n}
          </span>
        ))}
      </div>
    </div>
  );
}

function SceneMap() {
  const path = "M40 212 C 100 180, 120 118, 182 120 S 286 92, 326 54";
  return (
    <div style={{ width: 360, height: 262, maxWidth: "100%", position: "relative", borderRadius: 16, overflow: "hidden", background: "linear-gradient(160deg,#EFE7D6,#E2D8C1)", border: "1px solid #E0D4B8" }}>
      <svg viewBox="0 0 360 262" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <g stroke="#D7CBAD" strokeWidth="10" fill="none" strokeLinecap="round">
          <line x1="0" y1="92" x2="360" y2="92" /><line x1="140" y1="0" x2="140" y2="262" />
          <line x1="0" y1="192" x2="360" y2="192" /><line x1="262" y1="0" x2="262" y2="262" />
        </g>
        <path d={path} stroke="#E8A33A" strokeWidth="4" fill="none" strokeDasharray="6 8" strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", left: 24, top: 196, fontSize: 22 }}>🏪</div>
      <div style={{ position: "absolute", left: 316, top: 36, fontSize: 22 }}>🏠</div>
      <div style={{ position: "absolute", left: 0, top: 0, fontSize: 26, animation: "qcdot 4.5s linear infinite", offsetPath: `path('${path}')`, offsetRotate: "0deg" } as React.CSSProperties}>🛵</div>
      <div style={{ position: "absolute", right: 10, bottom: 10, background: "#211E18", color: PAPER, fontFamily: SANS, fontSize: 11, padding: "6px 10px", borderRadius: 20, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#2ecc71", display: "inline-block", animation: "qcpulse 1.2s infinite" }} /> En vivo
      </div>
    </div>
  );
}

function SceneWhatsApp() {
  const msgs = [["Pedido recibido ✅", "12:01"], ["En preparación 👨‍🍳", "12:04"], ["En camino 🛵", "12:22"], ["Sigue tu pedido en el mapa", "12:22"]];
  return (
    <div style={{ width: 290, maxWidth: "100%" }}>
      <div style={{ background: "#0b141a", borderRadius: 20, padding: "14px 12px", boxShadow: "0 18px 36px -18px rgba(0,0,0,.6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 10, borderBottom: "1px solid #1f2c33" }}>
          <div style={{ width: 30, height: 30, borderRadius: "50%", background: "#1F9D57", display: "flex", alignItems: "center", justifyContent: "center", color: PAPER, fontWeight: 700, fontSize: 12 }}>TR</div>
          <div><div style={{ color: PAPER, fontFamily: SANS, fontSize: 13, fontWeight: 700 }}>Tu Restaurante</div><div style={{ color: "#8aa0a8", fontSize: 10 }}>en línea</div></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 10, minHeight: 170 }}>
          {msgs.map((m, i) => (
            <div key={i} style={{ alignSelf: "flex-end", maxWidth: "86%", background: "#075E54", color: "#eaf2ee", fontFamily: SANS, fontSize: 12.5, padding: "8px 10px", borderRadius: "12px 12px 2px 12px", animation: `qcrise 6s ease-in-out ${i * 0.55}s infinite` }}>
              {m[0]}<span style={{ display: "block", fontSize: 9, color: "#9fc3b4", textAlign: "right", marginTop: 2 }}>{m[1]} ✓✓</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScenePrinter() {
  const ticket = (
    <div style={{ width: 130, background: PAPER, borderRadius: "0 0 6px 6px", boxShadow: "0 14px 22px -12px rgba(0,0,0,.35)", padding: "12px 12px 16px" }}>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 11, color: INK, fontFamily: SANS }}>COMANDA #1042</div>
      <div style={{ borderTop: "1px dashed #CBB68C", margin: "6px 0" }} />
      {["1x Ramen Tonkotsu", "2x Gyoza", "1x Té verde"].map((t) => <div key={t} style={{ fontSize: 10, color: INK, marginBottom: 3, fontFamily: SANS }}>{t}</div>)}
      <div style={{ borderTop: "1px dashed #CBB68C", margin: "6px 0" }} />
      <div style={{ fontSize: 9, color: INKSOFT, textAlign: "center", fontFamily: SANS }}>Delivery · 12:24</div>
    </div>
  );
  return (
    <div style={{ width: 300, height: 262, position: "relative", display: "flex", justifyContent: "center" }}>
      {/* La comanda sale por la ranura (recortada por la máscara → aparece línea por línea) */}
      <div style={{ position: "absolute", top: 102, width: 130, height: 148, overflow: "hidden", display: "flex", justifyContent: "center" }}>
        <div style={{ width: 130, animation: "qcfeed 3.6s cubic-bezier(.45,0,.55,1) infinite" }}>{ticket}</div>
      </div>
      {/* Cuerpo de la impresora (tapa la parte de arriba de la ranura) */}
      <div style={{ position: "absolute", top: 42, width: 174, height: 74, background: "linear-gradient(180deg,#3a3630,#2B2620)", borderRadius: "14px 14px 8px 8px", boxShadow: "0 14px 28px -12px rgba(0,0,0,.5)" }}>
        <div style={{ position: "absolute", bottom: 6, left: 16, right: 16, height: 7, background: "#14110d", borderRadius: 4 }} />
        <div style={{ position: "absolute", top: 15, right: 16, width: 10, height: 10, borderRadius: "50%", background: "#2ecc71", animation: "qcpulse 1.4s infinite" }} />
        <div style={{ position: "absolute", top: 16, left: 16, fontFamily: SANS, color: "#B8AE9C", fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>COCINA</div>
      </div>
    </div>
  );
}

function SceneKds() {
  const tickets: [string, string, string][] = [["#1042", "04:12", "#E8A33A"], ["#1043", "02:30", "#7fd1a8"], ["#1044", "00:45", "#7fd1a8"]];
  return (
    <div style={{ width: "100%", maxWidth: 450, aspectRatio: "4 / 3", position: "relative", borderRadius: 14, overflow: "hidden", perspective: "640px", perspectiveOrigin: "50% 34%", background: "linear-gradient(180deg,#EFE4CC 0%,#EADDC2 52%)" }}>
      {/* pared del fondo con azulejos */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "56%", backgroundImage: "linear-gradient(rgba(120,95,45,0.09) 1px,transparent 1px),linear-gradient(90deg,rgba(120,95,45,0.09) 1px,transparent 1px)", backgroundSize: "34px 34px" }} />
      {/* piso de acero inoxidable en perspectiva (cuadrícula que converge al punto de fuga) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: "50%", bottom: 0, transform: "rotateX(62deg)", transformOrigin: "top center", backgroundColor: "#B4B9C1", backgroundImage: "linear-gradient(180deg,rgba(250,251,253,0.55),rgba(250,251,253,0) 45%,rgba(55,60,68,0.24))" }} />
      {/* sombra/junta donde la pared toca el piso */}
      <div style={{ position: "absolute", left: 0, right: 0, top: "calc(50% - 4px)", height: 8, background: "linear-gradient(180deg,rgba(40,44,50,0.22),transparent)" }} />

      {/* pantalla KDS montada en la pared */}
      <div style={{ position: "absolute", left: "50%", top: "7%", transform: "translateX(-50%)", width: "66%" }}>
        <div style={{ background: "#0d0f12", borderRadius: 14, padding: 8, border: "4px solid #2b2f36", boxShadow: "0 20px 30px -16px rgba(0,0,0,.6)" }}>
          <div style={{ background: "#14181c", borderRadius: 7, padding: 10, position: "relative", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 9 }}>
              <span style={{ fontFamily: SANS, color: "#7fd1a8", fontSize: 10, fontWeight: 700 }}>COCINA · 3 activos</span>
              <span style={{ fontFamily: SANS, color: "#6b7a82", fontSize: 9 }}>12:24</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
              {tickets.map(([n, t, c]) => (
                <div key={n} style={{ background: "#1e242a", border: `1px solid ${c}`, borderRadius: 6, padding: 7 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span style={{ color: "#dfe7ea", fontFamily: SANS, fontSize: 9, fontWeight: 700 }}>{n}</span><span style={{ color: c, fontFamily: SANS, fontSize: 9 }}>{t}</span></div>
                  {[0, 1, 2, 3].map((j) => <div key={j} style={{ height: 4, background: "#2c353c", borderRadius: 3, marginBottom: 4, width: `${92 - j * 16}%` }} />)}
                </div>
              ))}
            </div>
            <div style={{ position: "absolute", top: 0, bottom: 0, width: 60, background: "linear-gradient(90deg,transparent,rgba(127,209,168,.16),transparent)", animation: "qcsweep 3.6s linear infinite" }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneChart() {
  const bars = [42, 62, 50, 78, 95, 70, 88];
  return (
    <div style={{ width: 340, maxWidth: "100%" }}>
      <div style={{ background: PAPER, borderRadius: 14, padding: 16, border: "1px solid #E6D9BF", boxShadow: "0 16px 30px -16px rgba(80,55,15,.4)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
          <span style={{ fontFamily: SANS, fontWeight: 700, color: INK, fontSize: 13 }}>Ventas de la semana</span>
          <span style={{ fontFamily: SANS, color: "#1f9d57", fontSize: 12, fontWeight: 700 }}>▲ +18%</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 120 }}>
          {bars.map((h, i) => <div key={i} style={{ flex: 1, height: `${h}%`, borderRadius: "5px 5px 0 0", background: "linear-gradient(180deg,#E8A33A,#C9771A)", transformOrigin: "bottom", animation: `qcbar 3s ease-in-out ${i * 0.12}s infinite` }} />)}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <span key={i} style={{ flex: 1, textAlign: "center", fontFamily: SANS, fontSize: 10, color: INKSOFT }}>{d}</span>)}</div>
      </div>
    </div>
  );
}

/* ============================================================================
 * Mini-escenas animadas para los íconos de add-ons (mismo lenguaje visual que
 * las escenas grandes, pero compactas ~110px y de tamaño consistente). Nada de
 * "emoji sobre una placa": cada ícono es una pequeña escena construida.
 * ========================================================================== */
const MINISHADOW = "0 12px 24px -14px rgba(90,65,20,.4)";

function MiniLoyalty() {
  return (
    <div style={{ width: 128, height: 104, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 96, height: 60, borderRadius: 12, background: "linear-gradient(135deg,#C9771A,#E8A33A)", padding: "10px 11px", position: "relative", boxShadow: "0 12px 18px -8px rgba(180,110,20,.6)", animation: "qcfloat 3.8s ease-in-out infinite" }}>
        <div style={{ fontFamily: DISP, color: "#2a1c08", fontWeight: 600, fontSize: 11, lineHeight: 1 }}>Tu Restaurante</div>
        <div style={{ fontFamily: SANS, color: "#4a330f", fontSize: 7, marginTop: 2 }}>Miembro 2026</div>
        <div style={{ position: "absolute", bottom: 9, left: 11, display: "flex", gap: 3 }}>{[0, 1, 2, 3, 4].map((i) => <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: i < 3 ? "#2a1c08" : "rgba(42,28,8,.28)" }} />)}</div>
        <div style={{ position: "absolute", top: 8, right: 10, fontSize: 13, animation: "qcpulse 1.8s infinite" }}>★</div>
      </div>
    </div>
  );
}

function MiniQr() {
  const on = new Set([0, 1, 2, 3, 4, 5, 9, 10, 14, 15, 19, 20, 21, 22, 23, 24, 7, 12, 17]);
  return (
    <div style={{ width: 92, borderRadius: 16, background: "#211E18", padding: 7, boxShadow: MINISHADOW }}>
      <div style={{ background: PAPER, borderRadius: 11, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 8px", position: "relative", overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 2, width: 58 }}>
          {Array.from({ length: 25 }).map((_, i) => <div key={i} style={{ aspectRatio: "1", background: on.has(i) ? INK : "transparent", borderRadius: 1 }} />)}
        </div>
        <div style={{ fontFamily: SANS, fontSize: 7.5, color: INKSOFT, fontWeight: 700 }}>Escanea y pide</div>
        <div style={{ position: "absolute", left: 0, right: 0, height: 10, top: 6, background: "linear-gradient(180deg,rgba(216,138,31,.5),transparent)", animation: "qcscan 2.6s ease-in-out infinite" }} />
      </div>
    </div>
  );
}

function MiniMap() {
  const path = "M12 90 C 42 76, 48 40, 76 44 S 114 22, 130 12";
  return (
    <div style={{ width: 146, height: 104, maxWidth: "100%", position: "relative", borderRadius: 14, overflow: "hidden", background: "linear-gradient(160deg,#EFE7D6,#E2D8C1)", border: "1px solid #E0D4B8", boxShadow: MINISHADOW }}>
      <svg viewBox="0 0 146 104" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <g stroke="#D7CBAD" strokeWidth="6" fill="none" strokeLinecap="round">
          <line x1="0" y1="40" x2="146" y2="40" /><line x1="54" y1="0" x2="54" y2="104" />
          <line x1="0" y1="78" x2="146" y2="78" /><line x1="104" y1="0" x2="104" y2="104" />
        </g>
        <path d={path} stroke="#E8A33A" strokeWidth="3" fill="none" strokeDasharray="4 6" strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", left: 5, top: 80, fontSize: 14 }}>🏪</div>
      <div style={{ position: "absolute", left: 125, top: 2, fontSize: 14 }}>🏠</div>
      <div style={{ position: "absolute", left: 0, top: 0, fontSize: 18, animation: "qcdot 4.5s linear infinite", offsetPath: `path('${path}')`, offsetRotate: "0deg" } as React.CSSProperties}>🛵</div>
      <div style={{ position: "absolute", right: 5, bottom: 5, background: "#211E18", color: PAPER, fontFamily: SANS, fontSize: 8, fontWeight: 700, padding: "3px 7px", borderRadius: 20, display: "flex", alignItems: "center", gap: 4 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#2ecc71", display: "inline-block", animation: "qcpulse 1.2s infinite" }} /> En vivo
      </div>
    </div>
  );
}

function MiniKds() {
  const tk: [string, string][] = [["#42", "#E8A33A"], ["#43", "#7fd1a8"], ["#44", "#7fd1a8"]];
  return (
    <div style={{ width: 150, background: "#0d0f12", borderRadius: 12, padding: 7, border: "3px solid #2b2f36", boxShadow: MINISHADOW }}>
      <div style={{ background: "#14181c", borderRadius: 7, padding: 7, position: "relative", overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ fontFamily: SANS, color: "#7fd1a8", fontSize: 7.5, fontWeight: 700 }}>COCINA · 3</span>
          <span style={{ fontFamily: SANS, color: "#6b7a82", fontSize: 7 }}>12:24</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
          {tk.map(([n, c]) => (
            <div key={n} style={{ background: "#1e242a", border: `1px solid ${c}`, borderRadius: 4, padding: 4 }}>
              <div style={{ color: "#dfe7ea", fontFamily: SANS, fontSize: 7, fontWeight: 700, marginBottom: 3 }}>{n}</div>
              {[0, 1, 2].map((j) => <div key={j} style={{ height: 3, background: "#2c353c", borderRadius: 2, marginBottom: 2, width: `${88 - j * 20}%` }} />)}
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", top: 0, bottom: 0, width: 42, background: "linear-gradient(90deg,transparent,rgba(127,209,168,.16),transparent)", animation: "qcsweep 3.6s linear infinite" }} />
      </div>
    </div>
  );
}

function MiniStore() {
  const tiles = [0, 1, 2, 3, 4, 5];
  return (
    <div style={{ width: 150, background: PAPER, border: "1px solid #E6D9BF", borderRadius: 12, overflow: "hidden", boxShadow: MINISHADOW }}>
      <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 8px", borderBottom: "1px solid #EFE2C6" }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#E8A33A" }} />
        <div style={{ flex: 1, background: "#F7EFDD", borderRadius: 20, padding: "2px 8px", fontFamily: SANS, fontSize: 7.5, color: INKSOFT, display: "flex", alignItems: "center", gap: 3 }}>turestaurante.cl<span style={{ width: 1, height: 8, background: INK, display: "inline-block", animation: "qcblink 1s step-end infinite" }} /></div>
      </div>
      <div style={{ padding: 8, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
        {tiles.map((i) => (
          <div key={i} style={{ borderRadius: 6, overflow: "hidden", border: `1px solid ${i === 1 ? "#E8A33A" : "#EFE2C6"}`, animation: i === 1 ? "qcpulse 2.2s ease-in-out infinite" : undefined }}>
            <div style={{ height: 16, background: i % 2 ? "linear-gradient(135deg,#F2D7A0,#E8A33A)" : "linear-gradient(135deg,#EAD9BC,#D9BE90)" }} />
            <div style={{ padding: "3px 4px" }}><div style={{ height: 3, background: "#E4D6B8", borderRadius: 2, marginBottom: 2 }} /><div style={{ height: 3, width: "60%", background: "#E8A33A", borderRadius: 2 }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniMesa() {
  const on = new Set([0, 1, 2, 3, 4, 7, 8, 11, 12, 13, 14, 15, 6, 9]);
  return (
    <div style={{ width: 132, height: 104, position: "relative", borderRadius: 14, background: "linear-gradient(160deg,#F3EAD7,#E7DAC0)", border: "1px solid #E0D4B8", boxShadow: MINISHADOW, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 11, left: "50%", transform: "translateX(-50%)", width: 26, height: 8, borderRadius: 6, background: "#B99a6a" }} />
      <div style={{ position: "absolute", bottom: 11, left: "50%", transform: "translateX(-50%)", width: 26, height: 8, borderRadius: 6, background: "#B99a6a" }} />
      <div style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", width: 8, height: 26, borderRadius: 6, background: "#B99a6a" }} />
      <div style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", width: 8, height: 26, borderRadius: 6, background: "#B99a6a" }} />
      <div style={{ width: 66, height: 66, borderRadius: "50%", background: "radial-gradient(circle at 38% 32%,#C98A4A,#8a5a2c)", boxShadow: "0 10px 16px -8px rgba(0,0,0,.35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 32, height: 32, background: PAPER, borderRadius: 5, padding: 3, display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 1.5 }}>
          {Array.from({ length: 16 }).map((_, i) => <div key={i} style={{ aspectRatio: "1", background: on.has(i) ? INK : "transparent", borderRadius: 1 }} />)}
        </div>
      </div>
      <div style={{ position: "absolute", right: 5, bottom: 5, background: "#211E18", color: PAPER, fontFamily: SANS, fontSize: 8, fontWeight: 700, padding: "3px 7px", borderRadius: 20, animation: "qcpulse 2s infinite" }}>Mesa 4</div>
    </div>
  );
}

function MiniCombo() {
  return (
    <div style={{ width: 132, height: 104, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", width: 92, height: 76, animation: "qcfloat 4s ease-in-out infinite" }}>
        <div style={{ position: "absolute", left: 2, top: 20, width: 62, height: 42, borderRadius: 10, background: "linear-gradient(135deg,#EAD9BC,#D9BE90)", transform: "rotate(-9deg)", boxShadow: MINISHADOW }} />
        <div style={{ position: "absolute", left: 20, top: 10, width: 62, height: 42, borderRadius: 10, background: "linear-gradient(135deg,#F2D7A0,#E8A33A)", transform: "rotate(5deg)", boxShadow: MINISHADOW }} />
        <div style={{ position: "absolute", left: 10, top: 22, width: 62, height: 42, borderRadius: 10, background: PAPER, border: "1px solid #E7C98A", boxShadow: MINISHADOW, display: "flex", flexDirection: "column", gap: 4, padding: "9px 9px" }}>
          <div style={{ height: 4, width: "70%", background: "#E8A33A", borderRadius: 2 }} />
          <div style={{ height: 3, width: "92%", background: "#E4D6B8", borderRadius: 2 }} />
          <div style={{ height: 3, width: "80%", background: "#E4D6B8", borderRadius: 2 }} />
        </div>
        <div style={{ position: "absolute", right: -4, top: -6, width: 26, height: 26, borderRadius: "50%", background: "linear-gradient(135deg,#C9771A,#E8A33A)", color: "#2a1c08", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, boxShadow: "0 8px 14px -6px rgba(180,110,20,.6)", animation: "qcpulse 1.8s infinite" }}>★</div>
      </div>
    </div>
  );
}

function MiniPos() {
  return (
    <div style={{ width: 120, height: 104, position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 7 }}>
      <div style={{ width: 72, background: "linear-gradient(180deg,#3a3630,#2B2620)", borderRadius: "10px 10px 6px 6px", padding: "8px 8px 10px", boxShadow: MINISHADOW }}>
        <div style={{ background: "#14181c", borderRadius: 5, padding: "4px 6px", marginBottom: 6 }}>
          <div style={{ fontFamily: SANS, color: "#7fd1a8", fontSize: 8.5, fontWeight: 700, textAlign: "right" }}>$7.000</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 3 }}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} style={{ height: 7, background: "#4a453d", borderRadius: 2 }} />)}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 5, background: "#1F9D57", color: PAPER, fontFamily: SANS, fontSize: 9, fontWeight: 700, padding: "4px 11px", borderRadius: 20, animation: "qcpop 2.6s ease-in-out infinite" }}>✓ Cobrado</div>
    </div>
  );
}

function MiniBodega() {
  const boxes: [number, number][] = [[0, 34], [1, 54], [2, 42]];
  return (
    <div style={{ width: 124, height: 104, position: "relative", display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 7, paddingBottom: 10 }}>
      {boxes.map(([i, h]) => (
        <div key={i} style={{ width: 28, height: h, borderRadius: "4px 4px 2px 2px", background: "linear-gradient(135deg,#E0C79A,#C79A5E)", border: "1px solid #B98A4e", position: "relative", boxShadow: MINISHADOW }}>
          <div style={{ position: "absolute", top: "40%", left: 0, right: 0, height: 3, background: "rgba(120,80,30,.35)" }} />
          <div style={{ position: "absolute", top: 5, left: 5, right: 5, height: 7, background: PAPER, borderRadius: 2, opacity: 0.85 }} />
        </div>
      ))}
      <div style={{ position: "absolute", right: 6, top: 8, background: "#1F9D57", color: PAPER, fontFamily: SANS, fontSize: 8, fontWeight: 700, padding: "2px 7px", borderRadius: 10, animation: "qcpulse 2s infinite" }}>+12</div>
    </div>
  );
}

function MiniChart() {
  const bars = [40, 64, 52, 82, 70];
  return (
    <div style={{ width: 132, background: PAPER, borderRadius: 12, padding: "10px 11px", border: "1px solid #E6D9BF", boxShadow: MINISHADOW }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 7 }}>
        <span style={{ fontFamily: SANS, fontWeight: 700, color: INK, fontSize: 8.5 }}>Ventas</span>
        <span style={{ fontFamily: SANS, color: "#1f9d57", fontSize: 8.5, fontWeight: 700 }}>▲ +18%</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 52 }}>
        {bars.map((h, i) => <div key={i} style={{ flex: 1, height: `${h}%`, borderRadius: "3px 3px 0 0", background: "linear-gradient(180deg,#E8A33A,#C9771A)", transformOrigin: "bottom", animation: `qcbar 3s ease-in-out ${i * 0.12}s infinite` }} />)}
      </div>
    </div>
  );
}

function MiniCoupon() {
  return (
    <div style={{ width: 124, height: 96, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", background: "linear-gradient(135deg,#E8A33A,#C9771A)", borderRadius: 14, padding: "14px 20px", boxShadow: "0 12px 22px -10px rgba(180,110,20,.6)", animation: "qcfloat 3.8s ease-in-out infinite", border: "2px dashed rgba(253,251,246,.6)" }}>
        <div style={{ fontFamily: DISP, fontWeight: 600, color: "#2a1c08", fontSize: 22, lineHeight: 1 }}>30%<span style={{ fontSize: 10, fontFamily: SANS, fontWeight: 700 }}> OFF</span></div>
        <div style={{ fontFamily: SANS, fontSize: 7, fontWeight: 700, color: "#4a330f", letterSpacing: 1.5, marginTop: 3 }}>CUPÓN</div>
      </div>
    </div>
  );
}

function MiniSpark() {
  return (
    <div style={{ width: 104, height: 104, borderRadius: 20, background: "linear-gradient(135deg,#FBF2DF,#EFDFBE)", border: "1px solid #E7C98A", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: MINISHADOW, position: "relative", overflow: "hidden" }}>
      <div style={{ fontSize: 40, color: GOLD, animation: "qcfloat 3.6s ease-in-out infinite" }}>✦</div>
      <div style={{ position: "absolute", top: 0, bottom: 0, width: 40, background: "linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent)", animation: "qcsweep 3.6s linear infinite" }} />
    </div>
  );
}

const SCENES: Record<string, () => React.JSX.Element> = { browser: SceneBrowser, comandador: SceneComandador, payment: ScenePayment, map: SceneMap, whatsapp: SceneWhatsApp, printer: ScenePrinter, kds: SceneKds, chart: SceneChart };

type Feature = { id: string; scope: string; title: string; desc: string; scene: string; note?: string };
const FEATURES: Feature[] = [
  { id: "sitio", scope: "Incluido en todos los planes", title: "Sitio Web Propio", desc: "Tu propia tienda online en tu dominio —por ejemplo www.turestaurante.cl— con tus colores, tus fotos y tu logo. Tus clientes te compran directamente a ti, no a un marketplace que se queda con la comisión.", scene: "browser" },
  { id: "comandador", scope: "Incluido en todos los planes", title: "Comandador de pedidos", desc: "Toma y gestiona cada pedido en un solo lugar: elige productos del menú, aplica descuentos, cobra y despacha. Todo tu equipo trabaja sobre la misma pantalla, en tiempo real, y comanda sin errores.", scene: "comandador" },
  { id: "pagos", scope: "Incluido en todos los planes", title: "Pasarela de Pago", desc: "Cobras online con tarjeta a través de Webpay, MercadoPago o Flow, y el dinero llega directo a tu cuenta. El cliente paga antes de que prepares el pedido: sin manejo de efectivo, sin vueltos y sin cuentas por cobrar.", scene: "payment" },
  { id: "delivery", scope: "Incluido en todos los planes", title: "Delivery con seguimiento en vivo", desc: "Pide un repartidor externo de QuieroComer Delivery con un clic, o despacha con tu propia flota usando la app de repartidores propios. En ambos casos tu cliente sigue al repartidor en un mapa en tiempo real, con tu marca, igual que las apps de delivery de comida.", scene: "map" },
  { id: "whatsapp", scope: "Incluido en todos los planes", title: "WhatsApp automático", desc: "Apenas entra el pedido, el cliente recibe por WhatsApp la confirmación, el estado y el link para seguir su despacho. Todo automático, sin que tu equipo tenga que escribir nada.", scene: "whatsapp" },
  { id: "impresion", scope: "Incluido en todos los planes", title: "Impresión de comandas", desc: "La comanda se imprime sola en la cocina apenas entra el pedido. Tu equipo cocina sin copiar nada a mano ni mirar pantallas, con cero errores de transcripción en las horas peak.", scene: "printer", note: "Requiere una impresora térmica: puedes usar la que ya tienes o adquirir una." },
  { id: "kds", scope: "Incluido en todos los planes", title: "Pantalla de cocina (KDS)", desc: "Una pantalla que ordena los pedidos por estado y tiempo de espera, con colores de alerta. Menos papeles, menos errores y una cocina que avanza más rápido cuando hay mucha demanda.", scene: "kds" },
  { id: "datos", scope: "Incluido en todos los planes", title: "Cupones, encuestas y reportes", desc: "Crea descuentos y promociones para atraer clientes, pídeles su opinión automáticamente, y mira cuánto vendes, tus productos top y tus mejores clientes. Creces con datos, no con corazonadas.", scene: "chart" },
];

// Ícono identificador por add-on según su nombre: cada uno es una mini-escena
// animada construida (mismo lenguaje visual que las escenas grandes), sin emojis sueltos.
function AddonIcon({ name }: { name: string }) {
  const n = (name || "").toLowerCase();
  if (/loyal|fideliz|wallet|membres|punto|sello|cumple/.test(n)) return <MiniLoyalty />;
  if (/qr|carta/.test(n)) return <MiniQr />;
  if (/delivery|apps|repartidor|moto|rider|driver|despacho|flota|seguimiento/.test(n)) return <MiniMap />;
  if (/kds|pantalla|cocina/.test(n)) return <MiniKds />;
  if (/mesa|garz[oó]n|salón|salon|comedor/.test(n)) return <MiniMesa />;
  if (/combo|total|pack|completo|full|todo incluido/.test(n)) return <MiniCombo />;
  if (/pos|caja|cobro|terminal|punto de venta/.test(n)) return <MiniPos />;
  if (/bodega|inventario|stock|receta|insumo|merma/.test(n)) return <MiniBodega />;
  if (/web|tienda|online|ecommerce|sitio|dominio/.test(n)) return <MiniStore />;
  if (/report|estad[íi]stic|dato|anal[íi]tic|gr[áa]fic|venta/.test(n)) return <MiniChart />;
  if (/cup[oó]n|promo|descuento|oferta/.test(n)) return <MiniCoupon />;
  return <MiniSpark />;
}

export default function PresentacionPage() {
  const { isSuper } = useAdminSession();
  const router = useRouter();
  const [cfg, setCfg] = useState<PricingConfig | null>(null);
  const [idx, setIdx] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { fetch("/api/admin/pricing").then((r) => (r.ok ? r.json() : null)).then((d) => d && setCfg(d)).catch(() => {}); }, []);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  // Al cambiar de slide, vuelve el scroll arriba.
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [idx]);

  type Slide = { type: "cover" } | { type: "intro" } | { type: "feature"; f: Feature } | { type: "panorama"; items: PricePlan[] } | { type: "plan"; plan: PricePlan; i: number; total: number } | { type: "addons"; items: PricePlan[] } | { type: "category"; cat: PricingCategory; items: PricePlan[] } | { type: "costos" } | { type: "cierre" };
  // Agrupa planes/add-ons por sección (igual que la vista de admin): 2 por defecto + categorías custom.
  const customCats = cfg?.categories || [];
  const validSectionIds = new Set<string>(["__plans", "__addons", ...customCats.map((c) => c.id)]);
  const itemSectionId = (p: PricePlan, pool: "plans" | "addons") => (p.categoryId && validSectionIds.has(p.categoryId)) ? p.categoryId : (pool === "plans" ? "__plans" : "__addons");
  const allItems = cfg ? [...cfg.plans.map((p) => ({ p, pool: "plans" as const })), ...cfg.addons.map((p) => ({ p, pool: "addons" as const }))] : [];
  const itemsIn = (sid: string) => allItems.filter((x) => itemSectionId(x.p, x.pool) === sid).map((x) => x.p);
  // Precio efectivo: base + add-ons incluidos (con override), precio oferta y add-ons incluidos.
  const priceInfo = (p: PricePlan) => {
    const addonsSum = (p.includedAddons || []).reduce((s, id) => s + (p.addonPrices?.[id] ?? (cfg?.addons.find((a) => a.id === id)?.price || 0)), 0);
    const regular = p.price + addonsSum;
    const hasOffer = typeof p.offerPrice === "number" && p.offerPrice > 0 && p.offerPrice < regular;
    const incNames = (p.includedAddons || []).map((id) => cfg?.addons.find((a) => a.id === id)?.name).filter(Boolean) as string[];
    return { regular, main: hasOffer ? (p.offerPrice as number) : regular, hasOffer, incNames };
  };
  const priceLineBig = (p: PricePlan) => {
    const pi = priceInfo(p);
    return (
      <p style={{ fontFamily: DISP, fontSize: "clamp(1.4rem,2vw,2.1rem)", fontWeight: 600, color: GOLD, margin: 0, display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {p.priceFrom ? <span style={{ color: INKSOFT, fontFamily: SANS, fontSize: "0.45em", fontWeight: 600 }}>Desde</span> : null}
        {pi.hasOffer ? <span style={{ color: INKSOFT, fontFamily: SANS, fontSize: "0.6em", fontWeight: 500, textDecoration: "line-through" }}>{fmt(pi.regular)}</span> : null}
        <span>{fmt(pi.main)}<span style={{ color: INKSOFT, fontFamily: SANS, fontSize: "0.5em" }}> /mes</span></span>
      </p>
    );
  };
  const includesBlock = (p: PricePlan) => {
    const { incNames } = priceInfo(p);
    if (!incNames.length) return null;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(6px,0.8vw,10px)" }}>
        <p style={{ fontFamily: SANS, fontSize: "clamp(0.72rem,0.9vw,0.95rem)", color: GOLDT, margin: 0, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>Incluye</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "7px 9px" }}>
          {incNames.map((nm) => (
            <span key={nm} style={{ fontFamily: SANS, fontSize: "clamp(0.76rem,0.95vw,1.05rem)", fontWeight: 700, color: INK, background: "#FBF2DF", border: "1px solid #E7C98A", borderRadius: 999, padding: "5px 13px" }}>{nm}</span>
          ))}
        </div>
      </div>
    );
  };
  const slides: Slide[] = cfg ? [
    { type: "cover" }, { type: "intro" },
    ...FEATURES.map((f): Slide => ({ type: "feature", f })),
    ...(itemsIn("__plans").length ? [{ type: "panorama", items: itemsIn("__plans") } as Slide] : []),
    ...(itemsIn("__addons").length ? [{ type: "addons", items: itemsIn("__addons") } as Slide] : []),
    ...customCats.filter((c) => itemsIn(c.id).length).map((c): Slide => ({ type: "category", cat: c, items: itemsIn(c.id) })),
    ...(cfg.extras.length || cfg.implementation.length ? [{ type: "costos" } as Slide] : []),
  ] : [];

  const go = useCallback((d: number) => setIdx((i) => Math.max(0, Math.min(slides.length - 1, i + d))), [slides.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
      else if (e.key === "Escape" && !document.fullscreenElement) router.push("/admin/planes");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, router]);
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else containerRef.current?.requestFullscreen().catch(() => {}); };

  // Deslizar con el dedo en móvil (swipe horizontal).
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; touchStart.current = { x: t.clientX, y: t.clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => { const s = touchStart.current; touchStart.current = null; if (!s) return; const t = e.changedTouches[0]; const dx = t.clientX - s.x, dy = t.clientY - s.y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1); };

  if (!isSuper) return <div style={{ padding: 32, color: "#888" }}>Solo superadmin</div>;

  const slide = slides[idx];
  const onDark = slide && (slide.type === "cover" || slide.type === "cierre");
  const bg = slide && (slide.type === "cover" || slide.type === "cierre") ? INK : slide && (slide.type === "panorama" || slide.type === "addons") ? CREAM2 : CREAM;
  const wrap: React.CSSProperties = { width: "100%", maxWidth: 1320, display: "flex", flexDirection: "column" };
  const eyebrow = (t: string, dark = false) => <p style={{ fontFamily: SANS, fontSize: "clamp(0.8rem,1.1vw,1.05rem)", letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, color: dark ? GOLDB : GOLDT, margin: 0 }}>{t}</p>;

  const renderSlide = () => {
    if (!cfg || !slide) return null;

    if (slide.type === "cover") return (
      <div style={{ ...wrap, gap: "clamp(20px,3vh,40px)" }}>
        {eyebrow("QuieroComer · Planes 2026", true)}
        <h1 style={{ fontFamily: DISP, fontSize: "clamp(2.6rem,7vw,6.5rem)", fontWeight: 600, lineHeight: 1.03, color: CREAM, margin: 0 }}>Tu restaurante,<br /><span style={{ color: GOLDB }}>en una sola plataforma</span></h1>
        <p style={{ fontFamily: SANS, fontSize: "clamp(1.1rem,2vw,2rem)", color: "#CFC6B4", margin: 0, lineHeight: 1.35, maxWidth: 1050 }}>Sitio web propio, pedidos online, delivery con seguimiento en vivo, fidelización y punto de venta. Todo con tu marca.</p>
      </div>
    );

    if (slide.type === "intro") {
      const sp = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, style: { width: "56%", height: "56%" } };
      const items = [
        { t: "Tu propia marca", d: "Tu sitio y tu carta, con tus colores y tu dominio. No un marketplace.", icon: (<svg {...sp}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18" /></svg>) },
        { t: "Más margen", d: "Cobras online directo a tu cuenta, sin las altas comisiones de las apps.", icon: (<svg {...sp}><path d="M3 17l5-5 4 3 6-7" /><path d="M14 8h5v5" /></svg>) },
        { t: "Todo en un lugar", d: "Pedidos, delivery, cocina, fidelización y punto de venta, juntos.", icon: (<svg {...sp}><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.6" /><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.6" /><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.6" /><rect x="13" y="13" width="7.5" height="7.5" rx="1.6" /></svg>) },
      ];
      return (
        <div style={{ ...wrap, gap: "clamp(28px,4vh,52px)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{eyebrow("Qué es QuieroComer")}<h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,5vw,4.5rem)", fontWeight: 600, lineHeight: 1.05, color: INK, margin: 0 }}>Una plataforma hecha para que tu local venda más</h2></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: "clamp(16px,2vw,28px)" }}>
            {items.map((it) => (
              <div key={it.t} style={{ background: CARD, border: `1px solid ${CARDB}`, borderRadius: 20, padding: "clamp(22px,2.4vw,34px)", display: "flex", flexDirection: "column", gap: "clamp(12px,1.5vw,18px)", boxShadow: CARDSHADOW }}>
                <div style={{ display: "flex", alignItems: "center", gap: "clamp(12px,1.4vw,18px)" }}>
                  <div style={{ width: "clamp(44px,4.6vw,56px)", height: "clamp(44px,4.6vw,56px)", borderRadius: 14, background: "#FBF2DF", border: "1px solid #E7C98A", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: GOLD }}>{it.icon}</div>
                  <h3 style={{ fontFamily: DISP, fontSize: "clamp(1.3rem,2vw,2.2rem)", fontWeight: 600, color: INK, margin: 0, lineHeight: 1.1 }}>{it.t}</h3>
                </div>
                <p style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.4vw,1.5rem)", color: INKSOFT, margin: 0, lineHeight: 1.4 }}>{it.d}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (slide.type === "feature") {
      const { f } = slide;
      const Scene = SCENES[f.scene];
      return (
        <div style={{ ...wrap, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: "clamp(28px,4vw,64px)", justifyContent: "center" }}>
          <div style={{ flex: "1 1 320px", maxWidth: 580, minWidth: 280, display: "flex", justifyContent: "center" }}>
            <div style={{ width: "100%", maxWidth: 560, aspectRatio: "4 / 3", borderRadius: 24, background: "linear-gradient(160deg,#FDF4E3,#F4E6C9)", border: `1px solid ${CARDB}`, boxShadow: CARDSHADOW, position: "relative", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", padding: "clamp(16px,2.5vw,36px)" }}>
              {Scene && <Scene />}
            </div>
          </div>
          <div style={{ flex: "1 1 360px", minWidth: 300, display: "flex", flexDirection: "column", gap: "clamp(14px,2vh,24px)" }}>
            {eyebrow(f.scope)}
            <h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,4.2vw,3.8rem)", fontWeight: 600, lineHeight: 1.05, color: INK, margin: 0 }}>{f.title}</h2>
            <p style={{ fontFamily: SANS, fontSize: "clamp(1.1rem,1.6vw,1.65rem)", color: INKSOFT, margin: 0, lineHeight: 1.5, maxWidth: 620 }}>{f.desc}</p>
            {f.note && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, background: "#FBF2DF", border: "1px solid #E7C98A", borderRadius: 14, padding: "clamp(12px,1.4vw,16px) clamp(16px,1.8vw,22px)", maxWidth: 620 }}>
                <span style={{ fontSize: "clamp(1.2rem,1.6vw,1.6rem)" }}>🖨️</span>
                <p style={{ fontFamily: SANS, fontSize: "clamp(0.92rem,1.15vw,1.2rem)", color: INK, margin: 0, lineHeight: 1.4, fontWeight: 600 }}>{f.note}</p>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (slide.type === "panorama") return (
      <div style={{ ...wrap, gap: "clamp(12px,1.8vh,22px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{eyebrow(cfg.headings?.plansTitle || "Planes Ecommerce")}<h2 style={{ fontFamily: DISP, fontSize: "clamp(1.6rem,3.2vw,2.7rem)", fontWeight: 600, lineHeight: 1.04, color: INK, margin: 0 }}>Cada plan incluye al anterior</h2></div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : `repeat(${Math.min(slide.items.length, 4)},1fr)`, gap: "clamp(10px,1.2vw,18px)", alignItems: "stretch" }}>
          {slide.items.map((p) => {
            const hi = p.recommended === true || (!slide.items.some((pp) => pp.recommended) && /premium/i.test(p.name) && !/futuro/i.test(p.name));
            const tInk = hi ? CREAM : INK, tSub = hi ? "#CFC6B4" : INKSOFT, line = hi ? "#4A4236" : CARDB;
            const pi = priceInfo(p);
            return (
              <div key={p.id} style={{ background: hi ? "#2B2620" : CARD, border: `1px solid ${hi ? GOLD : CARDB}`, borderRadius: 18, padding: "clamp(16px,1.6vw,26px) clamp(14px,1.4vw,22px)", display: "flex", flexDirection: "column", gap: 8, boxShadow: CARDSHADOW }}>
                {hi ? eyebrow("Recomendado", true) : <div style={{ height: "clamp(0.8rem,1.1vw,1.05rem)" }} />}
                <h3 style={{ fontFamily: SANS, fontSize: "clamp(0.95rem,1.4vw,1.4rem)", fontWeight: 700, color: tInk, margin: 0 }}>{p.name}</h3>
                <p style={{ fontFamily: DISP, fontSize: "clamp(1.5rem,2.4vw,2.3rem)", fontWeight: 600, color: hi ? GOLDB : GOLD, margin: 0, lineHeight: 1 }}>{p.priceFrom ? <span style={{ fontFamily: SANS, fontSize: "0.4em", color: tSub, fontWeight: 600 }}>Desde </span> : null}{pi.hasOffer ? <span style={{ fontFamily: SANS, fontSize: "0.5em", color: tSub, fontWeight: 500, textDecoration: "line-through" }}>{fmt(pi.regular)} </span> : null}{fmt(pi.main)}<span style={{ fontFamily: SANS, fontSize: "0.42em", color: tSub, fontWeight: 500 }}> /mes</span></p>
                {p.subtitle && p.subtitle.trim() ? <p style={{ fontFamily: SANS, fontSize: "clamp(0.62rem,0.8vw,0.85rem)", color: tSub, margin: 0 }}>{p.subtitle.trim()}</p> : null}
                <div style={{ height: 1, background: line, margin: "6px 0 2px" }} />
                {p.features.map((f) => {
                  const fhi = (p.highlightedFeatures || []).some((x) => x.trim().toLowerCase() === f.trim().toLowerCase());
                  return (
                    <div key={f} style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
                      <span style={{ color: fhi ? GOLDB : GOLD, fontWeight: 900, fontSize: "clamp(0.8rem,1vw,1.05rem)", flexShrink: 0 }}>{fhi ? "★" : "✓"}</span>
                      <span style={{ fontFamily: SANS, fontSize: "clamp(0.8rem,1vw,1.1rem)", color: tInk, fontWeight: fhi ? 800 : 500, lineHeight: 1.25 }}>{f}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );

    if (slide.type === "plan") {
      const { plan, i, total } = slide;
      const impl = cfg.implementation.find((l) => l.label.trim().toLowerCase() === plan.name.trim().toLowerCase())?.price ?? null;
      const isNew = (f: string) => /ilimitad|pos |pos$|bodega|inventario/i.test(f);
      const prev = i > 0 ? cfg.plans[i - 1] : null;
      const prevSet = prev ? new Set(prev.features.map((x) => x.trim().toLowerCase())) : null;
      const shown = prevSet ? plan.features.filter((f) => !prevSet.has(f.trim().toLowerCase())) : plan.features;
      return (
        <div style={{ ...wrap, gap: "clamp(20px,3vh,36px)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 20, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {eyebrow(`Plan ${i + 1} de ${total} · Ecommerce`)}
              <h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,4.5vw,4rem)", fontWeight: 600, lineHeight: 1, color: INK, margin: 0 }}>{plan.name}</h2>
              <p style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.4vw,1.5rem)", color: INKSOFT, margin: 0 }}>{taglineFor(plan.name)}</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <p style={{ fontFamily: DISP, fontSize: "clamp(2.2rem,4.5vw,4rem)", fontWeight: 600, color: GOLD, margin: 0, lineHeight: 1 }}>{plan.priceFrom ? <span style={{ fontFamily: SANS, fontSize: "0.32em", color: INKSOFT, fontWeight: 600 }}>Desde </span> : null}{fmt(plan.price)}</p>
              <p style={{ fontFamily: SANS, fontSize: "clamp(0.85rem,1.1vw,1.15rem)", color: INKSOFT, margin: "4px 0 0" }}>por mes{impl != null ? ` · + ${fmt(impl)} implementación` : ""}</p>
            </div>
          </div>
          <div style={{ background: CARD, border: `1px solid ${CARDB}`, borderRadius: 20, padding: "clamp(22px,2.6vw,38px)", boxShadow: CARDSHADOW, display: "flex", flexDirection: "column", gap: "clamp(14px,2vh,22px)" }}>
            {prev && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, background: "#FBF2DF", border: "1px solid #E7C98A", borderRadius: 12, padding: "clamp(12px,1.4vw,18px) clamp(16px,1.8vw,24px)" }}>
                <span style={{ color: GOLD, fontWeight: 900, fontSize: "clamp(1.3rem,1.8vw,1.9rem)" }}>✚</span>
                <span style={{ fontFamily: SANS, fontSize: "clamp(1.1rem,1.5vw,1.7rem)", fontWeight: 700, color: INK }}>Todo lo del {prev.name}</span>
              </div>
            )}
            <p style={{ fontFamily: SANS, fontSize: "clamp(0.8rem,1vw,1rem)", letterSpacing: "0.12em", textTransform: "uppercase", fontWeight: 700, color: GOLDT, margin: 0 }}>{prev ? "Y además incluye" : "Qué incluye"}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: "clamp(10px,1.4vh,16px) clamp(24px,3vw,48px)" }}>
              {(prev ? shown : plan.features).map((f) => {
                const nw = prev ? true : isNew(f);
                return (
                  <div key={f} style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <span style={{ color: GOLD, fontWeight: 900, fontSize: "clamp(1.1rem,1.4vw,1.4rem)", flexShrink: 0, lineHeight: 1.2 }}>{nw ? "★" : "✓"}</span>
                    <span style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.3vw,1.5rem)", color: INK, fontWeight: nw ? 700 : 500, lineHeight: 1.25 }}>{f}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (slide.type === "addons") return (
      <div style={{ ...wrap, gap: "clamp(24px,3.5vh,40px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{eyebrow(cfg.headings?.addonsTitle || "Paquetes y add-ons")}<h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,4.5vw,4rem)", fontWeight: 600, lineHeight: 1.05, color: INK, margin: 0 }}>Súmale fidelización y carta digital</h2></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(360px,1fr))", gap: "clamp(16px,2vw,28px)" }}>
          {slide.items.map((p) => (
            <div key={p.id} style={{ background: CARD, border: `1px solid ${CARDB}`, borderRadius: 22, padding: "clamp(24px,2.4vw,36px)", display: "flex", flexDirection: "column", gap: "clamp(14px,1.6vw,20px)", boxShadow: CARDSHADOW }}>
              <div style={{ display: "flex", justifyContent: "center", padding: "6px 0 2px", minHeight: "clamp(80px,8vw,120px)", alignItems: "center" }}><AddonIcon name={p.name} /></div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <h3 style={{ fontFamily: DISP, fontSize: "clamp(1.4rem,2.2vw,2.3rem)", fontWeight: 600, color: INK, margin: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>{p.name}{p.comingSoon ? soonPill : null}</h3>
                {priceLineBig(p)}
              </div>
              {p.subtitle && p.subtitle.trim() ? <p style={{ fontFamily: SANS, fontSize: "clamp(0.78rem,0.95vw,1.05rem)", color: INKSOFT, margin: "-6px 0 0" }}>{p.subtitle.trim()}</p> : null}
              {includesBlock(p)}
              <div style={{ display: "grid", gridTemplateColumns: p.features.length > 4 ? "1fr 1fr" : "1fr", gap: "clamp(7px,0.9vw,12px) clamp(16px,2vw,28px)" }}>
                {p.features.map((f) => {
                  const fhi = (p.highlightedFeatures || []).some((x) => x.trim().toLowerCase() === f.trim().toLowerCase());
                  return (
                  <div key={f} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <span style={{ color: GOLD, fontWeight: 900, fontSize: "clamp(0.95rem,1.2vw,1.25rem)" }}>{fhi ? "★" : "✓"}</span>
                    <p style={{ fontFamily: SANS, fontSize: "clamp(0.9rem,1.15vw,1.3rem)", color: INK, margin: 0, fontWeight: fhi ? 800 : 400 }}>{f}</p>
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );

    if (slide.type === "category") return (
      <div style={{ ...wrap, gap: "clamp(24px,3.5vh,40px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{eyebrow(slide.cat.title || "Categoría")}{slide.cat.subtitle ? <h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,4.5vw,4rem)", fontWeight: 600, lineHeight: 1.05, color: INK, margin: 0 }}>{slide.cat.subtitle}</h2> : null}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: "clamp(16px,2vw,28px)", alignItems: "stretch" }}>
          {slide.items.map((p) => (
            <div key={p.id} style={{ background: CARD, border: `1px solid ${CARDB}`, borderRadius: 22, padding: "clamp(22px,2.2vw,34px)", display: "flex", flexDirection: "column", gap: "clamp(12px,1.4vw,18px)", boxShadow: CARDSHADOW }}>
              <div style={{ display: "flex", justifyContent: "center", padding: "2px 0 4px", minHeight: "clamp(80px,8vw,120px)", alignItems: "center" }}><AddonIcon name={p.name} /></div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <h3 style={{ fontFamily: DISP, fontSize: "clamp(1.4rem,2.2vw,2.3rem)", fontWeight: 600, color: INK, margin: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>{p.name}{p.comingSoon ? soonPill : null}</h3>
                {priceLineBig(p)}
              </div>
              {p.subtitle && p.subtitle.trim() ? <p style={{ fontFamily: SANS, fontSize: "clamp(0.78rem,0.95vw,1.05rem)", color: INKSOFT, margin: "-4px 0 0" }}>{p.subtitle.trim()}</p> : null}
              {includesBlock(p)}
              <div style={{ display: "grid", gridTemplateColumns: p.features.length > 4 ? "1fr 1fr" : "1fr", gap: "clamp(7px,0.9vw,12px) clamp(16px,2vw,28px)" }}>
                {p.features.map((f) => {
                  const fhi = (p.highlightedFeatures || []).some((x) => x.trim().toLowerCase() === f.trim().toLowerCase());
                  return (
                  <div key={f} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <span style={{ color: GOLD, fontWeight: 900, fontSize: "clamp(0.95rem,1.2vw,1.25rem)" }}>{fhi ? "★" : "✓"}</span>
                    <p style={{ fontFamily: SANS, fontSize: "clamp(0.9rem,1.15vw,1.3rem)", color: INK, margin: 0, fontWeight: fhi ? 800 : 400 }}>{f}</p>
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );

    if (slide.type === "costos") return (
      <div style={{ ...wrap, gap: "clamp(24px,3.5vh,44px)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{eyebrow("Implementación y otros cobros")}<h2 style={{ fontFamily: DISP, fontSize: "clamp(2rem,4.5vw,4rem)", fontWeight: 600, lineHeight: 1.05, color: INK, margin: 0 }}>Puesta en marcha y costos variables</h2></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(360px,1fr))", gap: "clamp(28px,4vw,56px)" }}>
          {cfg.implementation.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.5vw,1.5rem)", fontWeight: 700, color: GOLDT, margin: "0 0 6px" }}>Implementación · pago único</h3>
              {cfg.implementation.map((l) => (
                <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `1px solid ${CARDB}`, padding: "10px 0" }}>
                  <p style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.3vw,1.45rem)", color: INK, margin: 0 }}>{l.label}</p>
                  <p style={{ fontFamily: DISP, fontSize: "clamp(1.1rem,1.5vw,1.6rem)", fontWeight: 600, color: GOLD, margin: 0 }}>{fmt(l.price)}</p>
                </div>
              ))}
            </div>
          )}
          {cfg.extras.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.5vw,1.5rem)", fontWeight: 700, color: GOLDT, margin: "0 0 6px" }}>Otros cobros</h3>
              {cfg.extras.map((l) => (
                <div key={l.id} style={{ borderBottom: `1px solid ${CARDB}`, padding: "10px 0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <p style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.3vw,1.45rem)", color: INK, margin: 0 }}>{l.label}</p>
                    <p style={{ fontFamily: DISP, fontSize: "clamp(1.1rem,1.5vw,1.6rem)", fontWeight: 600, color: GOLD, margin: 0 }}>{fmt(l.price)}</p>
                  </div>
                  {l.note && <p style={{ fontFamily: SANS, fontSize: "clamp(0.8rem,1vw,1.1rem)", color: "#8F8575", margin: "4px 0 0" }}>{l.note}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );

    // cierre
    return (
      <div style={{ ...wrap, gap: "clamp(22px,3vh,40px)" }}>
        {eyebrow("El siguiente paso", true)}
        <h1 style={{ fontFamily: DISP, fontSize: "clamp(2.4rem,6vw,5.5rem)", fontWeight: 600, lineHeight: 1.04, color: CREAM, margin: 0 }}>Hagamos crecer<br />tu restaurante</h1>
        <p style={{ fontFamily: SANS, fontSize: "clamp(1.1rem,1.8vw,1.9rem)", color: "#CFC6B4", margin: 0, lineHeight: 1.4, maxWidth: 1000 }}>Tu marca, tus clientes, tus datos y toda tu operación en una sola plataforma. Elige el plan, nosotros lo dejamos andando.</p>
        <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: SANS, fontSize: "clamp(1rem,1.4vw,1.5rem)", fontWeight: 700, color: INK, background: GOLDB, padding: "14px 30px", borderRadius: 50 }}>Conversemos hoy</span>
          <span style={{ fontFamily: SANS, fontSize: "clamp(0.95rem,1.2vw,1.3rem)", color: "#8F8575" }}>quierocomer.com</span>
        </div>
      </div>
    );
  };

  const topBtn: React.CSSProperties = { border: "1px solid rgba(0,0,0,0.12)", background: "rgba(250,247,239,0.75)", color: INK, fontFamily: SANS, fontWeight: 700, fontSize: "0.82rem", borderRadius: 10, padding: "8px 14px", cursor: "pointer", backdropFilter: "blur(6px)" };
  const darkBtn = onDark ? { background: "rgba(255,253,247,0.14)", color: CREAM, border: "1px solid rgba(255,253,247,0.25)" } : {};

  return (
    <div ref={containerRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ position: "fixed", inset: 0, zIndex: 9999, background: bg, transition: "background 0.35s ease", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..700&family=DM+Sans:wght@400;500;700&display=swap');
@keyframes qcslide{from{opacity:0}to{opacity:1}}
.qc-scroll{scrollbar-width:none;-ms-overflow-style:none}
.qc-scroll::-webkit-scrollbar{width:0;height:0;display:none}
@keyframes qcfloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
@keyframes qcblink{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes qcrise{0%{opacity:0;transform:translateY(18px) scale(.98)}14%{opacity:1;transform:none}88%{opacity:1}100%{opacity:0;transform:translateY(-6px)}}
@keyframes qcbar{0%{transform:scaleY(.12)}55%{transform:scaleY(1)}100%{transform:scaleY(1)}}
@keyframes qcpop{0%{transform:scale(0);opacity:0}55%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
@keyframes qcpulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes qcdot{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes qcfeed{0%{transform:translateY(-100%);opacity:1}45%{transform:translateY(0);opacity:1}80%{transform:translateY(0);opacity:1}92%{transform:translateY(8%);opacity:0}100%{transform:translateY(-100%);opacity:0}}
@keyframes qcsweep{0%{transform:translateX(-120%)}100%{transform:translateX(560%)}}
@keyframes qcdrop{0%{transform:translateY(-56px);opacity:0}22%{opacity:1}50%{transform:translateY(0)}82%{transform:translateY(0);opacity:1}100%{transform:translateY(0);opacity:0}}
@keyframes qcscan{0%{transform:translateY(0);opacity:.9}50%{transform:translateY(46px);opacity:.9}50.01%{opacity:0}100%{transform:translateY(0);opacity:0}}`}</style>

      <div style={{ position: "absolute", top: 18, right: 18, display: "flex", gap: 10, zIndex: 2 }}>
        {!isMobile && <button onClick={toggleFull} style={{ ...topBtn, ...darkBtn }}>⤢ Pantalla completa</button>}
        <button onClick={() => router.push("/admin/planes")} aria-label="Cerrar" style={{ ...topBtn, ...darkBtn, ...(isMobile ? { padding: "8px 13px", fontSize: "1.05rem", lineHeight: 1 } : {}) }}>{isMobile ? "✕" : "✕ Cerrar"}</button>
      </div>

      <div ref={scrollRef} className="qc-scroll" style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
        <div key={idx} style={{ minHeight: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", padding: "76px clamp(28px,5vw,96px) 92px", animation: "qcslide 0.45s ease" }}>{cfg ? renderSlide() : <span style={{ fontFamily: DISP, color: GOLD }}>Cargando…</span>}</div>
      </div>

      <div style={{ position: "absolute", bottom: 20, left: 0, right: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 18, zIndex: 2 }}>
        <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", justifyContent: "center", maxWidth: "70vw" }}>
          {slides.map((_, i) => (
            <button key={i} onClick={() => setIdx(i)} aria-label={`Slide ${i + 1}`} style={{ width: i === idx ? 24 : 9, height: 9, borderRadius: 50, border: "none", cursor: "pointer", background: i === idx ? GOLD : (onDark ? "rgba(255,253,247,0.3)" : "rgba(0,0,0,0.18)"), transition: "width 0.25s ease", padding: 0 }} />
          ))}
        </div>
        {!isMobile && <span style={{ position: "absolute", right: "clamp(20px,4vw,48px)", fontFamily: SANS, fontSize: "0.85rem", fontWeight: 700, color: onDark ? "rgba(255,253,247,0.55)" : "rgba(0,0,0,0.45)" }}>{idx + 1} / {slides.length}</span>}
      </div>
    </div>
  );
}
