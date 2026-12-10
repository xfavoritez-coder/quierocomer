"use client";
// Lista de beneficios de las páginas de activación (diseño A, dueño dic 2026): un solo bloque, ícono de línea a la
// izquierda y título + detalle al lado; 2 columnas en computador, 1 en celular. Los catálogos siguen guardando un
// emoji por beneficio: aquí se traduce a un ícono de línea (si no hay equivalente, se muestra el emoji).
import type { ReactNode } from "react";
import {
  BarChart3, CreditCard, Users, Receipt, Bell, Bike, Link2, Map as MapIcon, Gift, Timer, Coins, Store, Ticket, QrCode, Zap, Hourglass,
  Megaphone, MessageCircle, Hand, Tag, Sparkles, Star, ShoppingBag, Smartphone, Camera, Cake, Flame, Search, Mail, Handshake,
  ChefHat, Banknote, Package, CookingPot, ShoppingCart, Truck, ClipboardList, Trash2, TrendingUp, Landmark, Calculator, Settings,
  Monitor, CheckCircle2, Globe, Lock, Repeat, type LucideIcon,
} from "lucide-react";

const ICONOS: Record<string, LucideIcon> = {
  "📊": BarChart3, "💳": CreditCard, "👥": Users, "🧾": Receipt, "🔔": Bell, "🛵": Bike, "🔗": Link2, "🗺️": MapIcon, "🗺": MapIcon,
  "🎁": Gift, "⏱️": Timer, "⏱": Timer, "💰": Coins, "🏪": Store, "🎟️": Ticket, "🎟": Ticket, "🔳": QrCode, "⚡": Zap,
  "⏳": Hourglass, "📣": Megaphone, "💬": MessageCircle, "🙋": Hand, "🏷️": Tag, "🏷": Tag, "✨": Sparkles, "⭐": Star,
  "🛍️": ShoppingBag, "🛍": ShoppingBag, "📲": Smartphone, "📷": Camera, "🎂": Cake, "🔥": Flame, "🔎": Search, "🔍": Search,
  "✉️": Mail, "✉": Mail, "🤝": Handshake, "👩‍🍳": ChefHat, "💵": Banknote, "📦": Package, "🥘": CookingPot, "🛒": ShoppingCart,
  "🚚": Truck, "📋": ClipboardList, "🗑️": Trash2, "🗑": Trash2, "📈": TrendingUp, "🏦": Landmark, "🧮": Calculator,
  "⚙️": Settings, "⚙": Settings, "🖥️": Monitor, "🖥": Monitor, "✅": CheckCircle2, "🌐": Globe, "🔒": Lock, "🔁": Repeat,
};

export function IconoBeneficio({ e }: { e: string }) {
  const I = ICONOS[e] || ICONOS[e.replace(/️/g, "")];
  return <i className="bn-i" aria-hidden="true">{I ? <I strokeWidth={1.8} /> : <span>{e}</span>}</i>;
}

export default function Beneficios({ items }: { items: [string, string, ReactNode][] }) {
  return (
    <div className="bn">
      <style>{`.q .bn{background:#fff;border:1px solid var(--pline,#ECE7DF);border-radius:20px;overflow:hidden;display:grid;grid-template-columns:1fr 1fr}
.q .bn>div{display:flex;gap:14px;align-items:flex-start;padding:18px 20px;border-top:1px solid #F1ECE4}
.q .bn>div:nth-child(-n+2){border-top:0}.q .bn>div:nth-child(even){border-left:1px solid #F1ECE4}
.q .bn>div:last-child:nth-child(odd){grid-column:1/-1}
.q .bn-i{flex:none;width:40px;height:40px;border-radius:12px;background:#FFF4D6;color:#C98500;display:grid;place-items:center;font-style:normal;font-size:19px}
.q .bn-i svg{width:20px;height:20px}
.q .bn b{display:block;font-size:15.5px;font-weight:700;color:var(--ink,#3B3632);letter-spacing:-.01em;margin:1px 0 3px}
.q .bn p{margin:0;font-size:13.5px;line-height:1.45;color:var(--ink2,#78716C)}
@media(max-width:640px){.q .bn{grid-template-columns:1fr}.q .bn>div:nth-child(2){border-top:1px solid #F1ECE4}.q .bn>div:nth-child(even){border-left:0}.q .bn>div{padding:16px 18px}}`}</style>
      {items.map(([e, a, b]) => (
        <div key={a}><IconoBeneficio e={e} /><div><b>{a}</b><p>{b}</p></div></div>
      ))}
    </div>
  );
}
