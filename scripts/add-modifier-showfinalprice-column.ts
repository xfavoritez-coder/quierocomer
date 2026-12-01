/**
 * Agrega (aditivo, seguro) la columna showOptionFinalPrice a ModifierTemplateGroup.
 * Carta QR: muestra el precio final por opción y oculta el precio base. Default false.
 * Correr: npx tsx scripts/add-modifier-showfinalprice-column.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })
config() // .env como respaldo
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

async function main() {
  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "ModifierTemplateGroup" ADD COLUMN IF NOT EXISTS "showOptionFinalPrice" BOOLEAN NOT NULL DEFAULT false`
  )
  const cols = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ModifierTemplateGroup'
      AND column_name = 'showOptionFinalPrice'`
  console.log('✓ Columna presente:', cols.map((c) => c.column_name).join(', ') || '(ninguna)')
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
