/**
 * Envía una PUSH DE PRUEBA a los dispositivos registrados de un repartidor.
 *
 * Uso:
 *   npx tsx scripts/test-driver-push.ts                 → lista los últimos 20 tokens registrados
 *   npx tsx scripts/test-driver-push.ts <username>      → envía a los dispositivos de ese repartidor
 *   npx tsx scripts/test-driver-push.ts <tokenAPNs>     → envía a ese token exacto
 *
 * Para ENVIAR de verdad necesita las llaves APNs (están en Vercel):
 *   vercel env pull .env.local     (trae APNS_AUTH_KEY_B64 / APNS_KEY_ID / APNS_TEAM_ID / APNS_ENV)
 * Sin esas variables igual LISTA los tokens registrados (útil para confirmar el registro).
 */
import { config } from 'dotenv'
// .env.push (opcional): archivo APARTE con las llaves APNs, para NO tocar tu .env.local.
//   vercel env pull .env.push     → escribe ahí las variables de Vercel
// dotenv no sobreescribe variables ya cargadas, así que .env.push tiene prioridad
// y .env.local solo rellena lo que falte.
config({ path: '.env.push' })
config({ path: '.env.local' })
config()
import { PrismaClient } from '@prisma/client'
import { sendApns, sendFcm, type NativePushPayload } from '../src/lib/ecommerce/nativePush'

const DRIVER_BUNDLE_ID = process.env.APNS_DRIVER_BUNDLE_ID || 'cl.handroll.deliverydriver'
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } })

async function main() {
  const arg = (process.argv[2] || '').trim()

  let devices: { platform: string; token: string; driverId: string; lastSeenAt: Date }[]
  if (/^[0-9a-fA-F]{40,}$/.test(arg)) {
    devices = await prisma.driverDevice.findMany({ where: { token: arg } })
  } else if (arg) {
    const drivers = await prisma.driver.findMany({ where: { username: arg }, select: { id: true } })
    devices = await prisma.driverDevice.findMany({ where: { driverId: { in: drivers.map(d => d.id) } } })
  } else {
    devices = await prisma.driverDevice.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 20 })
  }

  console.log(`\nDispositivos registrados: ${devices.length}`)
  for (const d of devices) {
    console.log(`  · ${d.platform.padEnd(7)} token=${d.token.slice(0, 14)}…  driver=${d.driverId}  visto=${new Date(d.lastSeenAt).toISOString()}`)
  }
  if (devices.length === 0) {
    console.log('\nNo hay tokens. Instala la build 12 en el iPhone, inicia sesión en la app y vuelve a correr esto.')
    return
  }

  if (!process.env.APNS_AUTH_KEY_B64 || !process.env.APNS_KEY_ID || !process.env.APNS_TEAM_ID) {
    console.log('\n⚠️  Faltan las llaves APNs locales (están en Vercel). Para enviar de verdad,')
    console.log('    sin tocar tu .env.local, trae las variables a un archivo APARTE:')
    console.log('    vercel env pull .env.push')
    console.log('    Luego vuelve a correr: npx tsx scripts/test-driver-push.ts ' + (arg || '<username>'))
    console.log('    (puedes borrar .env.push al terminar)')
    return
  }

  const payload: NativePushPayload = {
    title: '🧪 Push de prueba',
    body: 'Si ves esto, las notificaciones push funcionan 🎉',
    url: '/',
    tag: 'driver-test',
  }

  console.log(`\nEnviando push de prueba (bundle ${DRIVER_BUNDLE_ID})…`)
  for (const d of devices) {
    const r = d.platform === 'android'
      ? await sendFcm(d.token, payload)
      : await sendApns(d.token, payload, DRIVER_BUNDLE_ID)
    const detail = r.ok ? 'OK ✅' : `FALLÓ (status=${r.status ?? '-'} reason=${r.reason ?? '-'})${r.invalid ? ' [token inválido]' : ''}`
    console.log(`  → ${d.platform} ${d.token.slice(0, 14)}…: ${detail}`)
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
