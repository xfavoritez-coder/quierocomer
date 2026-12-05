import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { sesionPanel } from "@/lib/sesionServidor";

/** Nombre de quien hace la acción en el panel (dueño o miembro del equipo). */
export async function quienEs(req: NextRequest): Promise<string | null> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId || panelId === "demo") return panelId === "demo" ? "Demo" : null;
  try {
    if (panelId.startsWith("tm_")) {
      const m = await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { name: true } });
      return m?.name || null;
    }
    const o = await prisma.restaurantOwner.findUnique({ where: { id: panelId }, select: { name: true } });
    return o?.name || null;
  } catch {
    return null;
  }
}
