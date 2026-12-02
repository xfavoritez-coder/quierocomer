/**
 * Agrega (aditivo, seguro) la columna photoUrl a Driver.
 * Correr: npx tsx scripts/add-driver-photo-column.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })
config() // .env como respaldo
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

async function main() {
  const before = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Driver'
      AND column_name = 'photoUrl'`
  console.log('Ya existe photoUrl:', before.length > 0)

  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "photoUrl" TEXT`)
  console.log('✓ Driver.photoUrl')

  const after = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Driver'
      AND column_name = 'photoUrl'`
  console.log('Estado final photoUrl:', after.length > 0)
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
