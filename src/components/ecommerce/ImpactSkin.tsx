"use client";
// ═══════════════════════════════════════════════════════════
//  "Skin" oscuro del tema Impact: remapea las clases claras de
//  Tailwind que usan los sub-componentes de flujo (CartDrawer,
//  ProductModal, DeliveryModal, CustomerMenu, CheckoutForm) a la
//  paleta oscura, sin tener que reescribir cada componente.
//  Se activa envolviendo el árbol en un contenedor con class "qc-impact".
// ═══════════════════════════════════════════════════════════
export default function ImpactSkin() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}

const CSS = `
.qc-impact{color:#f0f0f0;color-scheme:dark}
/* Modal «¿Cómo quieres tu pedido?»: la opción elegida va sutil (tinte + borde del color);
   lo único sólido es el botón Confirmar. */
.qc-impact .qc-dm-tab{background:rgba(255,255,255,0.04) !important;border-color:rgba(255,255,255,0.12) !important;color:#9a9a9a !important}
.qc-impact .qc-dm-tab.on{background:color-mix(in srgb,var(--carta-accent) 14%,transparent) !important;border-color:color-mix(in srgb,var(--carta-accent) 60%,transparent) !important;color:#fff !important}
.qc-impact .qc-dm-ok{border-radius:999px !important;padding-top:14px !important;padding-bottom:14px !important;font-size:15px !important;background:color-mix(in srgb,var(--carta-accent) 36%,rgba(255,255,255,0.10)) !important;border:1px solid color-mix(in srgb,var(--carta-accent) 45%,rgba(255,255,255,0.22)) !important;box-shadow:inset 0 1px 0 rgba(255,255,255,0.3),0 10px 26px color-mix(in srgb,var(--carta-accent) 28%,rgba(0,0,0,0.4)) !important;text-shadow:0 1px 6px rgba(0,0,0,0.35)}
.qc-impact .bg-white{background:#1a1a1a !important}
.qc-impact .bg-gray-50{background:#151515 !important}
.qc-impact .bg-gray-100{background:#242424 !important}
.qc-impact .bg-gray-200{background:#2e2e2e !important}
.qc-impact .bg-gray-900{background:#000 !important}
.qc-impact .hover\\:bg-gray-50:hover{background:#222 !important}
.qc-impact .hover\\:bg-gray-100:hover{background:#2a2a2a !important}
.qc-impact .text-gray-900{color:#f5f5f5 !important}
.qc-impact .text-gray-800{color:#ededed !important}
.qc-impact .text-gray-700{color:#d5d5d5 !important}
.qc-impact .text-gray-600{color:#b5b5b5 !important}
.qc-impact .text-gray-500{color:#9a9a9a !important}
.qc-impact .text-gray-400{color:#7c7c7c !important}
.qc-impact .text-gray-300{color:#5a5a5a !important}
.qc-impact .border-gray-50,
.qc-impact .border-gray-100{border-color:#262626 !important}
.qc-impact .border-gray-200{border-color:#333 !important}
.qc-impact .divide-gray-100 > * + *{border-color:#262626 !important}
.qc-impact .divide-gray-200 > * + *{border-color:#333 !important}
.qc-impact input:not([type=checkbox]):not([type=radio]),
.qc-impact textarea,
.qc-impact select{background:#222 !important;color:#f0f0f0 !important;border-color:#333 !important}
.qc-impact input::placeholder,
.qc-impact textarea::placeholder{color:#777 !important}
.qc-impact .bg-green-50{background:rgba(34,197,94,0.14) !important}
.qc-impact .text-green-600,.qc-impact .text-green-700{color:#4ade80 !important}
.qc-impact .border-green-400{border-color:rgba(34,197,94,0.5) !important}
.qc-impact .bg-red-50{background:rgba(239,68,68,0.14) !important}
.qc-impact .border-red-200{border-color:rgba(239,68,68,0.4) !important}
.qc-impact .text-red-700{color:#f87171 !important}
.qc-impact .shadow-sm,.qc-impact .shadow,.qc-impact .shadow-md,.qc-impact .shadow-lg,.qc-impact .shadow-xl,.qc-impact .shadow-2xl{box-shadow:0 8px 30px rgba(0,0,0,0.5) !important}
/* Variantes con opacidad, degradados y tonos que no estaban cubiertos (carrito, checkout, sugerencias). */
.qc-impact .bg-gray-50\\/50,.qc-impact .bg-gray-50\\/60,.qc-impact .bg-gray-50\\/70,.qc-impact .bg-gray-50\\/80{background:rgba(255,255,255,0.035) !important}
.qc-impact .from-gray-50.bg-gradient-to-b{background:rgba(255,255,255,0.03) !important}
.qc-impact .from-gray-50\\/70.bg-gradient-to-l{background:linear-gradient(to left,#1a1a1a,transparent) !important}
.qc-impact .hover\\:bg-gray-50\\/80:hover{background:rgba(255,255,255,0.06) !important}
.qc-impact .hover\\:bg-gray-200:hover{background:#333 !important}
.qc-impact .bg-gray-300{background:#3a3a3a !important}
.qc-impact .bg-white\\/90{background:rgba(18,18,18,0.82) !important}
.qc-impact .bg-white\\/55{background:rgba(18,18,18,0.5) !important}
.qc-impact .border-gray-300,.qc-impact .border-gray-400,.qc-impact .hover\\:border-gray-200:hover,.qc-impact .hover\\:border-gray-300:hover,.qc-impact .hover\\:border-gray-400:hover,.qc-impact .focus\\:border-gray-400:focus{border-color:#444 !important}
.qc-impact .hover\\:text-gray-600:hover,.qc-impact .hover\\:text-gray-700:hover,.qc-impact .hover\\:text-gray-800:hover{color:#e5e5e5 !important}
.qc-impact .bg-amber-50{background:rgba(245,158,11,0.12) !important}
.qc-impact .border-amber-200{border-color:rgba(245,158,11,0.35) !important}
.qc-impact .text-amber-900,.qc-impact .text-amber-700{color:#fcd34d !important}
.qc-impact .text-amber-600{color:#fbbf24 !important}
.qc-impact .bg-red-50\\/60{background:rgba(239,68,68,0.12) !important}
.qc-impact .hover\\:bg-red-100:hover{background:rgba(239,68,68,0.2) !important}
.qc-impact .border-red-100{border-color:rgba(239,68,68,0.3) !important}
.qc-impact .text-red-600{color:#f87171 !important}
.qc-impact .shadow-sm.bg-white,.qc-impact .bg-white.border-gray-100{background:#232323 !important}
/* Botón cerrar (X) 100% liquid glass */
.qc-impact .qc-glass-x{
  background:rgba(255,255,255,0.07) !important;
  -webkit-backdrop-filter:blur(14px) saturate(185%) brightness(1.08);
  backdrop-filter:blur(14px) saturate(185%) brightness(1.08);
  border:1px solid rgba(255,255,255,0.16) !important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.32), 0 6px 18px rgba(0,0,0,0.35) !important;
}
.qc-impact .qc-glass-x svg{color:#fff !important}
`;
