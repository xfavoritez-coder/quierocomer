import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import SurveyForm from "@/components/ecommerce/SurveyForm";

export const dynamic = "force-dynamic";

const REST_SELECT = { id: true, name: true, logoUrl: true, cartaAccentColor: true, ecommerceStoreConfig: true } as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Tu opinión nos importa", robots: { index: false } };
}

export default async function EncuestaPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ stars?: string }> }) {
  const { orderId } = await params;
  const { stars: starsParam } = await searchParams;
  const preselectedStars = starsParam ? Math.min(5, Math.max(1, parseInt(starsParam) || 0)) : undefined;
  const preview = orderId.startsWith("preview_");

  let restaurant: { id: string; name: string; logoUrl: string | null; cartaAccentColor: string | null; ecommerceStoreConfig: unknown } | null = null;
  let customerName: string | null = null;
  let realOrderId: string | null = null;
  let alreadyAnswered = false;
  let savedRatings: Record<string, number> | undefined;

  if (preview) {
    restaurant = await prisma.restaurant.findUnique({ where: { id: orderId.slice("preview_".length) }, select: REST_SELECT });
  } else {
    const order = await prisma.onlineOrder.findUnique({
      where: { id: orderId },
      select: { id: true, customerName: true, restaurant: { select: REST_SELECT } },
    });
    if (!order) return notFound();
    restaurant = order.restaurant;
    customerName = order.customerName;
    realOrderId = order.id;
    // Solo cuenta como «ya respondida» si dejó comentario. Si al tocar la estrella del correo se guardó
    // solo la nota, al volver a abrir el link puede agregar su comentario (antes veía «Gracias» y no podía).
    const existing = await prisma.ecommerceSurveyResponse.findUnique({ where: { orderId }, select: { comment: true, ratings: true } });
    alreadyAnswered = !!existing?.comment?.trim();
    if (existing && !alreadyAnswered && existing.ratings && typeof existing.ratings === "object") {
      savedRatings = {};
      for (const [k, v] of Object.entries(existing.ratings as Record<string, { v?: number }>)) {
        const n = Number(v?.v); if (n >= 1 && n <= 5) savedRatings[k] = n;
      }
    }
  }
  if (!restaurant) return notFound();

  const cfg = parseStoreConfig(restaurant.ecommerceStoreConfig, { accent: restaurant.cartaAccentColor });
  const questions = cfg.survey.questions.filter((q) => q.active).map((q) => ({ id: q.id, text: q.text }));

  return (
    <SurveyForm
      orderId={realOrderId}
      preview={preview}
      storeName={restaurant.name}
      logoUrl={restaurant.logoUrl}
      accent={cfg.primaryColor}
      questions={questions}
      intro={cfg.survey.intro}
      thankYou={cfg.survey.thankYou}
      customerName={customerName}
      alreadyAnswered={alreadyAnswered}
      preselectedStars={preselectedStars}
      savedRatings={savedRatings}
    />
  );
}
