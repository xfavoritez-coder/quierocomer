import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })
const KOJO_LF = 'cmubc0yoq0001jv041si8zicn' // Kojo Sushi La Florida
const CL = (d: any) => d ? new Date(d).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '-'

async function main() {
  // Buscar el PosOrder #545 (o mesas recientes de hoy)
  const since = new Date(Date.now() - 36 * 3600 * 1000)
  const orders = await prisma.posOrder.findMany({
    where: { restaurantId: KOJO_LF, createdAt: { gte: since } },
    select: { id: true, tableLabel: true, posStatus: true, createdAt: true, externalId: true, items: true, totalAmount: true, rawPayload: true },
    orderBy: { createdAt: 'desc' },
  })
  console.log(`=== PosOrders Kojo LF últimas 36h: ${orders.length} ===`)
  for (const o of orders) {
    const n = Array.isArray(o.items) ? o.items.length : 0
    console.log(`  mesa=${o.tableLabel ?? '-'} | ${CL(o.createdAt)} | items=${n} | $${o.totalAmount} | ${o.posStatus} | ext=${o.externalId ?? '-'}`)
  }

  // #545 total $41.700 (mesa 3). Match por total o por etiqueta de mesa "3".
  const target = orders.find(o => o.totalAmount === 41700)
    || orders.find(o => /(^|\D)3(\D|$)/.test(String(o.tableLabel ?? '')))
  if (!target) { console.log('\nNo se encontró Mesa 3 / total 41700'); return }
  console.log(`\n>>> DETALLE (mesa ${target.tableLabel}) id=${target.id} total=$${target.totalAmount}`)

  const items = Array.isArray(target.items) ? target.items as any[] : []
  console.log(`\n--- ITEMS en el pedido (${items.length}) ---`)
  for (const it of items) console.log(`  ${it.quantity ?? 1}x ${it.productName ?? it.name ?? '?'}  (seat=${it.seat ?? '-'}, addedAt=${CL(it.addedAt)})`)

  const raw = (target.rawPayload && typeof target.rawPayload === 'object') ? target.rawPayload as any : {}
  const rounds = Array.isArray(raw.rounds) ? raw.rounds : []
  console.log(`\n--- RONDAS (rawPayload.rounds): ${rounds.length} ---`)
  rounds.forEach((r: any, i: number) => {
    const names = (r.items ?? []).map((x: any) => `${x.quantity ?? 1}x ${x.productName ?? x.name}`).join(', ')
    console.log(`  Ronda ${i + 1} | ${CL(r.at)} | by=${r.by ?? '-'} | ${names}`)
  })
  if (!rounds.length) console.log('  (sin rondas registradas → todo entró en el primer envío manual-order)')

  // Espejo OnlineOrder (Path B de impresión)
  const ooId = target.externalId?.startsWith('oo-') ? target.externalId.slice(3) : null
  console.log(`\n--- ESPEJO OnlineOrder: ${ooId ?? 'NO EXISTE (sin espejo → las rondas NO se encolan a cocina)'} ---`)
  if (ooId) {
    const oo = await prisma.onlineOrder.findUnique({
      where: { id: ooId },
      select: { deliveryAddressParts: true, printedAt: true, printRequestedAt: true, statusHistory: true },
    })
    if (oo) {
      const parts = (oo.deliveryAddressParts && typeof oo.deliveryAddressParts === 'object') ? oo.deliveryAddressParts as any : {}
      const lr = Array.isArray(parts.lastRound) ? parts.lastRound : []
      console.log(`  printRequestedAt: ${CL(oo.printRequestedAt)}`)
      console.log(`  printedAt:        ${CL(oo.printedAt)}  ${oo.printedAt ? '✅ la cocina la tomó' : '⚠️  NO impresa (el agente no la sacó de la cola)'}`)
      console.log(`  lastRound (lo que se encolaría ahora): ${lr.map((x: any) => `${x.quantity ?? 1}x ${x.name}`).join(', ') || '(vacío)'}`)
    }
  }
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect())
