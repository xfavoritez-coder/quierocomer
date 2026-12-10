"use client";

import { useSyncExternalStore, useEffect } from "react";

export type BillingStatus = {
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  hasSubscription: boolean;
  activeFlowPlan: string | null;
  billingExempt?: boolean;
  trialUsed?: boolean;
  lastPaymentAt?: string | null;
  sessions30d?: number;
  hasAutoRenewal?: boolean;
  hasLoyalty?: boolean;
  mpPayerEmail?: string | null;
  [key: string]: unknown;
};

// ── Module-level singleton: one fetch per restaurantId ──

let _status: BillingStatus | null = null;
let _rid: string | null = null;
let _loading = false;
let _pedido: string | null = null; // local cuyo estado ya se pidió al servidor
let _listeners = new Set<() => void>();

function notify() { _listeners.forEach((l) => l()); }
function getSnapshot() { return _status; }
function subscribe(listener: () => void) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

// Último estado conocido por local (dueño, dic 2026): la cinta roja «Tu plan venció…» sale al tiro al abrir
// cualquier sección, en vez de aparecer tarde y empujar la página. Después se confirma con el servidor.
const CLAVE = (rid: string) => `qc_billing_${rid}`;
function leerGuardado(rid: string): BillingStatus | null {
  try { const v = localStorage.getItem(CLAVE(rid)); return v ? (JSON.parse(v) as BillingStatus) : null; } catch { return null; }
}
function guardar(rid: string, d: BillingStatus) {
  try { localStorage.setItem(CLAVE(rid), JSON.stringify(d)); } catch { /* sin almacenamiento */ }
}

/** Parte con lo último guardado del local, ANTES del primer dibujo (sin esto la cinta aparecía un instante
 *  después que la página: «desaparece y aparece» en cada recarga, dueño dic 2026). */
function partirConGuardado(restaurantId: string) {
  if (_rid === restaurantId || typeof window === "undefined") return;
  _status = leerGuardado(restaurantId);
  _rid = restaurantId;
}

function fetchBilling(restaurantId: string) {
  if (_rid === restaurantId && _pedido === restaurantId && (_status || _loading)) return;
  // Nuevo restaurantId: partir con lo último guardado de ese local (o nada)
  if (_rid !== restaurantId) {
    _status = leerGuardado(restaurantId);
    _rid = restaurantId;
    if (_status) notify();
  }
  _loading = true;
  _pedido = restaurantId;
  fetch(`/api/billing/status?restaurantId=${restaurantId}`)
    .then((r) => r.ok ? r.json() : null)
    .then((d) => {
      if (d && _rid === restaurantId) {
        _status = d;
        guardar(restaurantId, d);
        notify();
      }
    })
    .catch(() => {})
    .finally(() => { _loading = false; });
}

/** Fuerza un re-fetch (tras cambio de plan, pago, etc.) */
export function refreshBillingStatus() {
  if (_rid) {
    _loading = false;
    _status = null;
    _pedido = null;
    fetchBilling(_rid);
  }
}

/**
 * Hook compartido: todos los componentes que lo usen reciben el mismo
 * BillingStatus con un solo fetch a /api/billing/status.
 */
export function useBillingStatus(restaurantId: string | null): BillingStatus | null {
  if (restaurantId) partirConGuardado(restaurantId);
  const status = useSyncExternalStore(subscribe, getSnapshot, () => null);

  useEffect(() => {
    if (restaurantId) fetchBilling(restaurantId);
  }, [restaurantId]);

  return status;
}
