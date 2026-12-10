import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })

function parse(j: any): any { return j && typeof j === 'object' ? j : {} }
const CL = (d: Date) => d.toLocaleString('es-CL', { timeZone: 'America/Santiago' })

async function main() {
  // 1) Encontrar Kojo Recoleta
  const rests = await prisma.restaurant.findMany({
    where: { name: { contains: 'Kojo', mode: 'insensitive' } },
    select: { id: true, name: true, slug: true, ecommerceConfig: true },
  })
  console.log('=== Locales que matchean "Kojo" ===')
  for (const r of rests) console.log(`  ${r.name}  (slug=${r.slug}, id=${r.id})`)

  const want = (process.argv[2] || 'recoleta').toLowerCase()
  const kojo = rests.find(r => r.slug.toLowerCase().includes(want)) || rests.find(r => r.name.toLowerCase().includes(want)) || rests[0]
  if (!kojo) { console.log('No se encontró Kojo'); return }
  console.log(`\n>>> Analizando: ${kojo.name} (${kojo.id})`)

  // 2) Config Webpay (SIN imprimir secretos)
  const w = parse(kojo.ecommerceConfig).webpay || {}
  const effectiveProd = w.env === 'production' && !!w.commerceCode && !!w.apiKey
  console.log('\n=== Config Webpay ===')
  console.log(`  env declarado:      ${w.env ?? '(ninguno)'}`)
  console.log(`  commerceCode:       ${w.commerceCode ? 'PRESENTE' : 'FALTA'}`)
  console.log(`  apiKey:             ${w.apiKey ? 'PRESENTE' : 'FALTA'}`)
  console.log(`  MODO EFECTIVO:      ${effectiveProd ? 'PRODUCCIÓN ✅' : 'INTEGRACIÓN (PRUEBA) ⚠️  — tarjetas reales fallan'}`)

  // 3) Pedidos de las últimas 48h
  const since = new Date(Date.now() - 48 * 3600 * 1000)
  const orders = await prisma.onlineOrder.findMany({
    where: { restaurantId: kojo.id, createdAt: { gte: since } },
    select: { id: true, createdAt: true, total: true, paymentStatus: true, paymentMethod: true, customerName: true, statusHistory: true, source: true },
    orderBy: { createdAt: 'asc' },
  })

  const byStatus: Record<string, number> = {}
  for (const o of orders) byStatus[o.paymentStatus || 'null'] = (byStatus[o.paymentStatus || 'null'] || 0) + 1
  console.log(`\n=== Pedidos últimas 48h: ${orders.length} ===`)
  console.log('  Por paymentStatus:', JSON.stringify(byStatus))

  // 4) Detalle de los fallidos (con PAYMENT_LOG)
  const failed = orders.filter(o => o.paymentStatus === 'failed')
  console.log(`\n=== FALLIDOS: ${failed.length} ===`)
  for (const o of failed) {
    const hist = Array.isArray(o.statusHistory) ? o.statusHistory as any[] : []
    const logs = hist.filter(h => h?.status === 'PAYMENT_LOG')
    const last = logs[logs.length - 1] || {}
    console.log(`  • ${CL(o.createdAt)} | $${o.total} | ${o.customerName ?? '-'} | método=${o.paymentMethod ?? '-'}`)
    console.log(`      category=${last.category ?? '?'} | responseCode=${last.responseCode ?? '?'} | reason=${last.reason ?? '?'} | segsEnForm=${last.secondsOnForm ?? '?'}`)
  }

  // 5) Resumen de categorías de fallo
  const cats: Record<string, number> = {}
  const codes: Record<string, number> = {}
  for (const o of failed) {
    const hist = Array.isArray(o.statusHistory) ? o.statusHistory as any[] : []
    const logs = hist.filter(h => h?.status === 'PAYMENT_LOG')
    const last = logs[logs.length - 1] || {}
    cats[last.category ?? '?'] = (cats[last.category ?? '?'] || 0) + 1
    codes[String(last.responseCode ?? '?')] = (codes[String(last.responseCode ?? '?')] || 0) + 1
  }
  console.log('\n=== Resumen fallos ===')
  console.log('  Categorías:', JSON.stringify(cats))
  console.log('  responseCodes:', JSON.stringify(codes))
}

main().catch(e => { console.error(e) }).finally(() => prisma.$disconnect())
