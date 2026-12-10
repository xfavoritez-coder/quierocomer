import { PrismaClient } from '@prisma/client'
import { WebpayPlus, Options, IntegrationApiKeys, Environment, IntegrationCommerceCodes } from 'transbank-sdk'

const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })
const CL = (d: any) => d ? new Date(d).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '-'
function parse(j: any): any { return j && typeof j === 'object' ? j : {} }

function txFor(ecommerceConfig: any) {
  const w = parse(ecommerceConfig).webpay || {}
  const isProd = w.env === 'production' && w.commerceCode && w.apiKey
  const code = isProd ? String(w.commerceCode) : IntegrationCommerceCodes.WEBPAY_PLUS
  const key = isProd ? String(w.apiKey) : IntegrationApiKeys.WEBPAY
  const env = isProd ? Environment.Production : Environment.Integration
  return new WebpayPlus.Transaction(new Options(code, key, env))
}

function is422(o: any): boolean {
  const hist = Array.isArray(o.statusHistory) ? o.statusHistory as any[] : []
  return hist.some(h => h?.status === 'PAYMENT_LOG' && typeof h.reason === 'string'
    && /commerce will be notified|Invalid status/i.test(h.reason))
}

async function main() {
  const since = new Date(Date.now() - 25 * 24 * 3600 * 1000)
  const failed = await prisma.onlineOrder.findMany({
    where: { paymentMethod: 'webpay', paymentStatus: 'failed', createdAt: { gte: since } },
    select: {
      id: true, createdAt: true, total: true, customerName: true, customerPhone: true,
      webpayToken: true, statusHistory: true,
      restaurant: { select: { name: true, ecommerceConfig: true } },
    },
    orderBy: { createdAt: 'asc' },
  })
  const errs = failed.filter(is422)
  console.log(`=== Pedidos con 422 (failed) a revisar en Transbank: ${errs.length} ===\n`)

  const charged: any[] = []
  for (const o of errs) {
    if (!o.webpayToken) { console.log(`  ${CL(o.createdAt)} | ${o.restaurant?.name} | ${o.customerName} | SIN TOKEN`); continue }
    try {
      const tx = txFor(o.restaurant?.ecommerceConfig)
      const r: any = await tx.status(o.webpayToken)
      const authorized = r.response_code === 0 && ['AUTHORIZED', 'CAPTURED'].includes(r.status ?? '')
      const flag = authorized ? '🔴 COBRADO' : '✅ no cobrado'
      console.log(`  ${CL(o.createdAt)} | ${o.restaurant?.name} | ${o.customerName} | $${o.total} | status=${r.status} rc=${r.response_code} → ${flag}`)
      if (authorized) charged.push({ ...o, trStatus: r.status, amount: r.amount })
    } catch (e: any) {
      console.log(`  ${CL(o.createdAt)} | ${o.restaurant?.name} | ${o.customerName} | $${o.total} | status ERROR: ${e?.message?.slice(0, 80)}`)
    }
  }

  console.log(`\n=== RESUMEN ===`)
  console.log(`  Revisados: ${errs.length}`)
  console.log(`  🔴 COBRADOS con pedido en 'failed' (a reconciliar/reembolsar): ${charged.length}`)
  for (const c of charged) {
    console.log(`     • ${CL(c.createdAt)} | ${c.restaurant?.name} | ${c.customerName} ${c.customerPhone ?? ''} | $${c.amount ?? c.total} | orderId=${c.id}`)
  }
  if (!charged.length) console.log(`  ✅ Ninguno quedó cobrado. El 422 no capturó dinero en estos casos.`)
}
main().catch(e => console.error(e)).finally(() => prisma.$disconnect())
