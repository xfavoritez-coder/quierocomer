import { prisma } from "@/lib/prisma";

// Direcciones que el dueño pidió dejarle a un local del CRM que entró sin dirección (dic 2026). El Lead guarda la
// dirección como nota «address» (igual que terreno, el formulario del Marketplace y la ficha del CRM).
// Se aplica una sola vez: solo si el lead todavía no tiene ninguna nota «address» (si alguien ya le puso una, no se toca).
// Solo agrega la nota; nunca borra ni cambia otra cosa. Corre una vez por servidor (después no cuesta nada).
const PENDIENTES = [
  {
    nombre: "daawat", // «Daawat Grill Comida India», formulario del Marketplace, 15 dic 2026
    correo: "raghuchawhan@gmail.com",
    texto: "Seminario 118, Providencia",
    lat: -33.4410986,
    lng: -70.6297141,
    placeId: "ChIJt5fYaYLFYpYRkS4DVdEQWrE",
    comuna: "Providencia",
  },
];

type Nota = { kind?: string; value?: string };
let corrida: Promise<void> | null = null;

export function aplicarDireccionesPendientes(): Promise<void> {
  corrida ??= (async () => {
    for (const p of PENDIENTES) {
      const leads = await prisma.lead.findMany({
        where: { localName: { contains: p.nombre, mode: "insensitive" } },
        select: { id: true, email: true, commune: true, crmNotes: true },
        take: 20,
      });
      for (const l of leads) {
        const notas = (Array.isArray(l.crmNotes) ? l.crmNotes : []) as Nota[];
        const suCorreo = (l.email || "").trim().toLowerCase() === p.correo || notas.some((n) => n?.kind === "email" && (n.value || "").trim().toLowerCase() === p.correo);
        if (!suCorreo || notas.some((n) => n?.kind === "address")) continue;
        await prisma.lead.update({
          where: { id: l.id },
          data: {
            crmNotes: { push: { kind: "address", value: p.texto, text: `Dirección: ${p.texto}`, ts: new Date().toISOString(), by: "QuieroComer", lat: p.lat, lng: p.lng, placeId: p.placeId } },
            ...(l.commune ? {} : { commune: p.comuna }),
          },
        });
      }
    }
  })().catch(() => { corrida = null; }); // si falló (base caída), se reintenta en la próxima visita
  return corrida;
}
