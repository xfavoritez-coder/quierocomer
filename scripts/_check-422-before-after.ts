import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })

// La red de seguridad (webpayConfirm.ts) nació el 2026-12-03 (commit 94d96db9b).
const CUTOFF = new Date('2026-12-03T03:00:00Z') // 2026-12-03 00:00 Chile (UTC-3)
const dayCL = (d: Date) => new Date(d).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })

function is422(o: any): boolean {
  const hist = Array.isArray(o.statusHistory) ? o.statusHistory as any[] : []
  return hist.some(h => h?.status === 'PAYMENT_LOG' && typeof h.reason === 'string'
    && /commerce will be notified|Invalid status/i.test(h.reason))
}

async function main() {
  const since = new Date(Date.now() - 25 * 24 * 3600 * 1000) // 25 días atrás
  // Totales webpay por bucket (barato)
  const [totBefore, totAfter] = await Promise.all([
    prisma.onlineOrder.count({ where: { paymentMethod: 'webpay', createdAt: { gte: since, lt: CUTOFF } } }),
    prisma.onlineOrder.count({ where: { paymentMethod: 'webpay', createdAt: { gte: CUTOFF } } }),
  ])

  // Fallidos webpay con statusHistory → detectar 422
  const failed = await prisma.onlineOrder.findMany({
    where: { paymentMethod: 'webpay', paymentStatus: 'failed', createdAt: { gte: since } },
    select: { createdAt: true, statusHistory: true },
    orderBy: { createdAt: 'asc' },
  })

  const errs = failed.filter(is422)
  const before = errs.filter(o => o.createdAt < CUTOFF).length
  const after = errs.filter(o => o.createdAt >= CUTOFF).length

  console.log('=== Error 422 "commerce will be notified / Invalid status" ===')
  console.log(`Corte: red de seguridad desplegada el 2026-12-03\n`)
  console.log(`ANTES (${dayCL(since)} → 02-12):`)
  console.log(`   pedidos webpay: ${totBefore} | errores 422: ${before} | tasa: ${totBefore ? (before / totBefore * 100).toFixed(2) : '0'}%`)
  console.log(`DESPUÉS (03-12 → hoy):`)
  console.log(`   pedidos webpay: ${totAfter} | errores 422: ${after} | tasa: ${totAfter ? (after / totAfter * 100).toFixed(2) : '0'}%`)

  // Por día (para ver exactamente cuándo empiezan)
  const perDay = new Map<string, number>()
  for (const o of errs) { const k = dayCL(o.createdAt); perDay.set(k, (perDay.get(k) || 0) + 1) }
  console.log(`\n=== 422 por día ===`)
  const days = [...perDay.entries()].sort((a, b) => new Date(a[0].split('-').reverse().join('-')).getTime() - new Date(b[0].split('-').reverse().join('-')).getTime())
  for (const [d, n] of days) console.log(`   ${d}: ${n}`)
  if (!errs.length) console.log('   (ninguno en la ventana)')
}
main().catch(e => console.error(e)).finally(() => prisma.$disconnect())
