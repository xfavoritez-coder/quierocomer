/**
 * Crea la tabla "ImportedCustomer" (clientes importados de bases externas — solo contactos).
 * ADITIVO, IDEMPOTENTE y SEGURO (CREATE TABLE/INDEX IF NOT EXISTS). NO usa db push.
 * Es tabla Prisma (acceso server-side vía prisma.importedCustomer): sin RLS/grants/realtime.
 *
 * Correr contra prod ANTES de desplegar el código nuevo:
 *   npx tsx scripts/create-imported-customers-table.ts
 */
import { config } from 'dotenv'; config({ path: '.env.local' }); config()
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "ImportedCustomer" (
     "id" TEXT NOT NULL,
     "restaurantId" TEXT NOT NULL,
     "dedupKey" TEXT NOT NULL,
     "phoneKey" TEXT NOT NULL DEFAULT '',
     "phoneRaw" TEXT,
     "email" TEXT,
     "name" TEXT,
     "address" TEXT,
     "orders" INTEGER NOT NULL DEFAULT 1,
     "totalSpent" INTEGER NOT NULL DEFAULT 0,
     "avgTicket" INTEGER NOT NULL DEFAULT 0,
     "lastOrderAt" TIMESTAMP(3),
     "firstOrderAt" TIMESTAMP(3),
     "favDay" TEXT,
     "favProduct" TEXT,
     "source" TEXT,
     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
     CONSTRAINT "ImportedCustomer_pkey" PRIMARY KEY ("id")
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ImportedCustomer_restaurantId_dedupKey_key" ON "ImportedCustomer" ("restaurantId","dedupKey")`,
  `CREATE INDEX IF NOT EXISTS "ImportedCustomer_restaurantId_idx" ON "ImportedCustomer" ("restaurantId")`,
]

async function main() {
  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  for (const sql of STATEMENTS) {
    await prisma.$executeRawUnsafe(sql)
    console.log('✓', sql.trim().split('\n')[0])
  }
  const check = await prisma.$queryRawUnsafe<{ table_name: string }[]>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema='public' AND table_name = 'ImportedCustomer'`,
  )
  console.log('Tabla presente:', check.map(r => r.table_name))
  if (check.length !== 1) { console.error('✗ Falta la tabla'); process.exit(1) }
  console.log('OK — lista para desplegar el código.')
}
main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
