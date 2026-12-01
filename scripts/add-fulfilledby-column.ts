import { config } from 'dotenv'; config({ path: '.env.local' }); config()
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })
async function main() {
  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "OnlineOrder" ADD COLUMN IF NOT EXISTS "fulfilledByRestaurantId" TEXT`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OnlineOrder_fulfilledByRestaurantId_idx" ON "OnlineOrder" ("fulfilledByRestaurantId")`)
  const c = await prisma.$queryRaw<{column_name:string}[]>`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='OnlineOrder' AND column_name='fulfilledByRestaurantId'`
  console.log('✓ columna:', c.map(x=>x.column_name).join(',')||'(ninguna)')
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
