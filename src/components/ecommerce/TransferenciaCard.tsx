"use client";
// Datos para pagar por transferencia (dueño, dic 2026): en el checkout y en el seguimiento del pedido. Cada dato se copia
// con un toque, «Copiar todo» copia el bloque completo y, si hay WhatsApp del local, un botón manda el comprobante.
import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { textoTransferencia, type DatosTransferencia } from "@/lib/ecommerce/transferencia";

export default function TransferenciaCard({ datos, total, color, whatsappHref, titulo = "Datos para transferir", nota }: {
  datos: DatosTransferencia; total?: number; color: string; whatsappHref?: string | null; titulo?: string; nota?: string;
}) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const copiar = (k: string, v: string) => {
    const listo = () => { setCopiado(k); setTimeout(() => setCopiado((x) => (x === k ? null : x)), 1600); };
    try { navigator.clipboard.writeText(v).then(listo).catch(listo); } catch { listo(); }
  };
  const filas: [string, string, string][] = ([
    ["titular", "Titular", datos.titular], ["rut", "RUT", datos.rut], ["banco", "Banco", datos.banco],
    ["tipo", "Tipo de cuenta", datos.tipoCuenta], ["numero", "N° de cuenta", datos.numero], ["email", "Correo", datos.email],
    ...(total != null ? [["monto", "Monto", "$" + Math.round(total).toLocaleString("es-CL")]] : []),
  ] as [string, string, string][]).filter(([, , v]) => v);
  return (
    <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
        <p className="text-sm font-bold text-gray-800">{titulo}</p>
        <button type="button" onClick={() => copiar("todo", textoTransferencia(datos, total))}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap border"
          style={{ color, borderColor: color }}>
          {copiado === "todo" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{copiado === "todo" ? "Copiado" : "Copiar todo"}
        </button>
      </div>
      <div className="px-4 pb-2">
        {filas.map(([k, l, v]) => (
          <div key={k} className="flex items-center gap-3 py-2 border-t border-gray-100 first:border-t-0">
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-gray-400">{l}</p>
              <p className={`text-sm text-gray-800 truncate ${k === "numero" || k === "monto" ? "font-bold" : "font-medium"}`}>{v}</p>
            </div>
            <button type="button" aria-label={`Copiar ${l}`} onClick={() => copiar(k, k === "monto" ? String(Math.round(total || 0)) : v)}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-500 hover:bg-gray-50">
              {copiado === k ? <Check className="w-3.5 h-3.5" style={{ color }} /> : <Copy className="w-3.5 h-3.5" />}{copiado === k ? "Listo" : "Copiar"}
            </button>
          </div>
        ))}
      </div>
      {(nota || whatsappHref) && (
        <div className="px-4 pb-4 pt-1">
          {nota && <p className="text-xs text-gray-500 leading-relaxed mb-3">{nota}</p>}
          {whatsappHref && (
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white whitespace-nowrap" style={{ background: "#16A34A" }}>
              <MessageCircle className="w-4 h-4" />Enviar comprobante por WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  );
}
