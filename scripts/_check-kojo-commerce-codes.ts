import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL })
function parse(j: any): any { return j && typeof j === 'object' ? j : {} }

async function main() {
  const rests = await prisma.restaurant.findMany({
    where: { name: { contains: 'Kojo', mode: 'insensitive' } },
    select: { name: true, slug: true, ecommerceConfig: true },
    orderBy: { slug: 'asc' },
  })
  console.log('=== Config Webpay por local Kojo ===')
  console.log('(El código de comercio NO es secreto — va en cada voucher. El apiKey sí lo es: solo muestro largo.)\n')
  const codes = new Map<string, string[]>()
  for (const r of rests) {
    const w = parse(r.ecommerceConfig).webpay || {}
    const code = w.commerceCode ? String(w.commerceCode) : '(falta)'
    const keyLen = w.apiKey ? String(w.apiKey).length : 0
    console.log(`  ${r.slug}`)
    console.log(`      env=${w.env ?? '-'} | commerceCode=${code} | apiKey=${keyLen ? `PRESENTE(len ${keyLen})` : 'FALTA'}`)
    if (!codes.has(code)) codes.set(code, [])
    codes.get(code)!.push(r.slug)
  }
  console.log('\n=== ¿Comparten código de comercio? ===')
  for (const [code, slugs] of codes) {
    console.log(`  ${code}  →  ${slugs.length} local(es): ${slugs.join(', ')}`)
  }
}
main().catch(e => console.error(e)).finally(() => prisma.$disconnect())
