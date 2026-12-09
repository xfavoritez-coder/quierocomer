"use client";
// Soporte (dueño, dic 2026): todo llega por WhatsApp. Sin formulario: un botón grande para escribir y temas
// rápidos que abren WhatsApp con el mensaje listo (incluye el nombre del local para saber quién escribe).
import { Bike, BookOpen, CreditCard, Monitor, Plug, MessageCircle, ChevronRight, Camera, Store } from "lucide-react";
import { V2Styles } from "@/components/v2/ui";
import { usePanelSession } from "@/lib/admin/usePanelSession";

const NUMERO = "56999946208";
const NUMERO_TXT = "+56 9 9994 6208";

const TEMAS: { icon: React.ReactNode; t: string; d: string; msg: string }[] = [
  { icon: <Bike />, t: "Pedidos y delivery", d: "Un pedido, la tienda online o los repartos", msg: "un pedido o el delivery" },
  { icon: <BookOpen />, t: "Mi carta", d: "Platos, precios, fotos y la carta QR", msg: "mi carta" },
  { icon: <Monitor />, t: "Punto de venta y caja", d: "Ventas, mesas, boletas y cierre de caja", msg: "el punto de venta o la caja" },
  { icon: <CreditCard />, t: "Pagos y suscripción", d: "Tu plan, cobros y módulos", msg: "mi plan o un pago" },
  { icon: <Plug />, t: "Integraciones", d: "Toteat, apps de delivery y otras conexiones", msg: "una integración" },
  { icon: <MessageCircle />, t: "Otra consulta", d: "Cualquier otra duda o idea", msg: "otra consulta" },
];

function WhatsAppIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export default function AyudaPage() {
  const { restaurants, selectedRestaurantId } = usePanelSession();
  const local = restaurants.find((r) => r.id === selectedRestaurantId) || restaurants[0];
  const nombre = local ? [local.name, (local as { branchName?: string | null }).branchName].filter(Boolean).join(" · ") : "";
  const wa = (tema?: string) => `https://wa.me/${NUMERO}?text=${encodeURIComponent(`Hola, ${nombre ? `soy de ${nombre}. ` : ""}Necesito ayuda${tema ? ` con ${tema}` : ""}.`)}`;

  return (
    <div className="q sp"><V2Styles />
      <h1 className="q-h1">Soporte</h1>
      <p className="q-lead">Escríbenos por WhatsApp y te responde una persona del equipo de QuieroComer.</p>

      <a className="sp-hero" href={wa()} target="_blank" rel="noopener noreferrer">
        <span className="sp-ic"><WhatsAppIcon size={30} /></span>
        <span className="sp-ht"><b>Hablar con soporte</b><small>WhatsApp · {NUMERO_TXT}</small></span>
        <span className="sp-go">Abrir WhatsApp<ChevronRight /></span>
      </a>

      <h2 className="sp-h2">¿Sobre qué necesitas ayuda?</h2>
      <div className="sp-temas">
        {TEMAS.map((x) => (
          <a key={x.t} className="sp-tema" href={wa(x.msg)} target="_blank" rel="noopener noreferrer">
            <span className="sp-ti">{x.icon}</span>
            <span className="sp-tt"><b>{x.t}</b><small>{x.d}</small></span>
            <ChevronRight className="sp-ch" />
          </a>
        ))}
      </div>

      <div className="sp-tips">
        <div><Camera /><span><b>Manda una captura</b> de lo que ves: así lo resolvemos más rápido.</span></div>
        <div><Store /><span><b>El mensaje ya va con el nombre de tu local</b>, no tienes que explicar quién eres.</span></div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.sp{max-width:760px}
.sp-hero{display:flex;align-items:center;gap:16px;margin:18px 0 26px;padding:22px 22px;border-radius:20px;text-decoration:none;color:#fff;
  background:radial-gradient(120% 140% at 0% 0%,#2FD06B 0%,#1FAF55 55%,#178F45 100%);box-shadow:0 14px 34px -14px rgba(23,143,69,.55);transition:transform .15s,box-shadow .15s}
.sp-hero:hover{transform:translateY(-1px);box-shadow:0 18px 40px -14px rgba(23,143,69,.6)}
.sp-ic{width:58px;height:58px;border-radius:16px;background:rgba(255,255,255,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);display:grid;place-items:center;flex:none}
.sp-ht{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.sp-ht b{font-size:20px;font-weight:800;letter-spacing:-.02em}.sp-ht small{font-size:14px;opacity:.9}
.sp-go{flex:none;display:inline-flex;align-items:center;gap:4px;height:44px;padding:0 14px 0 18px;border-radius:12px;background:#fff;color:#178F45;font-weight:800;font-size:15px;white-space:nowrap}
.sp-go svg{width:18px;height:18px}
.sp-h2{margin:0 0 12px;font-size:16px;font-weight:800;color:var(--ink)}
.sp-temas{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sp-tema{display:flex;align-items:center;gap:13px;padding:14px 14px;border-radius:16px;background:#fff;border:1px solid var(--line);text-decoration:none;color:inherit;transition:border-color .15s,box-shadow .15s,transform .15s}
.sp-tema:hover{border-color:#BFE8CF;box-shadow:0 6px 18px -10px rgba(23,143,69,.35);transform:translateY(-1px)}
.sp-ti{width:42px;height:42px;border-radius:12px;background:#FFF1D1;color:#C98500;display:grid;place-items:center;flex:none}.sp-ti svg{width:20px;height:20px}
.sp-tt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sp-tt b{font-size:15px;color:var(--ink)}.sp-tt small{font-size:13px;color:var(--ink3);line-height:1.35}
.sp-ch{width:18px;height:18px;color:#A8A29E;flex:none}
.sp-tips{display:flex;flex-direction:column;gap:10px;margin-top:22px;padding:16px 18px;border-radius:16px;background:#F7F6F3}
.sp-tips>div{display:flex;align-items:flex-start;gap:11px;font-size:14px;color:var(--ink2);line-height:1.4}
.sp-tips svg{width:18px;height:18px;color:#57534E;flex:none;margin-top:1px}.sp-tips b{color:var(--ink)}
@media(max-width:640px){
  .sp-hero{flex-wrap:wrap;gap:14px;padding:18px;margin:14px 0 22px}
  .sp-ic{width:52px;height:52px}.sp-ht b{font-size:18px}
  .sp-go{width:100%;justify-content:center;height:48px;font-size:16px}
  .sp-temas{grid-template-columns:1fr}
}
`;
