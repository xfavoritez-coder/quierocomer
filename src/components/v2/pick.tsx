"use client";
// Elige entre la pantalla actual (v1) y la nueva (v2) según el interruptor qc_ui.
import { useUiVersion } from "@/lib/admin/uiVersion";

export function pickUi<P extends object>(V1: React.ComponentType<P>, V2: React.ComponentType<P>) {
  return function Picked(props: P) {
    const v = useUiVersion();
    if (v === null) return null;
    return v === "v2" ? <V2 {...props} /> : <V1 {...props} />;
  };
}
