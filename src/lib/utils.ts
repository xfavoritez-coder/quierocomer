import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Helper de clases de shadcn/ui: combina y resuelve conflictos de Tailwind. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatNombre(nombre: string): string {
  const parts = nombre.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || "";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}
