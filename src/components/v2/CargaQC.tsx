// Pantalla de carga del diseño nuevo (logo de QuieroComer + barrita amarilla), la misma que muestra
// (panel)/panel/layout.tsx mientras carga la sesión. Se usa al entrar para que no aparezca un skeleton
// entre el login y el panel: la carga sigue igual hasta que Inicio tiene sus datos.
// enPagina: la misma carga, pero tapando solo el área de contenido (el menú lateral y la barra de arriba siguen
// visibles). Es fija y siempre centrada en el mismo punto, así la carga entre páginas (panel/loading.tsx) y la de cada
// sección mientras llegan sus datos se ven como UNA sola, sin saltos aunque la sección tenga título arriba (dueño, dic 2026).
// enLinea: la misma carga dentro del bloque (sin tapar nada), para secciones, pestañas y paneles.
export default function CargaQC({ texto, enPagina = false, enLinea = false }: { texto?: string; enPagina?: boolean; enLinea?: boolean }) {
  return (
    <div className={enLinea ? "qcld2 qcld2-ln" : enPagina ? "qcld2 qcld2-pg" : "qcld2"} aria-busy="true" role="status">
      <img className="qcld2-q" src="/logo.png" alt="" />
      <div className="qcld2-bar"><i /></div>
      <p>{texto ?? "Cargando…"}</p>
      <style>{`
        .qcld2{display:flex;position:fixed;inset:0;z-index:200;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#F5F4F1;font-family:Inter,system-ui,sans-serif}
        .qcld2.qcld2-ln{position:relative;inset:auto;z-index:auto;background:transparent;min-height:220px;padding:24px;width:100%;box-sizing:border-box}
        .qcld2.qcld2-pg{z-index:25;padding:var(--v2-th,53px) 0 0 var(--v2-sw,0px)}
        .qcld2-q{width:56px;height:56px;object-fit:contain;animation:qcld2P 1.6s ease-in-out infinite}
        .qcld2-bar{width:120px;height:3px;border-radius:3px;background:#ECEAE5;overflow:hidden}
        .qcld2-bar i{display:block;width:40%;height:100%;border-radius:3px;background:#FEAC01;animation:qcld2B 1.2s ease-in-out infinite}
        .qcld2 p{margin:0;font-size:13.5px;font-weight:500;color:#6B675F}
        @keyframes qcld2P{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
        @keyframes qcld2B{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
        @media (prefers-reduced-motion:reduce){.qcld2-q,.qcld2-bar i{animation:none}}
      `}</style>
    </div>
  );
}
