import { NextRequest, NextResponse } from "next/server";
import { logActivity } from "@/lib/admin/logActivity";
import { sesionPanel } from "@/lib/sesionServidor";

/**
 * POST /api/panel/activity
 * Body: { restaurantId, action, details? }
 *
 * Lightweight endpoint for tracking panel navigation and actions.
 * Fire-and-forget — always returns 200.
 */
export async function POST(req: NextRequest) {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return NextResponse.json({ ok: true });

  try {
    const { restaurantId, action, details } = await req.json();
    if (restaurantId && action) {
      logActivity(restaurantId, action, details || undefined, panelId, req);
    }
  } catch {}

  return NextResponse.json({ ok: true });
}
