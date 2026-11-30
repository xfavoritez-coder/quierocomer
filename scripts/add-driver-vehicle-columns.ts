/**
 * Agrega (aditivo, seguro) las columnas vehicleType y vehicleColor a Driver.
 * Correr: npx tsx scripts/add-driver-vehicle-columns.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })
config() // .env como respaldo
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

async function main() {
  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "vehicleType" TEXT`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "vehicleColor" TEXT`)
  const cols = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Driver'
      AND column_name IN ('vehicleType', 'vehicleColor')`
  console.log('✓ Columnas presentes:', cols.map((c) => c.column_name).join(', '))
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
