"use client";

import { createContext, useContext } from "react";

export interface SessionData {
  role: "SUPERADMIN" | "OWNER" | string;
  name: string;
  restaurants: { id: string; name: string; slug: string; qrToken?: string | null; ecommerceEnabled?: boolean; bodegaEnabled?: boolean; centroPedidosEnabled?: boolean; posEnabled?: boolean; appEnabled?: boolean; orderingNavHidden?: boolean; viewerSections?: string[] | null; menuSections?: string[] | null; campanasOn?: boolean; reservasOn?: boolean }[];
  selectedRestaurantId: string | null;
  isSuper: boolean;
  loading: boolean;
  error: boolean;
  setSelectedRestaurant: (id: string) => void;
  logout: () => void;
}

export const SessionContext = createContext<SessionData | null>(null);

export function useSessionContext(): SessionData | null {
  return useContext(SessionContext);
}
