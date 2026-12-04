// Pantalla de carga del diseño nuevo (logo de QuieroComer + barrita amarilla), la misma que muestra
// (panel)/panel/layout.tsx mientras carga la sesión. Se usa al entrar para que no aparezca un skeleton
// entre el login y el panel: la carga sigue igual hasta que Inicio tiene sus datos.
// enPagina: la misma carga, pero centrada dentro del área de la página (el menú lateral sigue visible).
// Es la que va en cada sección mientras llegan sus datos, en vez de un «Cargando…» suelto (dueño, dic 2026).
export default function CargaQC({ texto, enPagina = false }: { texto?: string; enPagina?: boolean }) {
  return (
    <div className={enPagina ? "qcld2 qcld2-pg" : "qcld2"} aria-busy="true" role="status">
      <img className="qcld2-q" src="/logo.png" alt="" />
      <div className="qcld2-bar"><i /></div>
      <p>{texto ?? (enPagina ? "Cargando…" : "Cargando tu panel...")}</p>
      <style>{`
        .qcld2{display:flex;position:fixed;inset:0;z-index:200;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#F5F4F1;font-family:Inter,system-ui,sans-serif}
        .qcld2.qcld2-pg{position:static;inset:auto;z-index:auto;background:none;min-height:min(60vh,520px);width:100%;gap:14px}
        .qcld2-pg .qcld2-q{width:44px;height:44px}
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
