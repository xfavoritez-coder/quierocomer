import { NextRequest } from "next/server";
import { redirect } from "next/navigation";

/**
 * GET /api/billing/subscription-pay/return
 * Flow redirects here after the user completes payment.
 * The confirm webhook handles the actual activation.
 * We just redirect to the subscription page with a success param.
 */
export async function GET(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  return Response.redirect(`${baseUrl}/panel/suscripcion?upgraded=ok`, 303);
}

export async function POST(req: NextRequest) {
  return GET(req);
}
