/**
 * Importa el historial de entregas del app VIEJO de repartidores (deliveryhandroll)
 * como PosOrder (provider="legacy") en Postgres, para que aparezcan en el historial
 * del app NUEVO de repartidores (por motorista). Idempotente por (restaurantId, externalId).
 *
 *   npx tsx scripts/import-legacy-driver-orders.ts <ruta-json> [--wipe] [--dry]
 *
 * --wipe : borra antes TODOS los PosOrder provider='legacy' de Hand Roll (re-import limpio).
 * --dry  : no escribe, solo reporta el plan.
 */
import { config } from 'dotenv'
config({ path: '.env.local' }); config()
import { readFileSync } from 'fs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })
const HAND_ROLL_ID = 'cmo22e53z0000l404vsw2cksk'

// "YYYY-MM-DD HH:MM:SS" en hora America/Santiago → Date UTC correcto (maneja DST).
function tzOffsetMin(date: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const p: any = {}; for (const part of dtf.formatToParts(date)) p[part.type] = part.value
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour === 24 ? 0 : +p.hour, +p.minute, +p.second)
  return (asUTC - date.getTime()) / 60000
}
function chileToUtc(s: string | null): Date | null {
  if (!s) return null
  const m = String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
  if (!m) return null
  const [, Y, Mo, Da, H, Mi, Se] = m.map(Number) as any
  const guess = Date.UTC(Y, Mo - 1, Da, H, Mi, Se)
  const off1 = tzOffsetMin(new Date(guess), 'America/Santiago')
  const utc = guess - off1 * 60000
  const off2 = tzOffsetMin(new Date(utc), 'America/Santiago')
  return new Date(guess - off2 * 60000)
}
const toInt = (v: any): number => { const n = Math.round(parseFloat(String(v ?? '0'))); return Number.isFinite(n) ? n : 0 }
const toFloat = (v: any): number | null => { if (v == null || v === '') return null; const n = parseFloat(String(v)); return Number.isFinite(n) ? n : null }
function parseItems(s: any): any { if (!s) return null; try { const j = typeof s === 'string' ? JSON.parse(s) : s; return Array.isArray(j) || (j && typeof j === 'object') ? j : null } catch { return null } }

async function main() {
  const args = process.argv.slice(2)
  const jsonPath = args.find((a) => !a.startsWith('--'))
  const wipe = args.includes('--wipe')
  const dry = args.includes('--dry')
  if (!jsonPath) { console.error('Falta la ruta del JSON'); process.exit(1) }

  const rows: any[] = JSON.parse(readFileSync(jsonPath, 'utf8'))
  console.log(`Leídas ${rows.length} filas del export`)

  const drivers = await prisma.driver.findMany({ where: { restaurantId: HAND_ROLL_ID }, select: { id: true, displayName: true, username: true } })
  const byName = new Map<string, string>()
  for (const d of drivers) { byName.set(d.displayName.trim().toLowerCase(), d.id); byName.set(d.username.trim().toLowerCase(), d.id) }

  const skippedByName: Record<string, number> = {}
  const data: any[] = []
  for (const r of rows) {
    const name = String(r.assigned_to ?? '').trim()
    const prov = String(r.courier_provider ?? '').trim().toLowerCase()
    const driverId = byName.get(name.toLowerCase())
    // Externos (couriers sin Driver propio): PedidosYa literal, o courier uber/pedidosya.
    const isExterno = !driverId && (name.toLowerCase() === 'pedidosya' || prov === 'uber' || prov === 'pedidosya')
    if (!driverId && !isExterno) { skippedByName[name || '(vacío)'] = (skippedByName[name || '(vacío)'] || 0) + 1; continue }
    // Para que el endpoint matchee @uber/@pedidosya: el id de courier no debe ser null.
    const uberId = r.uber_delivery_id ? String(r.uber_delivery_id) : (prov === 'uber' ? `legacy-uber-d${r.d_id}` : undefined)
    const pyaId = r.pya_shipping_id ? String(r.pya_shipping_id) : (prov === 'pedidosya' ? `legacy-pya-d${r.d_id}` : undefined)
    const createdAt = chileToUtc(r.created_at) || chileToUtc(r.delivered_at) || new Date()
    const deliveredAt = chileToUtc(r.delivered_at)
    data.push({
      restaurantId: HAND_ROLL_ID,
      externalId: `legacy-d${r.d_id}`,
      provider: 'legacy',
      posStatus: 'delivered',
      opsStage: 'delivered',
      opsDeliveredAt: deliveredAt,
      opsReadyForDeliveryAt: chileToUtc(r.ready_at),
      opsDispatchedAt: chileToUtc(r.dispatched_at),
      isDelivery: true,
      isAssigned: true,
      uberDeliveryId: uberId,
      pyaShippingId: pyaId,
      saleType: String(r.sale_type || 'delivery'),
      customerName: String(r.customer_name || ''),
      customerPhone: String(r.customer_phone || ''),
      addressLine: String(r.address_line || ''),
      customerLat: toFloat(r.customer_lat),
      customerLng: toFloat(r.customer_lng),
      totalAmount: toInt(r.total_amount),
      paidAmount: toInt(r.paid_amount),
      changeAmount: toInt(r.change_amount),
      discountAmount: Math.max(0, toInt(r.discount_amount)),
      // Propina REAL (calculada del raw_payload en el servidor viejo, igual que nómina).
      tipAmount: toInt(r.real_tip ?? r.d_tip_amount ?? r.o_tip_amount),
      // El extra por REENVÍO cuenta como delivery adicional (igual que propinas_admin).
      deliveryFee: toInt(r.delivery_fee ?? r.d_delivery_fee ?? r.o_delivery_fee) + toInt(r.resend_extra),
      currency: String(r.currency || 'CLP'),
      assignedDriverId: driverId || null,
      assignedTo: name,
      items: parseItems(r.items_json) ?? undefined,
      orderReference: r.order_reference ? String(r.order_reference) : null,
      vendorName: r.vendor_name ? String(r.vendor_name) : null,
      completedAt: chileToUtc(r.completed_at) || deliveredAt,
      createdAt,
      rawPayload: { legacy: true, source: 'deliveryhandroll', d_id: r.d_id, order_id: r.order_id, o_external_id: r.o_external_id ?? null, real_tip: toInt(r.real_tip), resend_extra: toInt(r.resend_extra), courier_provider: prov || null },
    })
  }

  console.log(`\nMapeadas ${data.length} entregas a repartidores conocidos.`)
  console.log('Omitidas (sin repartidor en la BD nueva):', skippedByName)
  const perDriver: Record<string, number> = {}
  for (const d of data) {
    const label = d.assignedDriverId ? d.assignedTo : (d.assignedTo || (d.uberDeliveryId ? '@uber' : d.pyaShippingId ? '@pedidosya' : '(externo)')) + ' [externo]'
    perDriver[label] = (perDriver[label] || 0) + 1
  }
  console.log('Por repartidor:', perDriver)

  if (dry) { console.log('\n[dry] no se escribió nada.'); return }

  if (wipe) {
    const del = await prisma.posOrder.deleteMany({ where: { restaurantId: HAND_ROLL_ID, provider: 'legacy' } })
    console.log(`\n--wipe: borrados ${del.count} PosOrder legacy previos`)
  }

  let created = 0
  const CHUNK = 500
  for (let i = 0; i < data.length; i += CHUNK) {
    const batch = data.slice(i, i + CHUNK)
    const res = await prisma.posOrder.createMany({ data: batch, skipDuplicates: true })
    created += res.count
    process.stdout.write(`\r  insertados ${created}/${data.length}…`)
  }
  console.log(`\n✓ Importación lista: ${created} PosOrder legacy creados (los duplicados por externalId se saltaron).`)
}
main().then(() => prisma.$disconnect()).catch((e) => { console.error(e); process.exit(1) })
