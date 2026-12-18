"use client";
// ═══════════════════════════════════════════════════════════
//  Diseño QuieroComer para el checkout cuando se llega desde el
//  marketplace (/demo → /ecommerce/<local>/checkout?qc=1).
//  Solo cambia la apariencia (fondo, letra, tarjetas, botón);
//  el pago, los datos y el pedido son exactamente los mismos.
//  Se activa con la clase "qc-mkt" en el contenedor del checkout.
// ═══════════════════════════════════════════════════════════
export default function QcSkin() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}

const CSS = `
.qc-mkt{background:#FAFAF9;color:#57534E;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.qc-mkt header{box-shadow:none !important;border-bottom:1px solid #F1EFEE}
.qc-mkt-back{background:#F5F5F4}
.qc-mkt-back:hover{background:#EFEDEA}
.qc-mkt-t{margin:0;font-size:17px;font-weight:800;letter-spacing:-.01em;color:#44403C;line-height:1.2}
.qc-mkt-s{margin:1px 0 0;font-size:12.5px;color:#A8A29E;line-height:1.3}
.qc-mkt .text-gray-900{color:#44403C !important}
.qc-mkt .text-gray-800{color:#44403C !important}
.qc-mkt .text-gray-700{color:#57534E !important}
.qc-mkt .text-gray-600{color:#57534E !important}
.qc-mkt .text-gray-500{color:#78716C !important}
.qc-mkt .text-gray-400{color:#A8A29E !important}
.qc-mkt .bg-gray-50{background:#FAFAF9 !important}
.qc-mkt .bg-gray-100{background:#F5F5F4 !important}
.qc-mkt .border-gray-100{border-color:#F1EFEE !important}
.qc-mkt .border-gray-200{border-color:#E7E5E4 !important}
.qc-mkt section.bg-white{border:1px solid #E7E5E4 !important;box-shadow:none !important;border-radius:18px !important}
.qc-mkt h2.font-black{font-weight:700 !important;font-size:15px !important;color:#44403C !important}
.qc-mkt .font-black{font-weight:800}
.qc-mkt input:not([type=checkbox]):not([type=radio]),.qc-mkt textarea{font-size:16px !important;border-radius:12px !important}
.qc-mkt-pay{border-radius:999px !important;font-weight:700 !important;font-size:15.5px !important;box-shadow:0 8px 22px rgba(254,172,1,.28) !important}
`;
