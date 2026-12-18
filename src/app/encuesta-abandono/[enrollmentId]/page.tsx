import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Metadata } from "next";
import AbandonmentSurveyForm from "@/components/ecommerce/AbandonmentSurveyForm";

export const metadata: Metadata = { title: "Tu opinión nos importa", robots: "noindex" };

export default async function AbandonmentSurveyPage({ params, searchParams }: { params: Promise<{ enrollmentId: string }>; searchParams: Promise<{ r?: string }> }) {
  const { enrollmentId } = await params;
  const { r: preselectedReason } = await searchParams;

  const enrollment = await prisma.recoveryEnrollment.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true, automation: true, customerName: true, surveyReason: true, surveyAnsweredAt: true, openedAt: true, clickedAt: true, status: true,
      restaurant: { select: { name: true, logoUrl: true, ecommerceStoreConfig: true } },
    },
  });

  if (!enrollment || enrollment.automation !== "abandonment_survey") return notFound();

  const cfg = enrollment.restaurant.ecommerceStoreConfig as Record<string, unknown> | null;
  const accent = (typeof cfg?.primaryColor === "string" && /^#/.test(cfg.primaryColor)) ? cfg.primaryColor : "#e63946";
  const logoUrl = (typeof cfg?.storeLogoUrl === "string" && cfg.storeLogoUrl) ? cfg.storeLogoUrl : enrollment.restaurant.logoUrl;

  // Antes aquí se guardaba la respuesta apenas se abría el link (?r=…). Los antivirus de correo (Outlook Safe
  // Links, Mimecast…) abren TODOS los links del correo a los ~15 s de llegar, así que quedaban respuestas falsas
  // (dic 2026: 149 de 393 respuestas llegaron antes de 60 s). Ahora la página no guarda nada al cargarse:
  // el formulario la guarda desde el navegador cuando la página está abierta frente a una persona.
  return (
    <div style={{ minHeight: "100dvh", background: "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <AbandonmentSurveyForm
        enrollmentId={enrollment.id}
        storeName={enrollment.restaurant.name}
        logoUrl={logoUrl}
        accent={accent}
        customerName={enrollment.customerName}
        alreadyAnswered={!!enrollment.surveyAnsweredAt}
        preselectedReason={preselectedReason || enrollment.surveyReason || undefined}
      />
    </div>
  );
}
