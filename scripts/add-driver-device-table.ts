/**
 * Crea (aditivo, idempotente) la tabla DriverDevice para push al repartidor.
 * NO usar prisma db push (borra tablas raw). Correr: npx tsx scripts/add-driver-device-table.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' }); config()
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

async function main() {
  await prisma.$executeRawUnsafe(`SET statement_timeout = 0`)
  await prisma.$executeRawUnsafe(`SET lock_timeout = 0`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "DriverDevice" (
      "id" TEXT PRIMARY KEY,
      "driverId" TEXT NOT NULL,
      "restaurantId" TEXT NOT NULL,
      "platform" TEXT NOT NULL,
      "token" TEXT NOT NULL,
      "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "DriverDevice_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`)
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "DriverDevice_token_key" ON "DriverDevice"("token")`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "DriverDevice_driverId_idx" ON "DriverDevice"("driverId")`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "DriverDevice_restaurantId_idx" ON "DriverDevice"("restaurantId")`)

  const cols = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'DriverDevice' ORDER BY ordinal_position`
  console.log('DriverDevice columns:', cols.map(c => c.column_name).join(', '))
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
