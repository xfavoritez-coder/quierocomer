import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Config del POS nativo SERVER-AUTHORITATIVE: mesas / sectores / garzones.
// Fuente de verdad = tablas Prisma PosTable/PosSector/PosStaff (reemplaza el
// event-sourcing en Dexie/pos_events que un wipe borraba). Mismo auth que la
// caja y que el board de mesas (assertOwnership) → sin regresión de permisos.

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

// ── Mapeos DB (camelCase) → forma que ya usan los tipos del cliente (snake) ──
type DbTable = { id: string; restaurantId: string; number: number; label: string | null; sectorId: string | null; x: number; y: number; active: boolean; splittable: boolean; splitFrom: string | null; splitLabel: string | null };
type DbSector = { id: string; restaurantId: string; name: string; position: number };
type DbStaff = { id: string; restaurantId: string; name: string; pinHash: string; role: string; active: boolean };

const toClientTable = (t: DbTable) => ({ id: t.id, restaurant_id: t.restaurantId, number: t.number, label: t.label ?? undefined, sector_id: t.sectorId ?? undefined, x: t.x, y: t.y, active: t.active, splittable: t.splittable, split_from: t.splitFrom ?? undefined, split_label: t.splitLabel ?? undefined });
const toClientSector = (s: DbSector) => ({ id: s.id, restaurant_id: s.restaurantId, name: s.name, position: s.position });
const toClientStaff = (s: DbStaff) => ({ id: s.id, restaurant_id: s.restaurantId, name: s.name, pin_hash: s.pinHash, role: s.role, active: s.active });

// ── Lecturas del cuerpo (acepta forma snake del cliente) ──
interface InTable { id?: string; number?: number; label?: string; sector_id?: string | null; x?: number; y?: number; active?: boolean; splittable?: boolean; split_from?: string | null; split_label?: string | null; shape?: string }

// ── Forma de la mesa (cuadrada/redonda) ──
// Vive en la columna "PosTable"."shape", que se agrega a mano con SQL. A propósito NO está
// en el modelo de Prisma: así, si el código llega a producción antes que la columna,
// las consultas normales de mesas siguen funcionando y todas se ven cuadradas.
async function readShapes(restaurantId: string): Promise<Map<string, string>> {
  try {
    const rows = await prisma.$queryRaw<{ id: string; shape: string | null }[]>`SELECT id, shape FROM "PosTable" WHERE "restaurantId" = ${restaurantId}`;
    return new Map(rows.map((r) => [r.id, r.shape === "round" ? "round" : "square"]));
  } catch { return new Map(); }
}
async function writeRoundShapes(restaurantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  try { await prisma.$executeRaw`UPDATE "PosTable" SET shape = 'round' WHERE "restaurantId" = ${restaurantId} AND id = ANY(${ids})`; } catch { /* sin columna aún */ }
}
async function tablesWithShape(restaurantId: string, tables: DbTable[]) {
  const shapes = await readShapes(restaurantId);
  return tables.map((t) => ({ ...toClientTable(t), shape: shapes.get(t.id) ?? "square" }));
}
interface InSector { id?: string; name?: string; position?: number }
interface InStaff { id?: string; name?: string; role?: string; pin_hash?: string; active?: boolean }

function cuid(): string {
  // id simple y único para altas nuevas (en backfill se conserva el id de Dexie).
  return "pt_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** GET /api/pos/config?restaurantId=X → { tables, sectors, staff } (forma cliente). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const [tables, sectors, staff] = await Promise.all([
    prisma.posTable.findMany({ where: { restaurantId }, orderBy: { number: "asc" } }),
    prisma.posSector.findMany({ where: { restaurantId }, orderBy: { position: "asc" } }),
    prisma.posStaff.findMany({ where: { restaurantId }, orderBy: { name: "asc" } }),
  ]);
  return NextResponse.json(
    { tables: await tablesWithShape(restaurantId, tables), sectors: sectors.map(toClientSector), staff: staff.map(toClientStaff) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** POST /api/pos/config → { restaurantId, action, ... } */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const restaurantId = String(body.restaurantId || "");
  const action = String(body.action || "");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  switch (action) {
    // ── Reemplaza el set completo de mesas (mismo modelo "set" del Dexie) ──
    // Conserva los ids entrantes (altas sin id → id nuevo). deleteMany+createMany
    // en transacción = el set queda EXACTAMENTE como lo mandó el cliente.
    case "tables.set": {
      const rows = Array.isArray(body.tables) ? (body.tables as InTable[]) : [];
      const data = rows.map((t) => ({
        id: String(t.id || cuid()),
        restaurantId,
        number: Math.round(Number(t.number) || 0),
        label: t.label ? String(t.label) : null,
        sectorId: t.sector_id ? String(t.sector_id) : null,
        x: Math.round(Number(t.x) || 0),
        y: Math.round(Number(t.y) || 0),
        active: t.active !== false,
        splittable: t.splittable === true,
        splitFrom: t.split_from ? String(t.split_from) : null,
        splitLabel: t.split_label ? String(t.split_label) : null,
      }));
      await prisma.$transaction([
        prisma.posTable.deleteMany({ where: { restaurantId } }),
        ...(data.length ? [prisma.posTable.createMany({ data })] : []),
      ]);
      await writeRoundShapes(restaurantId, rows.map((t, i) => (t.shape === "round" ? data[i].id : null)).filter((x): x is string => !!x));
      const tables = await prisma.posTable.findMany({ where: { restaurantId }, orderBy: { number: "asc" } });
      return NextResponse.json({ tables: await tablesWithShape(restaurantId, tables) });
    }

    // ── Reemplaza el set completo de sectores ──
    case "sectors.set": {
      const rows = Array.isArray(body.sectors) ? (body.sectors as InSector[]) : [];
      const data = rows.map((s, i) => ({
        id: String(s.id || cuid()),
        restaurantId,
        name: String(s.name || "").trim(),
        position: Number.isFinite(Number(s.position)) ? Math.round(Number(s.position)) : i,
      })).filter((s) => s.name);
      await prisma.$transaction([
        prisma.posSector.deleteMany({ where: { restaurantId } }),
        ...(data.length ? [prisma.posSector.createMany({ data })] : []),
      ]);
      const sectors = await prisma.posSector.findMany({ where: { restaurantId }, orderBy: { position: "asc" } });
      return NextResponse.json({ sectors: sectors.map(toClientSector) });
    }

    // ── Garzón: alta/upsert individual (lo que usa el panel de garzones) ──
    case "staff.add": {
      const s = (body.staff || {}) as InStaff;
      const name = String(s.name || "").trim();
      if (!name) return NextResponse.json({ error: "Falta el nombre" }, { status: 400 });
      const id = String(s.id || cuid());
      const saved = await prisma.posStaff.upsert({
        where: { id },
        create: { id, restaurantId, name, role: String(s.role || "garzon"), pinHash: String(s.pin_hash || ""), active: s.active !== false },
        update: { name, role: String(s.role || "garzon"), active: s.active !== false },
      });
      return NextResponse.json({ staff: toClientStaff(saved as DbStaff) });
    }

    // ── Garzón: baja (hard delete; el garzón se guarda por NOMBRE en el pedido,
    //    así que borrar la fila no deja referencias huérfanas) ──
    case "staff.delete": {
      const staffId = String(body.staffId || "");
      if (!staffId) return NextResponse.json({ error: "Falta staffId" }, { status: 400 });
      await prisma.posStaff.deleteMany({ where: { id: staffId, restaurantId } });
      return NextResponse.json({ ok: true });
    }

    // ── Reemplaza el set completo de garzones (solo para el backfill inicial) ──
    case "staff.set": {
      const rows = Array.isArray(body.staff) ? (body.staff as InStaff[]) : [];
      const data = rows.map((s) => ({
        id: String(s.id || cuid()),
        restaurantId,
        name: String(s.name || "").trim(),
        role: String(s.role || "garzon"),
        pinHash: String(s.pin_hash || ""),
        active: s.active !== false,
      })).filter((s) => s.name);
      await prisma.$transaction([
        prisma.posStaff.deleteMany({ where: { restaurantId } }),
        ...(data.length ? [prisma.posStaff.createMany({ data })] : []),
      ]);
      const staff = await prisma.posStaff.findMany({ where: { restaurantId }, orderBy: { name: "asc" } });
      return NextResponse.json({ staff: staff.map(toClientStaff) });
    }

    // ── Dividir una mesa en 2 mitades (ej: mesa 8 → 8A + 8B) ──
    case "tables.split": {
      const tableId = String(body.tableId || "");
      if (!tableId) return NextResponse.json({ error: "Falta tableId" }, { status: 400 });
      const parent = await prisma.posTable.findFirst({ where: { id: tableId, restaurantId } });
      if (!parent) return NextResponse.json({ error: "Mesa no encontrada" }, { status: 404 });
      const baseLabel = parent.label || String(parent.number);
      // Crear 2 mitades
      const idA = cuid(), idB = cuid();
      await prisma.$transaction([
        // Desactivar la mesa padre
        prisma.posTable.update({ where: { id: tableId }, data: { active: false } }),
        // Crear mitad A
        prisma.posTable.create({ data: { id: idA, restaurantId, number: parent.number, label: `${baseLabel}A`, sectorId: parent.sectorId, x: parent.x - 30, y: parent.y, active: true, splittable: false, splitFrom: tableId, splitLabel: "A" } }),
        // Crear mitad B
        prisma.posTable.create({ data: { id: idB, restaurantId, number: parent.number, label: `${baseLabel}B`, sectorId: parent.sectorId, x: parent.x + 30, y: parent.y, active: true, splittable: false, splitFrom: tableId, splitLabel: "B" } }),
      ]);
      const tables = await prisma.posTable.findMany({ where: { restaurantId }, orderBy: { number: "asc" } });
      return NextResponse.json({ tables: await tablesWithShape(restaurantId, tables) });
    }

    // ── Unir 2 mitades de vuelta a la mesa original ──
    case "tables.merge": {
      const tableId = String(body.tableId || ""); // ID de cualquiera de las 2 mitades
      if (!tableId) return NextResponse.json({ error: "Falta tableId" }, { status: 400 });
      const half = await prisma.posTable.findFirst({ where: { id: tableId, restaurantId } });
      if (!half?.splitFrom) return NextResponse.json({ error: "Esta mesa no es una mitad" }, { status: 400 });
      // Reactivar padre y eliminar ambas mitades
      const halves = await prisma.posTable.findMany({ where: { splitFrom: half.splitFrom, restaurantId } });
      await prisma.$transaction([
        prisma.posTable.update({ where: { id: half.splitFrom }, data: { active: true } }),
        prisma.posTable.deleteMany({ where: { id: { in: halves.map(h => h.id) } } }),
      ]);
      const tables = await prisma.posTable.findMany({ where: { restaurantId }, orderBy: { number: "asc" } });
      return NextResponse.json({ tables: await tablesWithShape(restaurantId, tables) });
    }

    default:
      return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
  }
}
