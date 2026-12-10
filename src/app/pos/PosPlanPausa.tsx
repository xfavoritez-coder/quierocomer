'use client'
// Plan vencido en el POS (dueño, dic 2026). Pasada la holgura (5 días), el POS queda en pausa:
// una pantalla encima pide pagar (dueño) o avisar al dueño (personal). Nada se borra ni se toca la
// sincronización: es solo la pantalla. Durante las primeras 24 h de la pausa, si quedaron mesas o
// pedidos abiertos, se puede entrar en «modo cierre» para cobrarlos y cerrar la caja.
// Historial y reportes se pueden ver igual.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { usePosRestaurant } from './lib/usePosRestaurant'

const LIBRES = ['/pos/historial', '/pos/reportes', '/pos/login']
const VENTANA_CIERRE = 24 * 3600e3

export default function PosPlanPausa() {
  const { restaurantId, pausadoDesde, isOwner } = usePosRestaurant()
  const path = usePathname() || ''
  const [abiertos, setAbiertos] = useState<number | null>(null)
  const [cierre, setCierre] = useState(false)
  const kCierre = `qc_pos_cierre_${restaurantId}`

  useEffect(() => {
    if (!pausadoDesde || !restaurantId) return
    try { setCierre(sessionStorage.getItem(kCierre) === '1') } catch { /* sin almacenamiento */ }
    const leer = () => fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=activos`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = Array.isArray(d?.orders) ? d.orders : []
        setAbiertos(list.filter((o: any) => o.posStatus !== 'canceled' && (o.paidAmount || 0) < (o.totalAmount || 0)).length)
      }).catch(() => setAbiertos(0))
    leer()
    const t = setInterval(leer, 60_000)
    return () => clearInterval(t)
  }, [pausadoDesde, restaurantId, kCierre])

  if (!pausadoDesde) return null
  if (LIBRES.some((p) => path.startsWith(p))) return null
  const puedeCerrar = (abiertos || 0) > 0 && Date.now() - new Date(pausadoDesde).getTime() < VENTANA_CIERRE
  // Modo cierre: solo mientras queden cuentas abiertas y dentro de las primeras 24 h.
  if (cierre && puedeCerrar) {
    return (
      <div className="pp-cinta" role="status">
        <b>POS en pausa · cobra lo abierto ({abiertos})</b><span>y cierra la caja. Para vender de nuevo, paga el plan.</span>
        {isOwner && <a href="/panel/suscripcion">Pagar →</a>}
        <style>{CSS}</style>
      </div>
    )
  }

  return (
    <div className="pp-ov" role="dialog" aria-modal="true" aria-label="Punto de venta en pausa">
      <div className="pp-m">
        <span className="pp-i" aria-hidden>!</span>
        <h2>Tu Punto de venta está en pausa</h2>
        <p>{isOwner
          ? 'Tu plan venció y no registramos el pago. Tus ventas, mesas, productos y caja siguen guardados: al pagar, el POS vuelve a funcionar al tiro.'
          : 'El plan del local venció. Avísale al dueño para que lo reactive. No se borró nada: todo sigue guardado.'}</p>
        <div className="pp-f">
          {isOwner && <a className="pp-b" href="/panel/suscripcion">Pagar y reactivar</a>}
          {puedeCerrar && <button type="button" className="pp-g" onClick={() => { try { sessionStorage.setItem(kCierre, '1') } catch { /* sin almacenamiento */ } setCierre(true) }}>
            Cobrar lo abierto ({abiertos})</button>}
          <a className="pp-l" href="/pos/historial">Ver historial de ventas</a>
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  )
}

const CSS = `
.pp-ov{position:fixed;inset:0;z-index:9999;background:rgba(245,244,241,.94);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px}
.pp-m{width:min(440px,100%);background:#fff;border:1px solid #E7E5E4;border-radius:20px;padding:28px 22px 22px;text-align:center;box-shadow:0 20px 60px rgba(23,22,15,.18)}
.pp-i{width:56px;height:56px;margin:0 auto 14px;border-radius:50%;background:#B42318;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:28px}
.pp-m h2{margin:0 0 8px;font-size:20px;font-weight:800;color:#57534E}
.pp-m p{margin:0 0 20px;font-size:14.5px;line-height:1.5;color:#78716C}
.pp-f{display:flex;flex-direction:column;gap:10px}
.pp-b{display:block;background:#FEAC01;color:#fff;border-radius:12px;padding:13px 16px;font-weight:700;text-decoration:none;white-space:nowrap}
.pp-g{background:#fff;color:#57534E;border:1px solid #D6D3D1;border-radius:12px;padding:12px 16px;font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
.pp-l{font-size:13.5px;color:#78716C;text-decoration:underline;text-underline-offset:3px}
.pp-cinta{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);background:#B42318;color:#fff;font-size:13px;padding:9px 16px;border-radius:999px;box-shadow:0 8px 24px rgba(23,22,15,.25);white-space:nowrap}
.pp-cinta span{overflow:hidden;text-overflow:ellipsis}
.pp-cinta a{color:#fff;font-weight:700;text-decoration:underline;white-space:nowrap}
@media(max-width:600px){.pp-cinta span{display:none}}
`
