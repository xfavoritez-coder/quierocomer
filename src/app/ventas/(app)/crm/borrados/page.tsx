import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentSeller } from "@/lib/ventas/session";
import RefrescoCrm from "../RefrescoCrm";

const msAhora = () => Date.now();

export const dynamic = "force-dynamic";
export const metadata = { title: "Borrados · CRM · QuieroComer Ventas" };

// Locales borrados del CRM («Borrar cliente», dueño dic 2026). No se borran de la base de datos: quedan aquí,
// escondidos y aparte, solo para administradores, por resguardo. Desde su ficha se pueden restaurar.
export default async function CrmBorradosPage() {
  const seller = await getCurrentSeller();
  if (seller?.role !== "ADMIN") notFound();
  const leads = await prisma.lead.findMany({
    where: { crmStatus: "eliminado", OR: [{ captureSource: null }, { captureSource: { not: "example" } }] },
    orderBy: { updatedAt: "desc" },
    take: 300,
    select: { id: true, localName: true, ownerName: true, commune: true, city: true, whatsapp: true, email: true, crmStatusHistory: true },
  });
  const fmt = (d: string) => new Date(d).toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Santiago" });

  return (
    <div className="vx">
      <RefrescoCrm t={msAhora()} />
      <Link href="/ventas/crm" style={{ color: "var(--ink-2)", fontSize: 14, textDecoration: "none" }}>← CRM</Link>
      <div className="crm-hd" style={{ marginTop: 10 }}>
        <div>
          <h1>Borrados</h1>
          <p>Locales que se borraron del CRM. Están guardados aparte y no cuentan en ninguna lista. Entra a uno para restaurarlo. Solo lo ven los administradores.</p>
        </div>
      </div>
      {leads.length === 0 ? (
        <div className="crm-list crm-empty">No hay locales borrados.</div>
      ) : (
        <div className="crm-list">
          {leads.map((l) => {
            const h = ((l.crmStatusHistory ?? []) as { status?: string; ts?: string; by?: string }[]).filter((x) => x?.status === "eliminado" && x.ts).pop();
            return (
              <Link key={l.id} href={`/ventas/crm/${l.id}`} className="crm-row">
                <div style={{ minWidth: 0 }}>
                  <div className="n">{l.localName || "Local sin nombre"}</div>
                  <div className="s">{[l.ownerName && !/ import$/i.test(l.ownerName) ? l.ownerName : "", l.commune || l.city, l.whatsapp || l.email].filter(Boolean).join(" · ")}</div>
                </div>
                <span className="crm-pill" style={{ color: "#DC2626", background: "#DC26261A" }}>Borrado</span>
                <div className="w">{h?.ts ? <span className="ventas-mono">{fmt(h.ts)}{h.by ? ` · ${h.by}` : ""}</span> : null}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
