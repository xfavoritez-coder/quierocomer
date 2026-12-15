// Estados del CRM de /ventas. Lead.crmStatus lo comparten /leads (llamadas), el flujo de terreno de /ventas
// y este CRM: aquí se juntan los de ambos para poder ver y mover cualquier local.
export const CRM_ESTADOS = [
  { id: "nuevo", label: "Nuevo", color: "#78716C" },
  { id: "llamando", label: "No contesta", color: "#B45309" },
  { id: "contactado", label: "Contactado", color: "#7C3AED" },
  { id: "demo_hecha", label: "Demo hecha", color: "#2563EB" },
  { id: "interesado", label: "Interesado", color: "#8B5CF6" },
  { id: "registro_enviado", label: "Registro enviado", color: "#D97706" },
  { id: "activo", label: "Activo", color: "#15803D" },
  { id: "cliente_qc", label: "Cliente QuieroComer", color: "#A86E00" }, // ya paga un plan (dueño, dic 2026)
  { id: "cerrado", label: "Cerrado", color: "#A16207" },
  { id: "no_interesado", label: "No interesado", color: "#A8A29E" },
  { id: "no_existe", label: "No existe", color: "#DC2626" },
  { id: "perdido", label: "Perdido", color: "#DC2626" },
] as const;

export const CRM_IDS = new Set<string>(CRM_ESTADOS.map((e) => e.id));
// «Registrado» lo ponía el sistema solo (al registrarse en el panel o desde terreno) y no decía nada de la venta:
// en el CRM se muestra y se cuenta como «Nuevo» (dueño, dic 2026). El dato guardado no se toca.
export const ESTADOS_COMO_NUEVO = ["nuevo", "registrado"] as const;
export const estadoVisible = (id: string) => (id === "registrado" ? "nuevo" : id);
export const estadoCrm = (id: string) => { const v = estadoVisible(id); return CRM_ESTADOS.find((e) => e.id === v) ?? { id: v, label: v || "Sin estado", color: "#78716C" }; };

/** Pestañas del CRM (cada una con su URL: /ventas/crm?ver=…). */
export const CRM_GRUPOS = [
  { id: "todos", label: "Todos", estados: null },
  { id: "nuevos", label: "Nuevos", estados: ["nuevo", "registrado"] },
  { id: "en-proceso", label: "En proceso", estados: ["llamando", "contactado", "demo_hecha"] },
  { id: "interesados", label: "Interesados", estados: ["interesado", "registro_enviado"] },
  { id: "ganados", label: "Ganados", estados: ["activo", "cliente_qc", "cerrado"] },
  { id: "descartados", label: "Descartados", estados: ["no_interesado", "no_existe", "perdido"] },
] as const;

export type CrmNota = { text?: string; ts?: string; by?: string; kind?: string; value?: string; seguimiento?: string };
