import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { MINIMO_PUBLICO, opinionesQC } from "@/lib/marketplace/valoraciones";

// Admin: valoración QuieroComer de todos los locales (nota, opiniones y comentarios).
export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const d = await opinionesQC(null, 500);
  const ids = [...new Set(d.lista.map((o) => o.local))];
  const rs = ids.length ? await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nom = new Map(rs.map((r) => [r.id, r.name]));
  const por = new Map<string, { local: string; nombre: string; n: number; suma: number }>();
  for (const o of d.lista) { const x = por.get(o.local) || { local: o.local, nombre: nom.get(o.local) || "Local", n: 0, suma: 0 }; x.n++; x.suma += o.estrellas; por.set(o.local, x); }
  const locales = [...por.values()].map((x) => ({ ...x, promedio: Math.round((x.suma / x.n) * 10) / 10, publico: x.n >= MINIMO_PUBLICO })).sort((a, b) => b.n - a.n);
  return NextResponse.json({ ...d, lista: d.lista.map((o) => ({ ...o, nombreLocal: nom.get(o.local) || "Local" })), locales, minimo: MINIMO_PUBLICO });
}
