import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })

async function main() {
  const since = new Date(Date.now() - 48 * 3600 * 1000)
  // Todos los pedidos online de las últimas 48h con método webpay
  const orders = await prisma.onlineOrder.findMany({
    where: { createdAt: { gte: since }, paymentMethod: 'webpay' },
    select: { restaurantId: true, paymentStatus: true, statusHistory: true,
              restaurant: { select: { name: true, slug: true } } },
  })
  console.log(`=== Pedidos webpay (toda la plataforma) últimas 48h: ${orders.length} ===\n`)

  type Acc = { name: string; total: number; paid: number; failed: number; code422: number; neg: Record<string, number> }
  const byRest = new Map<string, Acc>()
  for (const o of orders) {
    const key = o.restaurant?.slug || o.restaurantId
    if (!byRest.has(key)) byRest.set(key, { name: o.restaurant?.name || key, total: 0, paid: 0, failed: 0, code422: 0, neg: {} })
    const a = byRest.get(key)!
    a.total++
    if (o.paymentStatus === 'paid') a.paid++
    if (o.paymentStatus === 'failed') {
      a.failed++
      const hist = Array.isArray(o.statusHistory) ? o.statusHistory as any[] : []
      const last = hist.filter(h => h?.status === 'PAYMENT_LOG').slice(-1)[0] || {}
      if (typeof last.reason === 'string' && /commerce will be notified|Invalid status/i.test(last.reason)) a.code422++
      if (typeof last.responseCode === 'number' && last.responseCode < 0) {
        a.neg[String(last.responseCode)] = (a.neg[String(last.responseCode)] || 0) + 1
      }
    }
  }

  const rows = [...byRest.values()].sort((x, y) => (y.code422 + Object.values(y.neg).reduce((s, n) => s + n, 0)) - (x.code422 + Object.values(x.neg).reduce((s, n) => s + n, 0)))
  console.log('local'.padEnd(34), 'tot  pag  fall  422  rechazos(code)')
  for (const r of rows) {
    const negStr = Object.entries(r.neg).map(([c, n]) => `${c}:${n}`).join(' ') || '-'
    console.log(r.name.slice(0, 32).padEnd(34), String(r.total).padEnd(4), String(r.paid).padEnd(4), String(r.failed).padEnd(5), String(r.code422).padEnd(4), negStr)
  }

  // Totales globales
  const totals = rows.reduce((t, r) => { t.total += r.total; t.paid += r.paid; t.failed += r.failed; t.c422 += r.code422; for (const [c, n] of Object.entries(r.neg)) t.neg[c] = (t.neg[c] || 0) + n; return t }, { total: 0, paid: 0, failed: 0, c422: 0, neg: {} as Record<string, number> })
  console.log('\n=== TOTAL plataforma ===')
  console.log(`  pedidos webpay=${totals.total} | pagados=${totals.paid} | fallidos=${totals.failed} | error422=${totals.c422}`)
  console.log(`  rechazos por código:`, JSON.stringify(totals.neg))
  console.log(`  locales con error422:`, rows.filter(r => r.code422 > 0).map(r => r.name).join(', ') || 'ninguno')
}
main().catch(e => console.error(e)).finally(() => prisma.$disconnect())
