import { NextRequest, NextResponse } from 'next/server'
import { soloSuperadmin } from "@/lib/adminAuth";
import { revalidateQrCache } from '@/lib/qr/revalidateQrCache'

export async function POST(req: NextRequest) {
  const noAuth = soloSuperadmin(req); if (noAuth) return noAuth;
  try {
    const { slug } = await req.json()
    if (!slug) return NextResponse.json({ error: 'slug required' }, { status: 400 })
    revalidateQrCache(slug)
    return NextResponse.json({ ok: true, slug })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
