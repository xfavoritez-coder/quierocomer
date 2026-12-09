import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "Panel · QuieroComer",
  manifest: "/manifest.json",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#F4A623" };

export default function PanelRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-light" style={{ '--font-display': '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', '--font-body': '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' } as React.CSSProperties}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');`}</style>
      <script dangerouslySetInnerHTML={{ __html: `
        (function(){
          try{var d=(location.search.match(/[?&]diseno=(nuevo|anterior)/)||[])[1];
          if(d?d==='nuevo':!/(?:^|;\\s*)qc_ui=old/.test(document.cookie))document.documentElement.classList.add('qc-v2');}catch(e){}
          var t=localStorage.getItem('qc_panel_theme');
          if(t==='dark'){document.currentScript.parentElement.classList.remove('theme-light');document.currentScript.parentElement.classList.add('theme-dark');}
        })();
      `}} />
      {children}
      <Toaster
        position="bottom-center"
        toastOptions={{
          duration: 3000,
          style: { fontFamily: "var(--font-display), system-ui, sans-serif", fontSize: "0.85rem" },
        }}
      />
    </div>
  );
}
