"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";

interface PanelRestaurant {
  id: string;
  name: string;
  slug: string;
  branchName?: string | null;
  logoUrl?: string | null;
  qrToken?: string | null;
  plan?: string;
  hasToteat?: boolean;
  isDemo?: boolean;
  multiMenuEnabled?: boolean;
  hasControl?: boolean;
  hasFinancial?: boolean;
  profileType?: string;
}

export interface PanelSession {
  role: string;
  name: string;
  /** Correo de quien inició sesión (null en el demo). */
  email: string | null;
  restaurants: PanelRestaurant[];
  selectedRestaurantId: string | null;
  teamMember: boolean;
  loading: boolean;
  error: boolean;
  mustChangePassword: boolean;
  seenFeatures: string[];
}

const SELECTED_KEY = "panel_selected_restaurant";

// ── Global store for panel (separate from admin) ──
let _session: PanelSession = {
  role: "OWNER",
  name: "",
  email: null,
  restaurants: [],
  selectedRestaurantId: null,
  teamMember: false,
  loading: true,
  error: false,
  mustChangePassword: false,
  seenFeatures: [],
};
let _listeners = new Set<() => void>();
let _fetched = false;

function notify() {
  _listeners.forEach((l) => l());
}

function getSnapshot() {
  return _session;
}

function subscribe(listener: () => void) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

function fetchSession() {
  if (_fetched) return;
  _fetched = true;

  fetch("/api/panel/me")
    .then((r) => {
      if (!r.ok) throw new Error("Not auth");
      return r.json();
    })
    .then((data) => {
      const savedId = typeof window !== "undefined" ? localStorage.getItem(SELECTED_KEY) : null;
      const validSaved = data.restaurants.some((r: PanelRestaurant) => r.id === savedId);
      _session = {
        role: data.role,
        name: data.name,
        email: typeof data.email === "string" ? data.email : null,
        restaurants: data.restaurants,
        selectedRestaurantId: validSaved ? savedId : (data.selectedRestaurantId || data.restaurants[0]?.id || null),
        teamMember: data.teamMember || false,
        loading: false,
        error: false,
        mustChangePassword: data.mustChangePassword || false,
        seenFeatures: data.seenFeatures || [],
      };
      notify();
    })
    .catch(() => {
      _session = { ..._session, loading: false, error: true };
      notify();
    });
}

/** Call before navigating to /panel after login to ensure fresh fetch */
export function resetPanelSession() {
  _fetched = false;
  _session = {
    role: "OWNER",
    name: "",
    email: null,
    restaurants: [],
    selectedRestaurantId: null,
    teamMember: false,
    loading: true,
    error: false,
    mustChangePassword: false,
    seenFeatures: [],
  };
  notify();
}

export function usePanelSession() {
  const session = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    fetchSession();
  }, []);

  const setSelectedRestaurant = useCallback((id: string) => {
    localStorage.setItem(SELECTED_KEY, id);
    // Usuario de equipo con acceso multi-sucursal: la autorización por local va
    // ligada a la cookie panel_id (una fila TeamMember por sucursal). Hay que
    // intercambiar la cookie en el servidor y recargar para re-scopear el panel.
    if (_session.teamMember) {
      fetch("/api/panel/switch-branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: id }),
      })
        .then((r) => { if (!r.ok) throw new Error("switch failed"); return r.json(); })
        .then(() => { window.location.reload(); })
        .catch(() => { alert("No se pudo cambiar de sucursal."); });
      return;
    }
    _session = { ..._session, selectedRestaurantId: id };
    notify();
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/panel/logout", { method: "POST" });
    sessionStorage.removeItem("panel_session");
    localStorage.removeItem(SELECTED_KEY);
    _fetched = false;
    _session = {
      role: "OWNER",
      name: "",
      email: null,
      restaurants: [],
      selectedRestaurantId: null,
      teamMember: false,
      loading: true,
      error: false,
      mustChangePassword: false,
      seenFeatures: [],
    };
    window.location.href = "/entrar"; // login nuevo (lanzamiento, dic 2026)
  }, []);

  const clearMustChangePassword = useCallback(() => {
    _session = { ..._session, mustChangePassword: false };
    notify();
  }, []);

  const markFeatureSeen = useCallback((feature: string) => {
    if (_session.seenFeatures.includes(feature)) return;
    _session = { ..._session, seenFeatures: [..._session.seenFeatures, feature] };
    notify();
    fetch("/api/panel/seen-feature", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feature }),
    }).catch(() => {});
  }, []);

  const activePlan = session.restaurants.find(r => r.id === session.selectedRestaurantId)?.plan || "FREE";

  return { ...session, setSelectedRestaurant, logout, clearMustChangePassword, markFeatureSeen, activePlan };
}
