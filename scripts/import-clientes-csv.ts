/**
 * Importa un CSV de clientes externos a la tabla ImportedCustomer (SOLO contactos).
 * Idempotente: borra lo previo de ese (restaurantId, source) y reinserta.
 *
 *   npx tsx scripts/import-clientes-csv.ts "<ruta.csv>" <restaurantId> [source]
 *
 * Por defecto: Hand Roll (cmo22e53z0000l404vsw2cksk), source "import".
 */
import { config } from 'dotenv'; config({ path: '.env.local' }); config()
import { readFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'
import { parseClientesCsv } from '../src/lib/ecommerce/importedCustomers'

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

const csvPath = process.argv[2]
const restaurantId = process.argv[3] || 'cmo22e53z0000l404vsw2cksk'
const source = process.argv[4] || 'import'

async function main() {
  if (!csvPath) { console.error('Falta la ruta del CSV'); process.exit(1) }
  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true, name: true } })
  if (!rest) { console.error('✗ No existe restaurant', restaurantId); process.exit(1) }
  console.log('Local destino:', rest.name, `(${rest.id})`)

  const text = readFileSync(csvPath, 'utf8')
  const { records, total, skipped, dupes, columns } = parseClientesCsv(text, restaurantId, source)
  console.log('Columnas detectadas:', Object.entries(columns).filter(([, v]) => v).map(([k]) => k).join(', '))
  console.log(`Filas: ${total} · válidos: ${records.length} · sin teléfono/correo: ${skipped} · repetidos en archivo: ${dupes}`)
  if (!records.length) { console.error('✗ No hay registros válidos'); process.exit(1) }

  const del = await prisma.importedCustomer.deleteMany({ where: { restaurantId, source } })
  console.log(`Borrados previos (${source}): ${del.count}`)

  let done = 0
  const CHUNK = 500
  for (let i = 0; i < records.length; i += CHUNK) {
    const slice = records.slice(i, i + CHUNK)
    await prisma.importedCustomer.createMany({ data: slice, skipDuplicates: true })
    done += slice.length
    process.stdout.write(`\rInsertados: ${done}/${records.length}`)
  }
  console.log('\n✓ Importación lista.')

  // Muestra de estados calculables (fecha de último pedido presente)
  const conFecha = records.filter(r => r.lastOrderAt).length
  console.log(`Con fecha de último pedido: ${conFecha}/${records.length}`)
}
main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
