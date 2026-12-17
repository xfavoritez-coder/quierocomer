// Íconos de línea de los módulos (gris; ámbar si está activo): sin emojis de colores.
// Los usan Mi suscripción de una sucursal y la de «Todas las sucursales».
import { QrCode, MessageCircle, Gift, Bike, Route, UtensilsCrossed, Users, FileText, Package, TrendingUp, Sparkles, CalendarDays } from "lucide-react";

const ICONO_NOMBRE: [RegExp, React.ComponentType<{ className?: string }>][] = [[/carta\s*qr|men[uú]\s*digital/i, QrCode], [/whats\s*app/i, MessageCircle], [/loyalty/i, Gift], [/apps?\s*(de\s*)?delivery/i, Bike], [/repartidor/i, Route], [/mesas/i, UtensilsCrossed], [/recuperaci/i, Users], [/boleta/i, FileText], [/inventario|bodega/i, Package], [/finanzas/i, TrendingUp], [/^\s*reservas?\b/i, CalendarDays]];
const MOD_ID: Record<string, React.ComponentType<{ className?: string }>> = { "carta-qr": QrCode, "pedidos-wa": MessageCircle, loyalty: Gift, "apps-delivery": Bike, repartidores: Route, mesas: UtensilsCrossed, recuperacion: Users, boletas: FileText, inventario: Package, finanzas: TrendingUp, reservas: CalendarDays };
export const iconoMod = (a: { id: string; name: string }) => { const I = MOD_ID[a.id] || ICONO_NOMBRE.find(([re]) => re.test(a.name))?.[1] || Sparkles; return <I />; };
