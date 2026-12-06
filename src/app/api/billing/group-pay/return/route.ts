/** Flow vuelve aquí después del pago conjunto; la activación la hace ./confirm (webhook). */
export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  return Response.redirect(`${baseUrl}/panel/suscripcion?pago=ok`, 303);
}
export async function POST() {
  return GET();
}
