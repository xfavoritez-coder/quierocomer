"use client";
// Lista de beneficios de las páginas de activación (diseño A, dueño dic 2026): un solo bloque, ícono de línea a la
// izquierda y título + detalle al lado; 2 columnas en computador, 1 en celular. Los catálogos siguen guardando un
// emoji por beneficio: aquí se traduce a un ícono de línea (si no hay equivalente, se muestra el emoji).
import type { ReactNode } from "react";
import {
  BarChart3, CreditCard, Users, Receipt, Bell, Bike, Link2, Map as MapIcon, Gift, Timer, Coins, Store, Ticket, QrCode, Zap, Hourglass,
  Megaphone, MessageCircle, Hand, Tag, Sparkles, Star, ShoppingBag, Smartphone, Camera, Cake, Flame, Search, Mail, Handshake,
  ChefHat, Banknote, Package, CookingPot, ShoppingCart, Truck, ClipboardList, Trash2, TrendingUp, Landmark, Calculator, Settings,
  Monitor, CheckCircle2, Globe, Lock, Repeat, CalendarDays, Armchair, type LucideIcon,
} from "lucide-react";

const ICONOS: Record<string, LucideIcon> = {
  "📊": BarChart3, "💳": CreditCard, "👥": Users, "🧾": Receipt, "🔔": Bell, "🛵": Bike, "🔗": Link2, "🗺️": MapIcon, "🗺": MapIcon,
  "🎁": Gift, "⏱️": Timer, "⏱": Timer, "💰": Coins, "🏪": Store, "🎟️": Ticket, "🎟": Ticket, "🔳": QrCode, "⚡": Zap,
  "⏳": Hourglass, "📣": Megaphone, "💬": MessageCircle, "🙋": Hand, "🏷️": Tag, "🏷": Tag, "✨": Sparkles, "⭐": Star,
  "🛍️": ShoppingBag, "🛍": ShoppingBag, "📲": Smartphone, "📷": Camera, "🎂": Cake, "🔥": Flame, "🔎": Search, "🔍": Search,
  "✉️": Mail, "✉": Mail, "🤝": Handshake, "👩‍🍳": ChefHat, "💵": Banknote, "📦": Package, "🥘": CookingPot, "🛒": ShoppingCart,
  "🚚": Truck, "📋": ClipboardList, "🗑️": Trash2, "🗑": Trash2, "📈": TrendingUp, "🏦": Landmark, "🧮": Calculator,
  "⚙️": Settings, "⚙": Settings, "🖥️": Monitor, "🖥": Monitor, "✅": CheckCircle2, "🌐": Globe, "🔒": Lock, "🔁": Repeat,
  "📅": CalendarDays, "📆": CalendarDays, "🪑": Armchair,
};

export function IconoBeneficio({ e }: { e: string }) {
  const I = ICONOS[e] || ICONOS[e.replace(/️/g, "")];
  return <i className="bn-i" aria-hidden="true">{I ? <I strokeWidth={1.8} /> : <span>{e}</span>}</i>;
}

/**
 * Siempre simétrico (dueño, dic 2026): número par → 2 columnas (3 y 3); múltiplo de 3 impar → 3 columnas en una fila;
 * otro número impar → se quita el último para no dejar uno suelto. En pantallas angostas, 1 columna.
 * Ojo: el <style> va fuera de la grilla para que no cuente como hijo en los bordes.
 */
export default function Beneficios({ items }: { items: [string, string, ReactNode][] }) {
  const n = items.length;
  const lista = n > 1 && n % 2 === 1 && n % 3 !== 0 ? items.slice(0, n - 1) : items;
  const cols = lista.length % 2 === 0 ? 2 : lista.length % 3 === 0 && lista.length > 1 ? 3 : 1;
  return (
    <div className="bn-w">
      <style>{`.q .bn-w{container-type:inline-size}
.q .bn{background:#fff;border:1px solid var(--pline,#ECE7DF);border-radius:20px;overflow:hidden;display:grid}
.q .bn.c2{grid-template-columns:1fr 1fr}.q .bn.c3{grid-template-columns:1fr 1fr 1fr}.q .bn.c1{grid-template-columns:1fr}
.q .bn>div{display:flex;gap:14px;align-items:flex-start;padding:18px 20px}
.q .bn>div.t{border-top:1px solid #F1ECE4}.q .bn>div.l{border-left:1px solid #F1ECE4}
.q .bn-i{flex:none;width:40px;height:40px;border-radius:12px;background:#FFF4D6;color:#C98500;display:grid;place-items:center;font-style:normal;font-size:19px}
.q .bn-i svg{width:20px;height:20px}
.q .bn b{display:block;font-size:15.5px;font-weight:700;color:var(--ink,#3B3632);letter-spacing:-.01em;margin:1px 0 3px}
.q .bn p{margin:0;font-size:13.5px;line-height:1.45;color:var(--ink2,#78716C)}
.q .bn.c3>div{flex-direction:column;gap:12px}
@container (max-width:720px){.q .bn.c3{grid-template-columns:1fr}.q .bn.c3>div{flex-direction:row;gap:14px}.q .bn.c3>div.l{border-left:0}.q .bn.c3>div:not(:first-child){border-top:1px solid #F1ECE4}}
@container (max-width:600px){.q .bn.c2,.q .bn.c3{grid-template-columns:1fr}.q .bn>div.l{border-left:0}.q .bn>div:not(:first-child){border-top:1px solid #F1ECE4}.q .bn>div{padding:16px 18px}}`}</style>
      <div className={`bn c${cols}`}>
        {lista.map(([e, a, b], i) => (
          <div key={a} className={`${i >= cols ? "t" : ""}${i % cols ? " l" : ""}`.trim() || undefined}><IconoBeneficio e={e} /><div><b>{a}</b><p>{b}</p></div></div>
        ))}
      </div>
    </div>
  );
}
