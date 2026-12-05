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
let _listeners = new Set<() => void>();

function notify() { _listeners.forEach((l) => l()); }
function getSnapshot() { return _status; }
function subscribe(listener: () => void) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

function fetchBilling(restaurantId: string) {
  if (_rid === restaurantId && (_status || _loading)) return;
  // Nuevo restaurantId: resetear
  if (_rid !== restaurantId) {
    _status = null;
    _rid = restaurantId;
  }
  _loading = true;
  fetch(`/api/billing/status?restaurantId=${restaurantId}`)
    .then((r) => r.ok ? r.json() : null)
    .then((d) => {
      if (d && _rid === restaurantId) {
        _status = d;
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
    fetchBilling(_rid);
  }
}

/**
 * Hook compartido: todos los componentes que lo usen reciben el mismo
 * BillingStatus con un solo fetch a /api/billing/status.
 */
export function useBillingStatus(restaurantId: string | null): BillingStatus | null {
  const status = useSyncExternalStore(subscribe, getSnapshot, () => null);

  useEffect(() => {
    if (restaurantId) fetchBilling(restaurantId);
  }, [restaurantId]);

  return status;
}
