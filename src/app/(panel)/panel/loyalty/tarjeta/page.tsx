"use client";

import { useState, useEffect, useCallback } from "react";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { CreditCard, Plus, Trash2, ChevronDown, ChevronRight, Link2, Copy, QrCode, ExternalLink, Printer, Gift, Palette, Check, Image as ImageIcon } from "lucide-react";
import { V2Styles } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";
import { toast } from "sonner";
import SubirFoto from "@/components/SubirFoto";
import ComoFuncionaLoyalty, { BotonComoFunciona } from "@/components/v2/loyalty/ComoFuncionaLoyalty";


const STAMP_ICONS = [
  // Símbolos y varios
  "★", "⭐", "🍀", "☘️", "❤️", "🔥", "✨", "👑", "💎", "🎁",
  // Comida y bebida
  "☕", "🧋", "🍺", "🍷", "🥤", "🍕", "🍔", "🍟", "🌭", "🌮",
  "🌯", "🥟", "🍣", "🍤", "🍜", "🍩", "🍦", "🍰", "🍫", "🧁",
  "🥐", "🥗", "🍎", "🍪",
  // Animales
  "🐶", "🐱", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮",
  "🐷", "🐸", "🐵", "🐔", "🐧", "🦄", "🐢", "🐙", "🦋", "🐝",
  "🐬", "🐳", "🦈", "🦩",
];

interface RewardTier {
  stamp: number;
  reward: string;
}

interface FormState {
  name: string;
  active: boolean;
  stampGoal: number;
  stampIcon: string;
  rewards: RewardTier[];
  cardColorHex: string;
  stampColorHex: string;
  bgImageUrl: string;
  description: string;
  heroText: string;
  showGiftBadge: boolean;
  cardExpiryDays: number | null;
}

const DEFAULTS: FormState = {
  name: "Tarjeta de fidelidad",
  active: false,
  stampGoal: 8,
  stampIcon: "★",
  rewards: [],
  cardColorHex: "#111111",
  stampColorHex: "#FFFFFF",
  bgImageUrl: "",
  description: "",
  heroText: "",
  showGiftBadge: true,
  cardExpiryDays: null,
};

const EXPIRY_OPTIONS = [
  { label: "Sin vencimiento", value: null },
  { label: "30 días", value: 30 },
  { label: "60 días", value: 60 },
  { label: "90 días (3 meses)", value: 90 },
  { label: "180 días (6 meses)", value: 180 },
  { label: "365 días (1 año)", value: 365 },
];

export default function LoyaltyCardPage() {
  const { restaurants, selectedRestaurantId, loading } = usePanelSession();

  const [form, setForm] = useState<FormState>({ ...DEFAULTS });
  const [loadingProgram, setLoadingProgram] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [dishPhotos, setDishPhotos] = useState<{ name: string; url: string }[]>([]);
  // «¿Cómo funciona?» en un modal con su propia URL (?como=1), como en Recuperación.
  const [como, setComoSt] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("como") === "1") setComoSt(true); }, []);
  const setComo = (v: boolean) => {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set("como", "1"); else u.searchParams.delete("como");
    window.history.replaceState(window.history.state, "", u.pathname + u.search); setComoSt(v);
  };
  const [showPhotos, setShowPhotos] = useState(false);
  const [showIcons, setShowIcons] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [customExpiry, setCustomExpiry] = useState("");
  const [accentColor, setAccentColor] = useState<string>("#F4A623");
  const [colorMode, setColorMode] = useState<"LIGHT" | "DARK">("DARK");

  const restaurant = restaurants.find((r) => r.id === selectedRestaurantId);
  const isStore = (restaurant as any)?.profileType === "STORE";

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || (typeof window !== "undefined" ? window.location.origin : "");
  const enrollUrl = restaurant?.slug ? `${baseUrl}/fidelidad/${restaurant.slug}` : "";

  // Fetch accent color from restaurant settings
  useEffect(() => {
    if (!selectedRestaurantId) return;
    fetch(`/api/admin/locales/${selectedRestaurantId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        setAccentColor(d?.cartaAccentColor || "#F4A623");
        setColorMode(d?.cartaColorMode === "LIGHT" ? "LIGHT" : "DARK");
      })
      .catch(() => {});
  }, [selectedRestaurantId]);

  // Fotos de platos para elegir fondo de la tarjeta
  useEffect(() => {
    if (!selectedRestaurantId) return;
    fetch(`/api/loyalty/dish-photos?restaurantId=${selectedRestaurantId}`)
      .then((r) => r.json())
      .then((d) => setDishPhotos(Array.isArray(d.photos) ? d.photos : []))
      .catch(() => setDishPhotos([]));
  }, [selectedRestaurantId]);

  // QR de inscripción
  useEffect(() => {
    if (!enrollUrl) return;
    import("qrcode").then((mod) =>
      mod.default.toDataURL(enrollUrl, { width: 300, margin: 2, errorCorrectionLevel: "H", color: { dark: "#1a1a1a", light: "#ffffff" } })
        .then(setQrDataUrl)
    ).catch(() => {});
  }, [enrollUrl]);

  useEffect(() => {
    if (!selectedRestaurantId) return;
    setLoadingProgram(true);
    setSaved(false);
    setSaveError("");
    fetch(`/api/loyalty/program?restaurantId=${selectedRestaurantId}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => {
        const p = data.program;
        setForm(
          p
            ? {
                name: p.name,
                active: p.active,
                stampGoal: p.stampGoal,
                stampIcon: p.stampIcon || "★",
                rewards: Array.isArray(p.rewards) ? p.rewards : [],
                cardColorHex: p.cardColorHex,
                stampColorHex: p.stampColorHex || "#FFFFFF",
                bgImageUrl: p.bgImageUrl || "",
                description: p.description || "",
                heroText: p.heroText || "",
                showGiftBadge: p.showGiftBadge !== false,
                cardExpiryDays: p.cardExpiryDays ?? null,
              }
            : { ...DEFAULTS },
        );
      })
      .catch(() => setSaveError("No se pudo cargar la configuración."))
      .finally(() => setLoadingProgram(false));
  }, [selectedRestaurantId]);

  const update = useCallback((patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
  }, []);

  // ── Niveles de recompensa ──
  const addTier = () => {
    const used = new Set(form.rewards.map((r) => r.stamp));
    let next = 1;
    while (used.has(next) && next < form.stampGoal) next++;
    if (used.has(next)) next = form.stampGoal;
    update({ rewards: [...form.rewards, { stamp: Math.min(next, form.stampGoal), reward: "" }] });
  };
  const updateTier = (i: number, patch: Partial<RewardTier>) => {
    update({ rewards: form.rewards.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });
  };
  const removeTier = (i: number) => update({ rewards: form.rewards.filter((_, idx) => idx !== i) });

  const handleSave = async () => {
    if (!selectedRestaurantId) return;
    const cleanRewards = form.rewards
      .filter((r) => r.reward.trim() && r.stamp >= 1 && r.stamp <= form.stampGoal)
      .map((r) => ({ stamp: Number(r.stamp), reward: r.reward.trim() }));

    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/loyalty/program", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: selectedRestaurantId, ...form, rewards: cleanRewards, showGiftBadge: true }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Error al guardar");
      }
      const d = await res.json();
      if (d.program?.rewards) update({ rewards: d.program.rewards });

      // Actualizar todos los pases instalados automáticamente
      const refreshRes = await fetch("/api/loyalty/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: selectedRestaurantId }),
      });
      const rd = await refreshRes.json();
      const devCount = (rd.appleDevices || 0) + (rd.google || 0);
      if (devCount > 0) {
        toast.success(`Guardado · diseño enviado a ${devCount} tarjeta${devCount === 1 ? "" : "s"}`);
      } else {
        setSaved(true);
      }
    } catch (e: any) {
      setSaveError(e.message || "Error al guardar");
    } finally {
      setSaving(false);
    }
  };


  const toggleActivo = async () => {
    const newActive = !form.active;
    update({ active: newActive });
    if (!selectedRestaurantId) return;
    try {
      const res = await fetch("/api/loyalty/program", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: selectedRestaurantId, ...form, active: newActive, showGiftBadge: true }),
      });
      if (!res.ok) throw new Error();
      setSaved(true);
    } catch {
      update({ active: !newActive });
      toast.error("Error al guardar");
    }
  };

  const imprimirQr = () => {
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html><head><title>QR Fidelización</title><style>body{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;font-family:sans-serif;gap:16px;padding:32px}img{width:260px;height:260px}p{font-size:14px;color:#555;margin:0}@media print{button{display:none}}</style></head><body><img src="${qrDataUrl}" /><p>${enrollUrl}</p><button onclick="window.print()">Imprimir</button></body></html>`);
    win.document.close();
  };

  const fotoActual = form.bgImageUrl && (
    <span className="ly-foto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={form.bgImageUrl} alt="Fondo" />
      <button type="button" onClick={() => update({ bgImageUrl: "" })} aria-label="Quitar imagen">×</button>
    </span>
  );

  return (
    <div className="q ly">
      <V2Styles /><style>{LY_CSS}</style>
      <ComoFuncionaLoyalty open={como} onClose={() => setComo(false)} slug={restaurant?.slug}
        meta={form.stampGoal} icono={form.stampIcon} premio={[...form.rewards].sort((x, y) => y.stamp - x.stamp)[0]?.reward || null}
        nombre={restaurant?.name} />

      <div className="ly-hd">
        <div className="ly-ttl"><h1>Configuración de Loyalty</h1><BotonComoFunciona onClick={() => setComo(true)} /></div>
        <p className="q-lead">Configura la tarjeta de sellos que tus clientes guardan en Apple Wallet y Google Wallet.</p>
      </div>

      {loading || loadingProgram ? (
        <CargaQC enPagina />
      ) : (
        <div className="ly-g">
          {/* ── Programa + link de inscripción ── */}
          <section className="ly-c ly-o1">
            <div className="ly-act">
              <span className={`ly-dot${form.active ? " on" : ""}`} />
              <span className="ly-act-t">
                <b>{form.active ? "Programa activo" : "Programa pausado"}</b>
                <small>{form.active ? "Tus clientes pueden inscribirse y sumar sellos." : "Actívalo para que tus clientes puedan inscribirse y recibir su tarjeta."}</small>
              </span>
              <button type="button" role="switch" aria-checked={form.active} aria-label="Programa activo" className={`q-swb${form.active ? " on" : ""}`} onClick={toggleActivo} />
            </div>
            {/* Link de inscripción + QR — solo restaurantes (STORE lo tiene en el dashboard) */}
            {!isStore && enrollUrl && (
              <div className="ly-link">
                <small>Link de inscripción</small>
                <div className="ly-link-r">
                  <Link2 />
                  <code title={enrollUrl}>{enrollUrl.replace(/^https?:\/\//, "")}</code>
                  <button type="button" onClick={() => { navigator.clipboard?.writeText(enrollUrl); toast.success("Link copiado"); }}><Copy />Copiar</button>
                  <a href={enrollUrl} target="_blank" rel="noreferrer">Ver <ExternalLink /></a>
                </div>
                <button type="button" className="ly-qr-t" onClick={() => setShowQr((s) => !s)}>
                  <QrCode />{showQr ? "Ocultar QR de inscripción" : "Ver QR de inscripción"}{showQr ? <ChevronDown /> : <ChevronRight />}
                </button>
                {showQr && qrDataUrl && (
                  <div className="ly-qr">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrDataUrl} alt="QR inscripción" />
                    <div>
                      <p>Imprime este QR y ponlo en tus mesas o mostrador. El cliente lo escanea y la tarjeta queda en su teléfono.</p>
                      <button type="button" className="q-btn q-ghost" onClick={imprimirQr}><Printer />Imprimir QR</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ── Vista previa (al lado en computador, arriba en celular) ── */}
          <aside className="ly-prev ly-o2">
            <div className="ly-eb">Vista previa</div>
            <CardPreview
              color={form.cardColorHex}
              stampColor={form.stampColorHex}
              bgImage={form.bgImageUrl}
              logoUrl={restaurant?.logoUrl || ""}
              restaurantName={restaurant?.name || "Tu restaurante"}
              programName={form.name}
              stampGoal={form.stampGoal}
              stampIcon={form.stampIcon}
              rewards={form.rewards}
              description={form.description}
            />
            <p className="q-note">Así se verá aproximadamente en el celular del cliente, con un sello de ejemplo.</p>
          </aside>

          {/* ── La tarjeta ── */}
          <section className="ly-c ly-o3">
            <header className="ly-sh"><span className="ly-si"><CreditCard /></span><div><h2>La tarjeta</h2><p>Lo que tu cliente ve en su Wallet y al inscribirse.</p></div></header>
            <div className="q-f">
              <label>Título de la tarjeta <small>· se ve en la tarjeta y en el Wallet</small></label>
              <input type="text" value={form.name} maxLength={80} placeholder="Ej: Tarjeta VIP, Club de puntos, Mis recompensas…" onChange={(e) => update({ name: e.target.value })} />
            </div>
            <div className="q-f">
              <label>Texto descriptivo <small>· se muestra en la página de inscripción</small></label>
              <textarea value={form.heroText} maxLength={300} rows={3}
                placeholder="Acumula sellos cada vez que compras y canjéalos por productos gratis. Tu tarjeta se guarda directamente en tu celular."
                onChange={(e) => update({ heroText: e.target.value })} />
            </div>
            <div className="q-g2">
              <div className="q-f">
                <label>Cantidad de sellos</label>
                <input type="number" min={1} max={50} value={form.stampGoal}
                  onChange={(e) => update({ stampGoal: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} />
                <small className="q-hint">Espacios de la tarjeta, entre 1 y 50.</small>
              </div>
              <div className="q-f">
                <label>Vencimiento</label>
                <div className="ly-venc">
                  <select
                    value={EXPIRY_OPTIONS.some(o => o.value === form.cardExpiryDays) ? (form.cardExpiryDays ?? "") : "custom"}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "") { update({ cardExpiryDays: null }); setCustomExpiry(""); }
                      else if (v === "custom") { setCustomExpiry(String(form.cardExpiryDays ?? "")); }
                      else { update({ cardExpiryDays: Number(v) }); setCustomExpiry(""); }
                    }}
                  >
                    {EXPIRY_OPTIONS.map((o) => (
                      <option key={o.value ?? "none"} value={o.value ?? ""}>{o.label}</option>
                    ))}
                    <option value="custom">Personalizado…</option>
                  </select>
                  {(!EXPIRY_OPTIONS.some(o => o.value === form.cardExpiryDays) && form.cardExpiryDays !== null) && (
                    <span className="ly-dias">
                      <input type="number" min={7} max={3650} value={customExpiry || form.cardExpiryDays || ""}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setCustomExpiry(e.target.value);
                          if (n >= 7 && n <= 3650) update({ cardExpiryDays: n });
                        }} />
                      días
                    </span>
                  )}
                </div>
                <small className="q-hint">Si no la usa en ese tiempo, la tarjeta expira.</small>
              </div>
            </div>
          </section>

          {/* ── Recompensas ── */}
          <section className="ly-c ly-o4">
            <header className="ly-sh"><span className="ly-si"><Gift /></span><div><h2>Recompensas</h2><p>Qué gana el cliente al llegar a cierto sello. Puedes poner varias (ej: sello 3 y sello {form.stampGoal}).</p></div></header>
            <div className="ly-tiers">
              {form.rewards.map((tier, i) => (
                <div key={i} className="ly-tier">
                  <label className="ly-tier-s">
                    <span>Sello</span>
                    <select value={tier.stamp} onChange={(e) => updateTier(i, { stamp: Number(e.target.value) })}>
                      {Array.from({ length: form.stampGoal }, (_, k) => k + 1).map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <input type="text" value={tier.reward} maxLength={120} placeholder="Ej: Un café gratis"
                    onChange={(e) => updateTier(i, { reward: e.target.value })} />
                  <button type="button" className="ly-del" onClick={() => removeTier(i)} title="Quitar recompensa" aria-label="Quitar recompensa"><Trash2 /></button>
                </div>
              ))}
              {form.rewards.length === 0 && <p className="ly-vacio">Aún no defines premios. Agrega al menos uno para que tus clientes sepan qué ganan.</p>}
              <button type="button" className="ly-add" onClick={addTier}><Plus />Agregar recompensa</button>
            </div>
            <div className="q-f" style={{ marginTop: 16, marginBottom: 0 }}>
              <label>Condiciones <small>· se muestran al pie de la tarjeta</small></label>
              <textarea value={form.description} maxLength={300} rows={2}
                placeholder="Ej: Válido de lunes a viernes. No acumulable con otras promociones."
                onChange={(e) => update({ description: e.target.value })} />
            </div>
          </section>

          {/* ── Diseño ── */}
          <section className="ly-c ly-o5">
            <header className="ly-sh"><span className="ly-si"><Palette /></span><div><h2>Diseño</h2><p>El sello, los colores y el fondo de la tarjeta en Apple Wallet y Google Wallet.</p></div></header>

            <div className="q-f">
              <label>Icono del sello</label>
              <button type="button" className="ly-pick" onClick={() => setShowIcons((s) => !s)}>
                <span className="ly-pick-i">
                  {form.stampIcon === "logo" && restaurant?.logoUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={restaurant.logoUrl} alt="" />
                    : form.stampIcon}
                </span>
                <span className="ly-pick-t">{showIcons ? "Elige un icono" : "Cambiar icono"}</span>
                {showIcons ? <ChevronDown /> : <ChevronRight />}
              </button>
              {showIcons && (
                <div className="ly-icons">
                  {restaurant?.logoUrl && (
                    <button type="button" onClick={() => update({ stampIcon: "logo" })} title="Usar el logo del restaurante" className={`ly-logo${form.stampIcon === "logo" ? " on" : ""}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={restaurant.logoUrl} alt="" />Logo
                    </button>
                  )}
                  {STAMP_ICONS.map((icon) => (
                    <button key={icon} type="button" onClick={() => update({ stampIcon: icon })} className={form.stampIcon === icon ? "on" : ""}>{icon}</button>
                  ))}
                  <input type="text" value={form.stampIcon} title="O escribe tu propio símbolo/emoji"
                    onChange={(e) => update({ stampIcon: [...e.target.value.trim()][0] || "★" })} />
                </div>
              )}
            </div>

            <div className="q-g2">
              <div className="q-f">
                <label>Color de fondo</label>
                <span className="ly-color"><input type="color" value={form.cardColorHex} onChange={(e) => update({ cardColorHex: e.target.value })} /><code>{form.cardColorHex.toUpperCase()}</code></span>
              </div>
              <div className="q-f">
                <label>Color de los sellos</label>
                <span className="ly-color"><input type="color" value={form.stampColorHex} onChange={(e) => update({ stampColorHex: e.target.value })} /><code>{form.stampColorHex.toUpperCase()}</code></span>
              </div>
            </div>
            <p className="q-note" style={{ margin: "-4px 0 14px" }}>Los colores son el fondo sólido de la tarjeta en el celular. No cambian la página de inscripción.</p>

            <div className="q-f" style={{ marginBottom: 0 }}>
              <label>Imagen de fondo <small>opcional</small></label>
              {isStore || dishPhotos.length === 0 ? (
                <div className="ly-up">
                  {fotoActual}
                  <SubirFoto
                    folder="loyalty-bg"
                    label={form.bgImageUrl ? "Cambiar imagen" : "Subir imagen de fondo"}
                    height="40px"
                    onUpload={(url: string) => update({ bgImageUrl: url })}
                  />
                </div>
              ) : (
                <>
                  <button type="button" className="ly-pick" onClick={() => setShowPhotos((s) => !s)}>
                    <span className="ly-pick-i" style={form.bgImageUrl ? { background: `center/cover url(${form.bgImageUrl})` } : undefined}>{!form.bgImageUrl && <ImageIcon />}</span>
                    <span className="ly-pick-t">{form.bgImageUrl ? "Imagen seleccionada" : "Elegir una foto de tus platos"}</span>
                    <ChevronDown style={{ transform: showPhotos ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
                  </button>
                  {showPhotos && (
                    <div className="ly-fotos">
                      <button type="button" onClick={() => update({ bgImageUrl: "" })} title="Sin imagen de fondo" className={`ly-nada${!form.bgImageUrl ? " on" : ""}`}>Ninguna</button>
                      {dishPhotos.map((ph) => (
                        <button key={ph.url} type="button" onClick={() => update({ bgImageUrl: ph.url })} title={ph.name}
                          className={form.bgImageUrl === ph.url ? "on" : ""} style={{ backgroundImage: `url(${ph.url})` }} />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          {/* ── Guardar ── */}
          <div className="ly-bar ly-o6">
            <span className="ly-bar-m">
              {saveError ? <em className="err">{saveError}</em> : saved ? <em className="ok"><Check />Guardado</em> : <em>Los cambios se envían a las tarjetas ya instaladas.</em>}
            </span>
            <button type="button" className="q-btn q-pri" onClick={handleSave} disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

const LY_CSS = `
.ly{max-width:1080px}
.ly-hd{margin-bottom:20px}
.ly .lc-como{border:1px solid #FDDD8C!important;background:#FFF6DD!important;padding:3px 11px 3px 8px!important;color:#8A5A00!important;font-size:13px}.ly .lc-como:hover{background:#FFECB3!important}
.ly-ttl{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:4px}.ly-ttl h1{margin:0!important}
.ly-g{display:grid;grid-template-columns:minmax(0,1fr) 320px;grid-template-areas:"a p" "b p" "c p" "d p" "e p";column-gap:22px;row-gap:14px;align-items:start}
.ly-o1{grid-area:a}.ly-o2{grid-area:p}.ly-o3{grid-area:b}.ly-o4{grid-area:c}.ly-o5{grid-area:d}.ly-o6{grid-area:e}
.ly-c{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px 20px}
.ly-sh{display:flex;gap:12px;align-items:flex-start;margin-bottom:16px}
.ly-si{width:36px;height:36px;border-radius:11px;background:var(--amber-tint2);color:#C98500;display:grid;place-items:center;flex:none}.ly-si svg{width:18px;height:18px}
.ly-sh h2{margin:1px 0 2px;font-size:16px;font-weight:700;letter-spacing:-.01em}.ly-sh p{margin:0;font-size:13px;color:var(--ink3);line-height:1.45}
.ly-c .q-f select,.ly-c .q-f textarea{resize:none}
.ly-act{display:flex;align-items:center;gap:12px}
.ly-dot{width:10px;height:10px;border-radius:50%;background:#D6D3CD;flex:none;box-shadow:0 0 0 4px #F3F1EC}.ly-dot.on{background:#16A34A;box-shadow:0 0 0 4px #DCFCE7}
.ly-act-t{flex:1;min-width:0}.ly-act-t b{display:block;font-weight:700;font-size:15px}.ly-act-t small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px;line-height:1.45}
.ly-link{margin-top:16px;padding-top:14px;border-top:1px solid #F3F1EC}
.ly-link>small{display:block;font-size:12px;font-weight:600;color:var(--ink3);margin-bottom:7px}
.ly-link-r{display:flex;align-items:center;gap:8px;background:#FAF9F7;border:1px solid var(--line);border-radius:11px;padding:6px 6px 6px 11px}
.ly-link-r>svg{width:15px;height:15px;color:var(--mute);flex:none}
.ly-link-r code{flex:1;min-width:0;font:500 13px var(--mono);color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ly-link-r button,.ly-link-r a{display:inline-flex;align-items:center;gap:5px;flex:none;font-size:13px!important;font-weight:600!important;padding:6px 10px!important;border-radius:8px;background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2)!important;text-decoration:none;white-space:nowrap}
.ly-link-r a{color:var(--amber-ink)!important}.ly-link-r svg{width:13px;height:13px}
.ly-qr-t{display:inline-flex;align-items:center;gap:6px;margin-top:10px;font-size:13px!important;font-weight:600!important;color:var(--ink2)!important}.ly-qr-t svg{width:15px;height:15px}
.ly-qr{display:flex;gap:16px;align-items:center;margin-top:12px;padding:14px;border-radius:12px;background:#FFF8E8;border:1px solid #FDE7A8}
.ly-qr img{width:108px;height:108px;border-radius:10px;background:#fff;padding:6px;flex:none}
.ly-qr p{margin:0 0 10px;font-size:13px;color:var(--ink2);line-height:1.45}
.ly-prev{position:sticky;top:16px}
.ly-eb{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:2px 0 10px}
.ly-venc{display:flex;gap:8px;align-items:center}.ly-venc select{flex:1;min-width:0}
.ly-dias{display:flex;align-items:center;gap:6px;color:var(--ink3);font-size:13px}.ly-dias input{width:80px!important}
.ly-tiers{display:flex;flex-direction:column;gap:8px}
.ly-tier{display:flex;align-items:center;gap:8px}
.ly-tier-s{display:flex;align-items:center;flex:none;border:1px solid var(--pline);border-radius:10px;background:#FFF8E8;padding-left:10px;overflow:hidden}
.ly-tier-s span{font-size:12.5px;font-weight:600;color:var(--amber-ink)}
.ly-tier-s select{border:0;background:transparent;font:inherit;font-weight:700;font-size:14.5px;padding:10px 6px;color:var(--ink);outline:none}
.ly-tier>input{flex:1;min-width:0;font:inherit;font-size:14.5px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
.ly-tier>input:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.ly-del{width:40px;height:40px;flex:none;border-radius:10px;display:grid;place-items:center;color:var(--mute)!important}.ly-del:hover{background:#FEF2F2!important;color:#B91C1C!important}.ly-del svg{width:16px;height:16px}
.ly-vacio{margin:0;font-size:13px;color:var(--ink3);background:#FAF9F7;border-radius:10px;padding:10px 12px}
.ly-add{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;padding:9px 13px!important;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);border:1px dashed transparent!important;color:var(--amber-ink)!important;font-weight:600!important;font-size:13.5px}.ly-add:hover{background:var(--amber-tint2)!important}.ly-add svg{width:15px;height:15px}
.ly-pick{display:flex;align-items:center;gap:10px;width:100%;padding:6px 12px 6px 6px!important;border-radius:12px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff!important;text-align:left}
.ly-pick:hover{background:#FCFBF9!important}.ly-pick>svg{width:16px;height:16px;color:var(--mute)}
.ly-pick-i{width:40px;height:40px;border-radius:9px;background:#F5F4F1;display:grid;place-items:center;font-size:19px;flex:none;color:var(--mute)}.ly-pick-i img{width:26px;height:26px;border-radius:6px;object-fit:cover}.ly-pick-i svg{width:17px;height:17px}
.ly-pick-t{flex:1;font-weight:600;color:var(--ink2)}
.ly-icons{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding:10px;border-radius:12px;background:#FAF9F7;border:1px solid var(--line)}
.ly-icons button{width:40px;height:40px;border-radius:10px;font-size:19px!important;background:#fff!important;box-shadow:inset 0 0 0 1px var(--line)}
.ly-icons button.on{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2)!important}
.ly-icons .ly-logo{width:auto;display:inline-flex;align-items:center;gap:6px;padding:0 10px 0 7px;font-size:12.5px!important;font-weight:600!important;color:var(--ink2)!important}.ly-logo img{width:24px;height:24px;border-radius:6px;object-fit:cover}
.ly-icons input{width:56px!important;height:40px;text-align:center;font-size:18px!important;padding:0!important;border:1px solid var(--pline);border-radius:10px;background:#fff}
.ly-color{display:flex;align-items:center;gap:10px;border:1px solid var(--pline);border-radius:10px;padding:5px 12px 5px 5px;background:#fff}
.ly-color input{width:40px!important;height:32px;padding:0!important;border:0!important;border-radius:8px;background:none;cursor:pointer;box-shadow:none!important}
.ly-color input::-webkit-color-swatch-wrapper{padding:0}.ly-color input::-webkit-color-swatch{border:1px solid rgba(0,0,0,.1);border-radius:7px}
.ly-color code{font:500 13px var(--mono);color:var(--ink2)}
.ly-up{display:flex;align-items:center;gap:12px}
.ly-foto{position:relative;flex:none}.ly-foto img{width:56px;height:56px;object-fit:cover;border-radius:10px;border:1px solid var(--line);display:block}
.ly-foto button{position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;background:#DC2626!important;color:#fff!important;font-size:13px;font-weight:700;line-height:1;display:grid;place-items:center}
.ly-fotos{margin-top:8px;max-height:220px;overflow-y:auto;padding:10px;border-radius:12px;border:1px solid var(--line);background:#FAF9F7;display:grid;grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:8px}
.ly-fotos button{aspect-ratio:1;border-radius:9px;background-size:cover!important;background-position:center!important;box-shadow:inset 0 0 0 1px var(--line);background-color:#fff!important}
.ly-fotos button.on{box-shadow:0 0 0 2px var(--amber)}
.ly-nada{font-size:11px!important;font-weight:600!important;color:var(--ink3)!important}
.ly-bar{position:sticky;bottom:12px;z-index:5;display:flex;align-items:center;gap:14px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 10px 10px 16px;box-shadow:0 10px 30px -12px rgba(41,37,36,.25)}
.ly-bar-m{flex:1;min-width:0;font-size:13px;color:var(--ink3)}.ly-bar-m em{font-style:normal;display:inline-flex;align-items:center;gap:5px}
.ly-bar-m .ok{color:#15803D;font-weight:600}.ly-bar-m .err{color:#B91C1C;font-weight:600}.ly-bar-m svg{width:15px;height:15px}
.ly-bar .q-pri{padding:11px 20px}
@media(max-width:860px){
 .ly-g{grid-template-columns:minmax(0,1fr);grid-template-areas:"a" "p" "b" "c" "d" "e"}
 .ly-prev{position:static;width:100%;max-width:300px;justify-self:center}
 .ly-c{padding:16px}
}
@media(max-width:700px){
 .ly .q-g2{grid-template-columns:1fr 1fr}
 .ly-link-r{flex-wrap:wrap;padding:8px}.ly-link-r code{flex-basis:calc(100% - 26px)}.ly-link-r button,.ly-link-r a{flex:1;justify-content:center}
 .ly-qr{flex-direction:column;align-items:flex-start}
 .ly-bar-m:has(em:not(.ok):not(.err)){display:none}.ly-bar{padding:8px}
 .ly-bar .q-pri{flex:1;justify-content:center}
}
@media(max-width:420px){.ly .q-g2{grid-template-columns:1fr}}
`;

// Vista previa — muestra el fondo sólido del Wallet (Apple/Google), no la página de inscripción
function CardPreview({ color, stampColor, bgImage, logoUrl, restaurantName, programName, stampGoal, stampIcon, rewards, description }: {
  color: string;
  stampColor: string;
  bgImage: string;
  logoUrl: string;
  restaurantName: string;
  programName: string;
  stampGoal: number;
  stampIcon: string;
  rewards: RewardTier[];
  description: string;
}) {
  const bgIsLight = isLight(color);
  const textColor = bgIsLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.92)";
  const subTextColor = bgIsLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.5)";
  const iconText = stampIcon === "logo" ? "★" : stampIcon;
  const rewardStamps = new Set(rewards.map((r) => r.stamp));
  const cols = stampGoal <= 6 ? stampGoal : stampGoal <= 8 ? 4 : stampGoal <= 10 ? 5 : 6;
  const stampFontSize = cols <= 4 ? "1.1rem" : cols <= 5 ? "1rem" : "0.9rem";
  const stampNumFontSize = cols <= 4 ? "0.7rem" : cols <= 5 ? "0.65rem" : "0.6rem";
  const sortedRewards = [...rewards].filter((r) => r.reward.trim()).sort((a, b) => a.stamp - b.stamp);
  const stampOnColor = isLight(stampColor) ? "#111" : "#fff";

  return (
    <div style={{
      borderRadius: 16,
      overflow: "hidden",
      border: "1px solid var(--adm-card-border)",
      boxShadow: "0 4px 20px rgba(0,0,0,0.18)",
      background: color,
      backgroundImage: bgImage ? `url(${bgImage})` : undefined,
      backgroundSize: "cover",
      backgroundPosition: "center",
      position: "relative",
    }}>
      {/* Overlay oscuro si hay imagen de fondo */}
      {bgImage && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 0 }} />
      )}

      <div style={{ position: "relative", zIndex: 1, padding: "18px 16px 16px" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          {logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: `2px solid ${bgImage ? "rgba(255,255,255,0.4)" : (bgIsLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.25)")}` }} />
          )}
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: "0.62rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em", color: bgImage ? "rgba(255,255,255,0.7)" : subTextColor }}>{restaurantName}</p>
            <p style={{ margin: 0, fontSize: "0.88rem", fontWeight: 800, color: bgImage ? "#fff" : textColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{programName || "Tarjeta de premios"}</p>
          </div>
        </div>

        {/* Grid de sellos */}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6, marginBottom: sortedRewards.length > 0 ? 14 : 0 }}>
          {Array.from({ length: stampGoal }).map((_, i) => {
            const num = i + 1;
            const isReward = rewardStamps.has(num);
            const isFilled = i < 1;
            const cellBg = isFilled ? stampColor : isReward ? `${stampColor}35` : `${stampColor}15`;
            const cellColor = isFilled ? stampOnColor : (bgImage ? "rgba(255,255,255,0.55)" : (bgIsLight ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.45))"));
            return (
              <div key={i} style={{
                aspectRatio: "1", borderRadius: "50%",
                background: cellBg,
                border: `1.5px solid ${isFilled ? stampColor : `${stampColor}50`}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: isFilled ? stampFontSize : isReward ? "0.85rem" : stampFontSize,
                color: isFilled ? stampOnColor : cellColor,
                fontWeight: 900,
              }}>
                {isFilled ? iconText : isReward ? "🎁" : <span style={{ fontSize: stampNumFontSize, opacity: 0.6 }}>{num}</span>}
              </div>
            );
          })}
        </div>

        {/* Recompensas */}
        {sortedRewards.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: description ? 10 : 0 }}>
            {sortedRewards.map((r) => (
              <div key={r.stamp} style={{
                display: "flex", alignItems: "center", gap: 8,
                background: bgImage ? "rgba(0,0,0,0.3)" : (bgIsLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)"),
                borderRadius: 8, padding: "6px 8px",
                border: `1px solid ${bgImage ? "rgba(255,255,255,0.15)" : (bgIsLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)")}`,
              }}>
                <span style={{ fontSize: "0.72rem", fontWeight: 900, color: bgImage ? "rgba(255,255,255,0.7)" : subTextColor, flexShrink: 0 }}>×{r.stamp}</span>
                <p style={{ margin: 0, fontWeight: 700, fontSize: "0.75rem", color: bgImage ? "#fff" : textColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.reward}</p>
              </div>
            ))}
          </div>
        )}

        {description && (
          <p style={{ margin: 0, fontSize: "0.62rem", color: bgImage ? "rgba(255,255,255,0.5)" : subTextColor, lineHeight: 1.4 }}>{description}</p>
        )}
      </div>
    </div>
  );
}

function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6;
}
