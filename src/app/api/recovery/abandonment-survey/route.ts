import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/** POST /api/recovery/abandonment-survey
 *  Registra la respuesta de la encuesta de abandono.
 *  Body: { enrollmentId, reason, detail?, comment? } */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { enrollmentId, reason, detail, comment, visto } = body as {
      enrollmentId?: string; reason?: string; detail?: string; comment?: string; visto?: boolean;
    };

    // «visto»: la página se abrió en un navegador de verdad (lo manda el formulario al cargar). Puede traer el
    // motivo que el cliente tocó en el correo. Sin «visto», el motivo es obligatorio (botón Enviar).
    if (!enrollmentId || (!reason && !visto)) {
      return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
    }

    // Verificar que el enrollment existe y es de tipo abandonment_survey
    const enrollment = await prisma.recoveryEnrollment.findUnique({
      where: { id: enrollmentId },
      select: { id: true, automation: true, surveyAnsweredAt: true, openedAt: true, clickedAt: true, status: true },
    });

    if (!enrollment || enrollment.automation !== "abandonment_survey") {
      return NextResponse.json({ error: "Encuesta no encontrada" }, { status: 404 });
    }

    // Apertura y clic reales (antes se marcaban al cargar la página, también con los antivirus de correo).
    const now = new Date();
    const visita: Record<string, unknown> = {};
    if (!enrollment.openedAt) visita.openedAt = now;
    if (!enrollment.clickedAt) visita.clickedAt = now;
    if (["sent", "delivered", "opened"].includes(enrollment.status)) visita.status = "clicked";

    // Solo la visita, sin motivo (entró al link sin elegir, o ya había respondido).
    if (!reason || (visto && enrollment.surveyAnsweredAt)) {
      if (Object.keys(visita).length > 0) await prisma.recoveryEnrollment.update({ where: { id: enrollmentId }, data: visita });
      return NextResponse.json({ ok: true, visto: true });
    }

    // Si ya respondió, solo permitir agregar detalle/comentario (no cambiar razón)
    if (enrollment.surveyAnsweredAt) {
      const updateData: Record<string, unknown> = { ...visita };
      if (detail) updateData.surveyDetail = detail.slice(0, 100);
      if (comment) updateData.surveyComment = comment.slice(0, 500);
      if (Object.keys(updateData).length > 0) {
        await prisma.recoveryEnrollment.update({ where: { id: enrollmentId }, data: updateData });
      }
      return NextResponse.json({ ok: true, updated: true });
    }

    await prisma.recoveryEnrollment.update({
      where: { id: enrollmentId },
      data: {
        ...visita,
        surveyReason: reason.slice(0, 50),
        surveyDetail: detail?.slice(0, 100) || null,
        surveyComment: comment?.slice(0, 500) || null,
        surveyAnsweredAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[abandonment-survey] error:", e);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
