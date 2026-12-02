/**
 * Publica el APK de la app de repartidores (QuieroComer Delivery) a QuieroComer,
 * igual que /admin/ajustes → "App de repartidores":
 *   1. sube el .apk a Supabase Storage (bucket "fotos", apks/…) con la anon key
 *   2. setea driver_app_apk_url + driver_app_latest_version (y min/notes opcionales)
 *
 * Uso:
 *   npx tsx scripts/publish-driver-apk.ts <ruta-apk> <version> [--min <minVer>] [--notes "..."]
 * Ej.:
 *   npx tsx scripts/publish-driver-apk.ts ~/dev/RepartidoresAPP-sim/build/app/outputs/flutter-apk/app-release.apk 0.3.3
 */
import { config } from 'dotenv'
config({ path: '.env.local' }); config()
import { readFileSync } from 'fs'
import { homedir } from 'os'
import { createClient } from '@supabase/supabase-js'
// setPlatformSetting se importa DINÁMICO dentro de main() para que @/lib/prisma lea
// las env vars DESPUÉS de que dotenv las cargue (si no, DATABASE_URL llega vacío).

async function main() {
  const argv = process.argv.slice(2)
  const positionals: string[] = []
  let min: string | null = null
  let notes: string | null = null
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min') min = argv[++i] ?? null
    else if (argv[i] === '--notes') notes = argv[++i] ?? null
    else positionals.push(argv[i])
  }
  const [apkPathRaw, version] = positionals
  if (!apkPathRaw || !version) {
    console.error('Uso: npx tsx scripts/publish-driver-apk.ts <ruta-apk> <version> [--min <v>] [--notes "..."]')
    process.exit(1)
  }
  const apkPath = apkPathRaw.startsWith('~') ? apkPathRaw.replace(/^~/, homedir()) : apkPathRaw

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
  if (!url || !anon) { console.error('Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY'); process.exit(1) }
  const supabase = createClient(url, anon)

  const bytes = readFileSync(apkPath)
  const storagePath = `apks/quierocomer-delivery-${version}-${Date.now()}.apk`
  console.log(`Subiendo ${(bytes.length / 1e6).toFixed(1)} MB a fotos/${storagePath} …`)
  const { error } = await supabase.storage.from('fotos').upload(storagePath, bytes, {
    contentType: 'application/vnd.android.package-archive',
    upsert: true,
  })
  if (error) { console.error('Error subiendo a Storage:', error.message); process.exit(1) }
  const { data } = supabase.storage.from('fotos').getPublicUrl(storagePath)
  const publicUrl = data.publicUrl

  const { setPlatformSetting } = await import('../src/lib/platformSettings')
  await setPlatformSetting('driver_app_apk_url', publicUrl)
  await setPlatformSetting('driver_app_latest_version', version)
  if (min) await setPlatformSetting('driver_app_min_version', min)
  if (notes) await setPlatformSetting('driver_app_release_notes', notes)

  console.log('✓ APK publicado en QuieroComer')
  console.log('  driver_app_apk_url       =', publicUrl)
  console.log('  driver_app_latest_version =', version, min ? `| min=${min}` : '')
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
