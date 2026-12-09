"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import SkeletonLoading from "@/components/admin/SkeletonLoading";
import ExportarCarta from "@/components/exportar/ExportarCarta";
import ActivarCarta from "@/components/v2/menudigital/ActivarCarta";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { usePanelLang } from "@/lib/i18n/panel";

interface Restaurant {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
}

interface Category {
  id: string;
  name: string;
  position: number;
}

interface DishTranslation {
  lang: string;
  name: string | null;
  description: string | null;
}

interface Dish {
  id: string;
  name: string;
  description: string | null;
  price: number;
  discountPrice: number | null;
  photos: string[];
  categoryId: string;
  position: number;
  translations: DishTranslation[];
}

interface CategoryTranslation {
  categoryId: string;
  lang: string;
  name: string;
}

const F = "var(--font-display)";

export default function ExportarCartaPage() {
  const { t } = usePanelLang();
  const { selectedRestaurantId, setSelectedRestaurant, loading: sessionLoading } = useAdminSession();
  // Exportar PDF viene con la Carta inteligente (dueño, dic 2026). El panel ve PREMIUM a quien la tiene (planDelPanel);
  // los planes pagados antiguos (Silver/Gold) la siguen teniendo. Con plan gratis se muestra «Activar Carta inteligente».
  const { activePlan } = usePanelSession();
  const conCarta = ["SILVER", "GOLD", "PREMIUM"].includes(String(activePlan).toUpperCase());
  const searchParams = useSearchParams();
  const ridFromUrl = searchParams.get("rid");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryTranslations, setCategoryTranslations] = useState<CategoryTranslation[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isPaid, setIsPaid] = useState(false);

  // If magic link includes a specific restaurant ID, force-select it
  useEffect(() => {
    if (ridFromUrl && setSelectedRestaurant) setSelectedRestaurant(ridFromUrl);
  }, [ridFromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const restaurantId = ridFromUrl || selectedRestaurantId;

  useEffect(() => {
    if (!restaurantId) return;
    setLoading(true);
    setError(false);
    fetch(`/api/admin/exportar?restaurantId=${restaurantId}`)
      .then((r) => {
        if (!r.ok) throw new Error("fetch error");
        return r.json();
      })
      .then((data) => {
        setRestaurant(data.restaurant);
        setCategories(data.categories);
        setCategoryTranslations(data.categoryTranslations ?? []);
        setDishes(data.dishes);
        setIsPaid(data.isPaid ?? false);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [restaurantId]);

  if (sessionLoading) return <SkeletonLoading type="form" />;
  if (!conCarta) return <ActivarCarta feature="export_pdf" />;
  if (loading) return <SkeletonLoading type="form" />;
  if (error || !restaurant)
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <p style={{ color: "var(--adm-text2)", fontFamily: F }}>
          {t("export_load_error")}
        </p>
      </div>
    );

  // Filter: only categories that have active dishes with valid name and price > 0
  const validDishes = dishes.filter((d) => d.name.trim() && d.price > 0);
  const catIdsWithDishes = new Set(validDishes.map((d) => d.categoryId));
  const filteredCategories = categories.filter((c) => catIdsWithDishes.has(c.id));

  return (
    <ExportarCarta
      restaurant={restaurant}
      categories={filteredCategories}
      categoryTranslations={categoryTranslations}
      dishes={validDishes}
      isPaid={isPaid}
    />
  );
}
