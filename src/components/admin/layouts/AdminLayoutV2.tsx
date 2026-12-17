"use client";
// Diseño nuevo de la app unificada (decisión 004). Menú blanco con acento ámbar.
// Usa EXACTAMENTE la misma lógica de visibilidad que AdminLayoutOwner (buildNav +
// menuSections por usuario): solo cambia cómo se agrupa y se ve. Se activa por
// local con la cookie `qc_ui=v2` (ver src/lib/admin/uiVersion.ts).
import { Fragment, useState, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Home, UtensilsCrossed, BarChart3, Receipt, Bike, MessageCircle, Store, QrCode, Smartphone,
  Users, Gift, Package, TrendingUp, Settings, CreditCard, HelpCircle, ChevronRight, ChevronDown,
  Search, X, LogOut, User, ExternalLink, Check, Shield, Undo2, Plus, PanelLeft, Play, ChevronsUpDown, GripVertical, Link2, Megaphone, CalendarDays,
} from "lucide-react";
import { MODS, usable, type LoyaltyInfo } from "@/components/v2/modulos/catalogo";
import { buildNav, type NavSection } from "./AdminLayoutOwner";
import { usePanelLang } from "@/lib/i18n/panel";
import { setUiVersion } from "@/lib/admin/uiVersion";
import AvisoDisenoNuevo from "@/components/v2/AvisoDisenoNuevo";
import { LogoLocalCtx } from "@/components/v2/LogoLocal";
import Recorrido, { abrirRecorrido } from "@/components/v2/Recorrido";
import { VistaSucursalProvider, leerVista, guardarVista, type VistaSucursal } from "@/components/v2/vistaSucursal";
import { ROL, rolDe } from "@/components/v2/usuarios/roles";
import { Campana, useConteo, AVISOS_CSS } from "@/components/v2/avisos/Avisos";
import { supabase } from "@/lib/supabase";

interface Restaurant { id: string; name: string; slug: string; logoUrl?: string | null; plan?: string; hasToteat?: boolean; profileType?: string; branchName?: string | null }

interface Props {
  name: string;
  /** Correo de quien inició sesión (/api/panel/me). */
  email?: string | null;
  restaurants: Restaurant[];
  selectedRestaurantId: string | null;
  setSelectedRestaurant: (id: string) => void;
  logout: () => void;
  basePath?: string;
  activePlan?: string;
  isDemo?: boolean;
  hasLoyalty?: boolean;
  role?: string;
  /** Cinta de aviso (plan vencido o por vencer) a todo el ancho, arriba de la página. */
  aviso?: React.ReactNode;
  /** De la cuenta (/api/panel/me): aquí viene el orden del menú que la persona dejó («menu-orden:{...}»). */
  seenFeatures?: string[];
  children: React.ReactNode;
}

type V2Item = { label: string; href: string; external?: boolean };
// main: el primer ítem es el link del propio grupo (Punto de venta → el tablero) y el resto es su
// submenú, que se ve mientras se está dentro (prototipo `POS_SUB` / `inPos`).
type V2Group = { id: string; label: string; icon: any; items: V2Item[]; badge?: string; locked?: boolean; main?: boolean };
/** Módulos sin activar (004 · Vitrina): id del grupo del menú → dirección de su vitrina. */
type Locked = Record<string, string>;
// Grupo del menú de cada módulo con vitrina (en el catálogo se usan los ids del prototipo).
const GRUPO_MENU: Record<string, string> = { online: "tienda", menudig: "menudig", whatsapp: "whatsapp", app: "app", loyalty: "loyalty", delivery: "repartidores", pos: "pos", inventario: "inventario", finanzas: "finanzas", campanas: "campanas", reservas: "reservas" };
// Permiso de rol (menuSections) que corresponde a cada grupo con vitrina: si el rol lo esconde, no se muestra ni la vitrina.
const SECCION_GRUPO: Record<string, string> = { tienda: "ecommerce", menudig: "carta", whatsapp: "ordering", app: "app", loyalty: "loyalty", repartidores: "motoristas", pos: "pos", inventario: "bodega", finanzas: "administracion" };
type V2Block = { sec?: string; groups: V2Group[] };

// Nombres de los sub-ítems en el diseño nuevo (por href relativo a /panel).
const LABELS: Record<string, string> = {
  "": "Inicio",
  "/menus": "Productos",
  "/pagina-links": "Diseño",
  "/pagina-links/botones": "Botones",
  "/pagina-links/configuracion": "Configuración",
  "/menu-digital/tu-qr": "Tu QR",
  "/ecommerce/tu-qr": "Tu QR",
  "/pedir-online/tu-qr": "Tu QR",
  "/loyalty/tu-qr": "Tu QR",
  "/pagina-links/tu-qr": "Tu QR",
  "/analytics": "Reportes",
  "/clientes": "Clientes",
  "/campanas": "Resumen",
  "/campanas/recuperacion": "Recuperación",
  "/campanas/lista": "Campañas",
  "/campanas/automaticas": "Automáticas",
  "/reservas": "Hoy",
  "/reservas/calendario": "Calendario",
  "/reservas/resenas": "Reseñas",
  "/reservas/clientes": "Clientes",
  "/reservas/configuracion": "Configuración",
  "/clientes/satisfaccion-y-resenas": "Satisfacción y reseñas",
  "/ecommerce/encuesta": "Encuestas",
  "/menu-digital/resenas": "Reseñas",
  "/pagina-links/resenas": "Reseñas",
  "/mas-modulos/mensajes-de-cumpleanos": "Mensajes de cumpleaños",
  "/menus?tab=multimenu": "Multi-carta",
  "/anuncios": "Anuncios",
  "/control": "Control",
  "/exportar": "Exportar PDF",
  "/garzon": "Llamar al garzón",
  "/gestion-fila": "Fila de espera",
  "/valoraciones": "Valoraciones",
  "/qr": "Generar QR",
  "/ajustes": "Configuración",
  "/menu-digital/reportes": "Reportes",
  "/pedir-online/pedidos": "Pedidos",
  "/pedir-online/clientes": "Clientes",
  "/pedir-online/valoraciones": "Valoraciones",
  "/pedir-online": "Configuración",
  "/live": "En vivo",
  "/ecommerce/pedidos": "Pedidos",
  "/ecommerce/cupones": "Cupones",
  "/ecommerce/anuncios": "Anuncios",
  "/ecommerce/navidad": "Navidad",
  "/ecommerce/encuestas": "Encuestas",
  "/ecommerce/clientes": "Clientes",
  "/ecommerce/reportes": "Reportes",
  "/ecommerce/paginas": "Páginas",
  "/ecommerce/configuracion": "Configuración",
  "/app": "Resumen",
  "/app/notificaciones": "Notificaciones",
  "/app/widget": "Widget",
  "/loyalty": "Cómo funciona",
  "/loyalty/tarjeta": "Configuración",
  "/loyalty/miembros": "Miembros",
  "/loyalty/notificaciones": "Notificaciones",
  "/loyalty/escanear": "Escanear",
  "/bodega": "Bodega",
  "/bodega/resumen": "Resumen",
  "/bodega/recetas": "Recetas",
  "/bodega/compras": "Compras",
  "/bodega/por-comprar": "Por comprar",
  "/bodega/familias": "Familias",
  "/bodega/proveedores": "Proveedores",
  "/bodega/conteo": "Conteo físico",
  "/bodega/configuracion": "Configuración",
  "/repartidores/seguimiento": "Seguimiento",
  "/repartidores": "Repartidores",
  "/repartidores/reportes-motoristas": "Reportes",
  "/repartidores/saldo": "Saldo",
  "/administracion/flujo": "Flujo de caja",
  "/administracion/conciliacion": "Conciliación bancaria",
  "/administracion/configuracion": "Configuración",
  "/configuracion/general": "Mi restaurante",
  "/usuarios": "Usuarios",
  "/perfil": "Mi perfil",
  "/roles": "Roles y permisos",
  "/notificaciones": "Notificaciones",
  "/avisos": "Notificaciones",
  "/integraciones": "Integraciones",
  "/integraciones/toteat": "Integraciones",
  "/caja-y-turnos": "Caja y turnos",
  "/punto-de-venta": "Punto de venta",
  "/punto-de-venta/historial": "Historial de pedidos",
  "/punto-de-venta/cocina": "Cocina (KDS)",
  "/punto-de-venta/tiempos": "Tiempos de entrega",
  "/punto-de-venta/agotar": "Agotar productos",
  "/punto-de-venta/configuracion": "Configuración",
  "/configuracion/horarios": "Horarios",
  "/configuracion/sucursales": "Sucursales y marcas",
  "/configuracion/pagos": "Métodos de pago",
  "/suscripcion": "Mi suscripción",
  "/ayuda": "Soporte",
  "/ecommerce/dashboard": "Ecommerce · resumen",
  "/ecommerce/usuarios": "Ecommerce · usuarios",
  "/ecommerce/eventos": "Ecommerce · eventos",
  "/carta-qr/dashboard": "Carta QR · resumen",
  "/carta-qr/usuarios": "Carta QR · usuarios",
};

/** Reagrupa las secciones ya filtradas (plan, módulos, permisos) en el menú del 004. */
type Ver = { reportes: boolean; clientes: boolean; reservas: boolean; reservasConfig: boolean };
function regroup(sections: NavSection[], base: string, locked: Locked = {}, masModulos = false, posSecs: string[] | null = null, ver: Ver = { reportes: true, clientes: true, reservas: true, reservasConfig: true }): { blocks: V2Block[]; bottom: V2Group[] } {
  const by: Record<string, NavSection | undefined> = {};
  sections.forEach((s) => { by[s.key] = s; });
  const rel = (h: string) => (h.startsWith(base) ? h.slice(base.length) : h);
  const ORDEN_TIENDA = ["/ecommerce/pedidos", "/ecommerce/clientes", "/ecommerce/cupones", "/ecommerce/anuncios", "/ecommerce/navidad", "/ecommerce/encuesta", "/ecommerce/paginas", "/ecommerce/reportes", "/ecommerce/tu-qr", "/ecommerce/configuracion"];
  const ordenTienda = (its: V2Item[]) => its.map((it, k) => ({ it, k, o: ORDEN_TIENDA.indexOf(rel(it.href)) })).sort((a, b) => (a.o < 0 ? 99 : a.o) - (b.o < 0 ? 99 : b.o) || a.k - b.k).map((x) => x.it);
  const items = (s: NavSection | undefined, filter?: (r: string) => boolean): V2Item[] =>
    (s?.items || [])
      .filter((i) => !filter || filter(rel(i.href)))
      .map((i) => ({ label: LABELS[rel(i.href)] ?? rel(i.href), href: i.href }));
  // Si el local no tiene el módulo, el grupo se muestra atenuado con «Activar» y lleva a su vitrina.
  const g = (id: string, label: string, icon: any, its: V2Item[], badge?: string, main?: boolean): V2Group | null =>
    locked[id] ? { id, label, icon, items: [{ label, href: locked[id] }], locked: true } : its.length ? { id, label, icon, items: its, badge, main } : null;
  // Punto de venta (004 L121-L127, prototipo POS_SUB): el POS se abre dentro de la app y debajo van
  // sus partes. Cada una se muestra según los permisos del POS de la persona (posSections; null = todas).
  const posVe = (sec: string) => !posSecs || posSecs.includes(sec);
  const posItems: V2Item[] = by["pos"]?.items.length ? [
    { label: "Ver punto de venta", href: `${base}/punto-de-venta` },
    // «Agotar productos» segundo, antes de caja (dueño, dic 2026): se usa a cada rato durante el servicio.
    ...(posVe("carta") ? [{ label: "Agotar productos", href: `${base}/punto-de-venta/agotar` }] : []),
    // Luego Historial de pedidos y después Caja y turnos (dueño, dic 2026).
    ...(posVe("historial") ? [{ label: "Historial de pedidos", href: `${base}/punto-de-venta/historial` }] : []),
    ...(posVe("caja") ? [{ label: "Caja y turnos", href: `${base}/caja-y-turnos` }] : []),
    ...(posVe("kds") ? [{ label: "Cocina (KDS)", href: `${base}/punto-de-venta/cocina` }] : []),
    // «Tiempos de entrega» salió del menú (ya están en la franja del POS); su dirección sigue funcionando.
    ...(posVe("config") ? [{ label: "Configuración", href: `${base}/punto-de-venta/configuracion` }] : []),
  ] : [];
  const carta = by["carta"];
  const has = (s: NavSection | undefined, r: string) => !!s?.items.some((i) => rel(i.href) === r);
  const clean = (xs: (V2Group | null)[]) => xs.filter(Boolean) as V2Group[];

  // «Control» (costos y márgenes) se quitó del menú (dueño, dic 2026: «quita control de inventario»). Antes iba en
  // Inventario (o en Menú digital si no había Bodega). La página /panel/control sigue existiendo, solo no sale en el menú.
  const blocks: V2Block[] = [
    { groups: clean([
      g("inicio", "Inicio", Home, items(by["dashboard"])),
      g("carta", "Mi carta", UtensilsCrossed, [
        ...items(by["mi-carta"]),
        // Sub-secciones de Mi carta como en el prototipo (hoy son pestañas de /panel/menus).
        ...(has(by["mi-carta"], "/menus") ? [
          { label: "Categorías", href: `${base}/menus?tab=categorias` },
          { label: "Modificadores", href: `${base}/menus?tab=modificadores` },
          // Acompañamientos (dueño, dic 2026): se usan en la tienda online y en el POS, por eso van en Mi carta.
          { label: "Acompañamientos", href: `${base}/menus?tab=acompanamientos` },
          { label: "Ofertas", href: `${base}/menus?tab=ofertas` },
          { label: "Tabla de precios", href: `${base}/menus?tab=precios` },
        ] : []),
        ...(has(by["mi-carta"], "/menus") ? [{ label: "Horarios especiales", href: `${base}/menus?tab=horarios` }] : []),
      // Dueño (dic 2026): el clic en «Mi carta» solo abre o cierra; «Productos» es la primera subsección.
      ]),
      // Reportes y Clientes son secciones propias (004): no dependen del permiso del Menú digital (ver `ver`).
      g("reportes", "Reportes", BarChart3, ver.reportes ? [{ label: "Reportes", href: `${base}/analytics` }] : []),
    ]) },
    { sec: "Operación", groups: clean([
      g("pos", "Punto de venta", Receipt, posItems),
      // Reservas (dueño, dic 2026): módulo propio. Va en Operación, junto al Punto de venta, porque el garzón lo usa
      // en pleno servicio (Hoy y Calendario). Reseñas y Clientes, con el permiso de Clientes; Configuración, solo
      // quien configura el local. Sin el módulo, lleva a su vitrina.
      ver.reservas ? g("reservas", "Reservas", CalendarDays, [
        { label: "Hoy", href: `${base}/reservas` },
        { label: "Calendario", href: `${base}/reservas/calendario` },
        ...(ver.clientes ? [{ label: "Reseñas", href: `${base}/reservas/resenas` }, { label: "Clientes", href: `${base}/reservas/clientes` }] : []),
        ...(ver.reservasConfig ? [{ label: "Configuración", href: `${base}/reservas/configuracion` }] : []),
      ]) : null,
      g("repartidores", "Repartidores", Bike, items(by["motoristas"])),
    ]) },
    { sec: "Canales de venta", groups: clean([
      // Orden pedido por el dueño (dic 2026): Tienda online, Menú digital, Página de links, Pedidos WhatsApp, App.
      // Encuestas es configuración: va como pestaña «Encuesta de satisfacción» en Configuración (?tab=encuesta).
      // Recuperación y Encuesta (dic 2026) se movieron desde Clientes: van justo después de Reportes.
      // Orden (dueño, dic 2026): Pedidos, Clientes, Cupones, Recuperación, Encuestas, Páginas, Reportes, Configuración.
      // «Tu QR» (dueño, dic 2026): cada módulo que se comparte tiene su QR, cartel e informe de escaneos (TuQrModulo).
      g("tienda", "Tienda online", Store, ordenTienda(items(by["ecommerce"], (r) => r !== "/ecommerce/encuestas").flatMap((i) => i.href === `${base}/ecommerce/cupones` ? [i, { label: "Anuncios", href: `${base}/ecommerce/anuncios` }, { label: "Navidad", href: `${base}/ecommerce/navidad` }] : i.href === `${base}/ecommerce/reportes` && ver.clientes ? [i, { label: "Encuestas", href: `${base}/ecommerce/encuesta` }] : i.href === `${base}/ecommerce/configuracion` ? [{ label: "Tu QR", href: `${base}/ecommerce/tu-qr` }, i] : [i]))),
      // Multi-carta va aquí (dueño, dic 2026: «esa función es para el menú digital»). Valoraciones es «Reseñas» (dic 2026,
      // antes en Clientes › Satisfacción y reseñas): va antes de Reportes.
      g("menudig", "Menú digital", QrCode, items(carta, (r) => !["/analytics", "/clientes", "/valoraciones", "/control"].includes(r)).map((i) => i.href.endsWith("/menus?tab=multimenu") ? { ...i, label: "Multi-carta" } : i)
        // Reportes del menú digital (página propia, al final del submenú).
        // «Tu QR» (dueño, dic 2026): QR de la carta, QR ya impresos y carta en tu dominio (antes en Página de links).
        .flatMap((i, k, xs) => k === xs.length - 1 ? [i, { label: "Tu QR", href: `${base}/menu-digital/tu-qr` }, { label: "Reportes", href: `${base}/menu-digital/reportes` }] : [i])),
      // Página de links (dic 2026): incluida para todos los locales; va después de Menú digital.
      // Reseñas (dueño, dic 2026) se movió desde Menú digital: va como subsección de Página de links.
      g("paginalinks", "Página de links", Link2, (carta?.items.length || by["ecommerce"]?.items.length) ? [{ label: "Diseño", href: `${base}/pagina-links` }, { label: "Botones", href: `${base}/pagina-links/botones` }, { label: "Configuración", href: `${base}/pagina-links/configuracion` }, { label: "Tu QR", href: `${base}/pagina-links/tu-qr` }, ...(ver.clientes ? [{ label: "Reseñas", href: `${base}/pagina-links/resenas` }] : [])] : [], undefined, true),
      g("whatsapp", "Pedidos Wsp", MessageCircle, items(by["ordering"]).flatMap((i) => i.href === `${base}/pedir-online` ? [i, { label: "Tu QR", href: `${base}/pedir-online/tu-qr` }] : [i])),
      g("app", "Mi App", Smartphone, items(by["app"])),
    ]) },
    { sec: "Clientes", groups: clean([
      g("clientes", "Clientes", Users, ver.clientes ? [{ label: "Todos los clientes", href: `${base}/clientes` }] : []),
      // Campañas y recuperación (dueño, dic 2026): un módulo propio, al nivel de Clientes y Loyalty. Junta Recuperación
      // (antes en Tienda online), Campañas (antes en Clientes) y las Automáticas. Sin el módulo, lleva a su vitrina.
      ver.clientes ? g("campanas", "Campañas", Megaphone, [
        { label: "Resumen", href: `${base}/campanas` },
        { label: "Recuperación", href: `${base}/campanas/recuperacion` },
        { label: "Campañas", href: `${base}/campanas/lista` },
        { label: "Automáticas", href: `${base}/campanas/automaticas` },
      ]) : null,
      g("loyalty", "Loyalty", Gift, items(by["loyalty"], (r) => r !== "/loyalty").flatMap((i) => i.href === `${base}/loyalty/tarjeta` ? [i, { label: "Tu QR", href: `${base}/loyalty/tu-qr` }] : [i])), // «Cómo funciona» va en un modal dentro de Configuración
    ]) },
    { sec: "Gestión", groups: clean([
      // Mermas es nueva (004 · v61): solo existe en el menú nuevo, después de Conteo físico.
      // «Inventario» (dueño, dic 2026): el clic solo abre o cierra. «Resumen» (consumo según ventas y alertas) va primero; luego «Bodega» (el stock).
      // Orden (dueño, dic 2026): Resumen, Bodega, Recetas, Por comprar (+ Familias), Compras, Proveedores; el resto después, como estaba.
      g("inventario", "Inventario", Package, ordenInventario([...items(by["bodega"])].flatMap((i) => i.href === `${base}/bodega` ? [{ label: "Resumen", href: `${base}/bodega/resumen` }, i, { label: "Recetas", href: `${base}/bodega/recetas` }] : i.href === `${base}/bodega/por-comprar` ? [i, { label: "Familias", href: `${base}/bodega/familias` }] : i.href === `${base}/bodega/conteo` ? [i, { label: "Mermas", href: `${base}/bodega/mermas` }] : [i]), base)),
      g("finanzas", "Finanzas", TrendingUp, items(by["administracion"])),
    ]) },
    { sec: "Superadmin", groups: clean([
      g("super", "Superadmin", Shield, [...items(by["super-ecommerce"]), ...items(by["super-carta-qr"])]),
    ]) },
  ].filter((b) => b.groups.length);

  const bottom = clean([
    // «Configuración» (dueño, dic 2026): como los otros grupos, el clic solo abre o cierra; «General» (Mi restaurante) es la primera subsección.
    g("config", "Configuración", Settings, items(by["config"]).flatMap((i) => i.href === `${base}/configuracion/general` ? [{ ...i, label: "General" }, { label: "Horarios", href: `${base}/configuracion/horarios` }, { label: "Sucursales y marcas", href: `${base}/configuracion/sucursales` }] : i.href === `${base}/usuarios` ? [i, { label: "Roles y permisos", href: `${base}/roles` }, { label: "Métodos de pago", href: `${base}/configuracion/pagos` }, { label: "Integraciones", href: `${base}/integraciones` }, { label: "Notificaciones", href: `${base}/notificaciones` }] : [i])),
    g("suscripcion", "Mi suscripción", CreditCard, items(by["subscription"]).map((i) => ({ ...i, label: "Mi suscripción" }))),
    g("soporte", "Soporte", HelpCircle, items(by["support"]).map((i) => ({ ...i, label: "Soporte" }))),
  ]);
  return { blocks, bottom };
}

const pathOf = (href: string) => href.split("?")[0];

type Orden = { secs: string[]; grupos: string[] };
const PREFIJO_ORDEN = "menu-orden:";
function leerOrden(sf?: string[]): Orden | null {
  const e = (sf || []).find((f) => f.startsWith(PREFIJO_ORDEN));
  if (!e) return null;
  try { const o = JSON.parse(e.slice(PREFIJO_ORDEN.length)); return Array.isArray(o?.secs) && Array.isArray(o?.grupos) ? o : null; } catch { return null; }
}
/** Ordena de forma estable: lo que está en `ref` según su posición; lo demás, al final y en su orden de siempre. */
function segun<T>(xs: T[], key: (x: T) => string, ref: string[]): T[] {
  const pos = (k: string) => { const i = ref.indexOf(k); return i < 0 ? 1e4 : i; };
  return xs.map((x, i) => ({ x, i })).sort((a, b) => pos(key(a.x)) - pos(key(b.x)) || a.i - b.i).map((o) => o.x);
}
function ordenar(blocks: V2Block[], o: Orden | null): V2Block[] {
  if (!o) return blocks;
  // El primer bloque (Inicio, Mi carta, Reportes) no tiene título y queda siempre arriba.
  const sinTit = blocks.filter((b) => !b.sec), conTit = segun(blocks.filter((b) => b.sec), (b) => b.sec!, o.secs);
  return [...sinTit, ...conTit].map((b) => ({ ...b, groups: segun(b.groups, (g) => g.id, o.grupos) }));
}

// Con «Todas las sucursales» o «Todas · {marca}» elegido arriba, casi todas las secciones muestran el aviso
// «Esta sección se ve por sucursal». Estas se ven normal: el Punto de venta (tablero e historial ya saben
// mostrar varias sucursales), Inicio y Reportes (suman las sucursales y muestran cada una) y las secciones de la
// cuenta o que ya juntan sucursales (rutas relativas a /panel).
const VEN_TODAS_EXACTO = ["/", "/analytics", "/punto-de-venta", "/punto-de-venta/historial", "/clientes", "/campanas", "/campanas/recuperacion", "/clientes/satisfaccion-y-resenas", "/ecommerce/encuesta", "/menu-digital/resenas", "/pagina-links/resenas", "/administracion/flujo", "/avisos"];
// Inventario (dueño, dic 2026): con «Todas» se ve normal y arriba se elige de qué sucursal es la bodega (bodega/layout.tsx).
const VEN_TODAS = ["/bodega", "/configuracion/sucursales", "/perfil", "/usuarios", "/roles", "/suscripcion", "/ayuda", "/mas-modulos"];

// Clic en el logo QuieroComer: gira el ícono y recarga el panel completo en Inicio.
function irInicioGirando(e: React.MouseEvent<HTMLAnchorElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  const a = e.currentTarget, href = a.href;
  a.classList.remove("v2-gira"); void a.offsetWidth; a.classList.add("v2-gira");
  setTimeout(() => { window.location.href = href; }, 450);
}

// Orden del menú «Inventario»: las secciones nombradas primero, el resto detrás en su orden de siempre.
const ORDEN_INVENTARIO = ["/bodega/resumen", "/bodega", "/bodega/recetas", "/bodega/por-comprar", "/bodega/familias", "/bodega/compras", "/bodega/proveedores"];
function ordenInventario<T extends { href: string }>(xs: T[], base: string): T[] {
  const rango = (h: string) => { const i = ORDEN_INVENTARIO.indexOf(h.startsWith(base) ? h.slice(base.length) : h); return i === -1 ? ORDEN_INVENTARIO.length : i; };
  return xs.map((x, i) => ({ x, i })).sort((a, b) => rango(a.x.href) - rango(b.x.href) || a.i - b.i).map((o) => o.x);
}

export default function AdminLayoutV2({ name, email, restaurants, selectedRestaurantId, setSelectedRestaurant, logout, basePath = "/panel", activePlan, isDemo, hasLoyalty, role, aviso, seenFeatures, children }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabActual = searchParams?.get("tab") || "";
  const router = useRouter();
  usePanelLang();
  const selected: any = restaurants.find((r) => r.id === selectedRestaurantId) || restaurants[0];
  const plan = selected?.plan || activePlan;
  // Locales de la vista «Todas» / marca / varias (se llena más abajo, cuando se sabe la vista).
  const [idsMenu, setIdsMenu] = useState<string[] | null>(null);
  // Con varias sucursales en la vista, cada módulo sale en el menú si AL MENOS UNA lo tiene (dueño, dic 2026: en
  // «Todas» no salía el Punto de venta porque la sucursal elegida por dentro no lo tenía, aunque las otras sí).
  const localesNav: any[] = (() => { const v = idsMenu ? restaurants.filter((r: any) => idsMenu.includes(r.id)) : []; return v.length > 1 ? v : [selected]; })();
  const alguno = (k: string) => localesNav.some((r) => !!r?.[k]);
  const nav = buildNav(basePath, {
    hasToteat: !!selected?.hasToteat, plan, hasControl: !!selected?.hasControl, hasFinancial: !!selected?.hasFinancial,
    slug: selected?.slug, hasLoyalty, profileType: selected?.profileType || "RESTAURANT", hasEcommerce: alguno("ecommerceEnabled"),
    hasBodega: alguno("bodegaEnabled"), hasCentroPedidos: alguno("centroPedidosEnabled"), hasPos: alguno("posEnabled"),
    hasApp: alguno("appEnabled"), orderingHidden: !!selected?.orderingNavHidden, isSuperAdmin: role === "SUPERADMIN", finanzas: alguno("finanzasOn"),
  });
  // Mismo filtro por usuario que el menú actual.
  const memberSections = selected?.menuSections as string[] | null | undefined;
  const restrict = role !== "OWNER" && role !== "SUPERADMIN" && Array.isArray(memberSections);
  const sections = restrict ? nav.SECTIONS.filter((s) => memberSections!.includes(s.key)) : nav.SECTIONS;
  // Reportes y Clientes (secciones propias del 004, antes colgadas del Menú digital): dueño y administrador
  // siempre; el equipo, según lo que ya puede ver. Clientes: cualquier canal con clientes (un Cajero sí la ve;
  // Garzón y Cocina no). Reportes: Menú digital o Reportes del POS.
  const ms = restrict ? memberSections! : null;
  const posSecsSel = Array.isArray(selected?.posSections) ? (selected.posSections as string[]) : null;
  const ver = {
    reportes: !ms || role === "ADMIN" || ms.includes("carta") || (ms.includes("pos") && (!posSecsSel || posSecsSel.includes("reportes"))),
    clientes: !ms || role === "ADMIN" || ["carta", "ecommerce", "ordering", "loyalty", "valoraciones", "centro-pedidos"].some((k) => ms.includes(k)),
    // Reservas: no tiene permiso propio. La ve quien atiende el salón: Garzón (isGarzon) y Cajero (caja del POS), además
    // del dueño, el administrador y el visor. Cocina (solo KDS) no. Su Configuración, quien puede ver Configuración.
    reservas: !ms || role === "ADMIN" || (ms.includes("pos") && (!!selected?.isGarzon || !posSecsSel || posSecsSel.includes("caja"))),
    reservasConfig: !ms || role === "ADMIN" || ms.includes("config"),
  };
  // «Más módulos» (la lista): solo dueño y administrador (004).
  const verModulos = role === "OWNER" || role === "ADMIN" || role === "SUPERADMIN";
  // Loyalty info viene del prop hasLoyalty (el padre ya tiene billingStatus compartido)
  const loy: LoyaltyInfo = hasLoyalty != null ? { hasLoyalty: !!hasLoyalty, billingExempt: false } : null;
  // Dueño (dic 2026): todos ven todos los módulos. Si el local no lo tiene, el grupo lleva a su vitrina para
  // activarlo; solo se esconde si el rol de la persona no tiene ese permiso. Quien no puede activar (cajero,
  // garzón) ve la vitrina con «Pídele al dueño del local que lo active».
  const msKey = JSON.stringify(ms);
  // Con varias sucursales el módulo queda abierto si AL MENOS UNA lo tiene (dueño, dic 2026: en «Todas» de Kojo +
  // Horus Vegan salía «Activar» en Campañas porque solo se miraba la sucursal elegida, Horus, aunque las 3 de Kojo lo tienen).
  const idsMenuKey = idsMenu ? idsMenu.join(",") : "";
  const locked = useMemo(() => {
    const out: Locked = {};
    if (!selected) return out;
    const enVista = idsMenu ? restaurants.filter((r: any) => idsMenu.includes(r.id)) : [];
    const locales = enVista.length > 1 ? enVista : [selected];
    // Atenuado solo si de verdad no lo puede usar (`false`) en NINGUNO de los locales de la vista; si alguno
    // todavía carga (`null`) o lo tiene, el menú queda abierto.
    MODS.forEach((m) => {
      if (!m.grupo || !locales.every((r) => usable(m, r, loy) === false)) return;
      const id = GRUPO_MENU[m.grupo];
      // Campañas y recuperación no tiene permiso propio: se ve con el de Clientes (ver `ver.clientes`). Reservas
      // tampoco: se ve según `ver.reservas` (el grupo solo se arma si lo puede ver).
      if (ms && id !== "campanas" && id !== "reservas" && !ms.includes(SECCION_GRUPO[id])) return;
      out[id] = `${basePath}/mas-modulos/${m.slug}`;
    });
    return out;
  }, [selected, loy, basePath, msKey, idsMenuKey, restaurants]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockedKey = JSON.stringify(locked);
  // Permisos del POS de la persona (los mismos que usa el POS): el dueño y superadmin ven todo.
  const posSecs = role === "OWNER" || role === "SUPERADMIN" || !Array.isArray(selected?.posSections) ? null : (selected.posSections as string[]);
  const posSecsKey = JSON.stringify(posSecs);
  const { blocks: blocksBase, bottom } = useMemo(() => regroup(sections, basePath, locked, verModulos, posSecs, ver), [sections, basePath, lockedKey, verModulos, posSecsKey, ver.reportes, ver.clientes, ver.reservas, ver.reservasConfig]); // eslint-disable-line react-hooks/exhaustive-deps
  // Orden propio del menú (dueño, dic 2026: «que se puedan arrastrar, tipo Notion»): cada persona ordena las
  // secciones (Operación, Canales de venta…) y los grupos dentro de cada una. Se guarda en su cuenta
  // (/api/panel/menu-orden), así se mantiene en cualquier local y dispositivo. Lo que no está en su orden
  // (un módulo nuevo) queda al final de su sección.
  const [orden, setOrden] = useState<Orden | null>(() => leerOrden(seenFeatures));
  const ordenCargado = useRef(!!orden);
  useEffect(() => { if (!ordenCargado.current) { const o = leerOrden(seenFeatures); if (o) { ordenCargado.current = true; setOrden(o); } } }, [seenFeatures]);
  const blocks = useMemo(() => ordenar(blocksBase, orden), [blocksBase, orden]);
  const allGroups = useMemo(() => [...blocks.flatMap((b) => b.groups), ...bottom], [blocks, bottom]);

  // Ítem activo = el href más largo que calza con la dirección actual.
  const activeHref = useMemo(() => {
    let best = ""; let bestLen = -1;
    allGroups.forEach((gr) => gr.items.forEach((i) => {
      const p = pathOf(i.href);
      const ok = p === basePath ? pathname === basePath : pathname === p || pathname.startsWith(p + "/");
      // Si el ítem lleva ?tab=, solo calza con esa pestaña; sin ?tab= calza cuando no hay pestaña.
      const t = i.href.includes("?tab=") ? new URLSearchParams(i.href.split("?")[1]).get("tab") || "" : "";
      const tabOk = t ? t === tabActual : !tabActual || tabActual === "productos" || !allGroups.some((g2) => g2.items.some((j) => pathOf(j.href) === p && j.href.includes(`tab=${tabActual}`)));
      const score = p.length + (t ? 1000 : 0);
      if (ok && tabOk && score > bestLen) { best = i.href; bestLen = score; }
    }));
    return best;
  }, [allGroups, pathname, basePath, tabActual]);
  const activeGroup = allGroups.find((gr) => gr.items.some((i) => i.href === activeHref));
  const activeItem = activeGroup?.items.find((i) => i.href === activeHref);

  const [open, setOpen] = useState<Set<string>>(new Set());
  useEffect(() => { if (activeGroup) setOpen((o) => new Set(o).add(activeGroup.id)); }, [activeGroup?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const [mob, setMob] = useState(false);
  // El shell tiene altura fija y el scroll vive en .v2-content (no en el <body>), así que
  // al navegar hay que volver arriba a mano (el reset automático del navegador no aplica).
  const contentRef = useRef<HTMLElement>(null);
  useEffect(() => { setMob(false); contentRef.current?.scrollTo({ top: 0 }); }, [pathname]);
  // Pestañas de Mi carta (/menus?tab=…) desde el menú (dueño, dic 2026): son la MISMA página (de cliente), solo cambia
  // ?tab. Con <Link> Next igual pedía la página al servidor y dejaba la pestaña anterior pegada hasta que respondía
  // (sin loader). Aquí se cambia la dirección al instante (history.pushState, que Next sincroniza con
  // useSearchParams) y la nueva pestaña muestra su propia carga mientras llegan sus datos.
  const RUTAS_PESTANA = ["/menus"];
  const pestanaAlInstante = (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest("a");
    if (!a || (a.target && a.target !== "_self")) return;
    const u = new URL(a.href, window.location.href);
    if (u.origin !== window.location.origin || u.pathname !== window.location.pathname || u.search === window.location.search) return;
    if (!RUTAS_PESTANA.some((r) => u.pathname.endsWith(r))) return;
    e.preventDefault();
    window.history.pushState(null, "", u.pathname + u.search + u.hash);
    setMob(false); contentRef.current?.scrollTo({ top: 0 });
  };

  // Punto de venta dentro de la app: ocupa todo el alto, sin la barra de arriba (el POS trae la suya).
  // «Pantalla completa» del POS esconde el menú. El POS avisa sus pedidos activos (contador ámbar del
  // menú) y los minutos de Delivery y Retiro (al lado de «Tiempos de entrega»).
  const enPosRuta = pathname === `${basePath}/punto-de-venta` || pathname.startsWith(`${basePath}/punto-de-venta/`);
  const [foco, setFoco] = useState(false);
  const [posBadge, setPosBadge] = useState(0);
  const [posMin, setPosMin] = useState<{ delivery?: string; retiro?: string } | null>(null);
  useEffect(() => { if (!enPosRuta) { setFoco(false); setPosBadge(0); setPosMin(null); } }, [enPosRuta]);
  useEffect(() => {
    const b = (e: Event) => setPosBadge(Number((e as CustomEvent<{ n?: number }>).detail?.n) || 0);
    const t = (e: Event) => setPosMin((e as CustomEvent<{ delivery?: string; retiro?: string }>).detail || null);
    window.addEventListener("qc:pos-badge", b); window.addEventListener("qc:pos-tiempos", t);
    return () => { window.removeEventListener("qc:pos-badge", b); window.removeEventListener("qc:pos-tiempos", t); };
  }, []);

  // Menú a íconos («[» o el botón de la cabecera) y títulos de sección contraídos (004 «Menú completo final»).
  // Se recuerda por persona en este navegador.
  const [col, setCol] = useState(false);
  const [gcol, setGcol] = useState<string[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem("qc_v2_menu") || "null"); if (v) { setCol(!!v.col); setGcol(Array.isArray(v.gcol) ? v.gcol : []); } } catch {}
  }, []);
  const guardarMenu = (c: boolean, g: string[]) => { try { localStorage.setItem("qc_v2_menu", JSON.stringify({ col: c, gcol: g })); } catch {} };
  const toggleCol = () => setCol((c) => { guardarMenu(!c, gcol); return !c; });
  const toggleSec = (n: string) => setGcol((g) => { const ng = g.includes(n) ? g.filter((x) => x !== n) : [...g, n]; guardarMenu(col, ng); return ng; });
  // Recorrido por la app (src/components/v2/Recorrido.tsx): mientras ilumina el menú pide abrir el cajón
  // en celular (abrir) y mostrar el menú completo, sin íconos ni secciones contraídas (expandir). Nada
  // de eso se guarda; al terminar pide «restaurar» y el menú vuelve a como lo tenía la persona.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ abrir?: boolean; expandir?: boolean; restaurar?: boolean; foco?: boolean }>).detail || {};
      if (typeof d.abrir === "boolean") setMob(d.abrir);
      if (typeof d.foco === "boolean") setFoco(d.foco);
      if (d.expandir) { setCol(false); setGcol([]); }
      if (d.restaurar) {
        setMob(false);
        try { const v = JSON.parse(localStorage.getItem("qc_v2_menu") || "null"); setCol(!!v?.col); setGcol(Array.isArray(v?.gcol) ? v.gcol : []); } catch {}
      }
    };
    window.addEventListener("qc:menu", h); return () => window.removeEventListener("qc:menu", h);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
      toggleCol();
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  // Buscador (Ctrl K)
  const [q, setQ] = useState<string | null>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setQ(""); } if (e.key === "Escape") setQ(null); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const results = useMemo(() => {
    if (q === null) return [];
    const n = q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const all = allGroups.flatMap((gr) => gr.items.map((i) => ({ ...i, group: gr.label, full: gr.items.length > 1 ? `${gr.label} › ${i.label}` : gr.label })));
    return all.filter((r) => !n || r.full.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(n)).slice(0, 9);
  }, [q, allGroups]);
  const [qi, setQi] = useState(0);
  useEffect(() => setQi(0), [q]);
  const go = (href: string) => { setQ(null); if (href === "/pos") window.open("/pos", "_blank"); else router.push(href); };

  // Selector de sucursal (004 L114-117, prototipo `openBranch`).
  const [locOpen, setLocOpen] = useState(false);
  const locRef = useRef<HTMLDivElement>(null);
  const [meOpen, setMeOpen] = useState(false);
  const meRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!locOpen && !meOpen) return;
    const h = (e: MouseEvent) => {
      if (locRef.current && !locRef.current.contains(e.target as Node)) setLocOpen(false);
      if (meRef.current && !meRef.current.contains(e.target as Node)) setMeOpen(false);
    };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setLocOpen(false); setMeOpen(false); } };
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [locOpen, meOpen]);
  const multi = restaurants.length > 1;
  const puedeAgregar = role === "OWNER" || role === "ADMIN" || role === "SUPERADMIN";
  // Con un solo local el selector solo sirve para «Agregar sucursal» (dueño y administrador).
  const abreSelector = multi || puedeAgregar;
  // Nombre de la sucursal (Tienda online › Configuración) o, si no tiene, la comuna del local.
  const lugar = (r: any): string => (r?.branchName || r?.commune || "").toString();
  // Marcas = mismo link de marca (brandSlug) o, si no tiene, mismo nombre (igual que Configuración › Sucursales y marcas).
  const marcas = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of restaurants as any[]) { const k = r.brandSlug ? `b:${r.brandSlug}` : `n:${(r.name || "").trim().toLowerCase()}`; m.set(k, [...(m.get(k) || []), r]); }
    return [...m.entries()].map(([k, rs]) => ({ k, marca: rs[0].name as string, rs }));
  }, [restaurants]);
  // Lo que se ve bajo «QuieroComer» con una sucursal: su nombre (prototipo `headHtml`); si no tiene, el del local.
  const etiqueta = (r: any): string => (r ? lugar(r) || r.name : "Local");

  // Vista: una sucursal (la elegida, como siempre), «Todas · {marca}» o «Todas las sucursales».
  // Las dos «Todas» se recuerdan en este navegador (qc_v2_vista) y valen solo si siguen calzando.
  const [vistaRaw, setVistaRaw] = useState("");
  const [locQ, setLocQ] = useState("");
  useEffect(() => { if (!locOpen) setLocQ(""); }, [locOpen]);
  useEffect(() => { setVistaRaw(leerVista()); }, []);
  const vista = useMemo<VistaSucursal>(() => {
    if (!multi) return { tipo: "una" };
    if (vistaRaw === "todas") return { tipo: "todas", ids: restaurants.map((r) => r.id) };
    if (vistaRaw.startsWith("marca:")) {
      const m = marcas.find((x) => x.k === vistaRaw.slice(6));
      if (m && m.rs.length > 1 && m.rs.some((r) => r.id === selected?.id)) return { tipo: "marca", marca: m.marca, ids: m.rs.map((r) => r.id) };
    }
    if (vistaRaw.startsWith("varias:")) {
      // Solo las que siguen existiendo; con menos de dos (o sin la elegida adentro) vuelve a una sucursal.
      const pedidas = new Set(vistaRaw.slice(7).split(","));
      const ids = restaurants.filter((r) => pedidas.has(r.id)).map((r) => r.id);
      if (ids.length > 1 && ids.includes(selected?.id)) return { tipo: "varias", ids };
    }
    return { tipo: "una" };
  }, [multi, vistaRaw, restaurants, marcas, selected?.id]);
  // Tarjeta de la cabecera: título (local, marca o «Todas las sucursales») y debajo la sucursal.
  const nombresVarias = vista.tipo === "varias" ? restaurants.filter((r) => vista.ids.includes(r.id)).map((r) => etiqueta(r)).join(", ") : "";
  const tituloVista = vista.tipo === "todas" ? "Todas las sucursales" : vista.tipo === "marca" ? vista.marca : vista.tipo === "varias" ? `${vista.ids.length} sucursales` : (selected?.name || "Local");
  const subVista = vista.tipo === "todas" ? `${restaurants.length} locales` : vista.tipo === "marca" ? "Todas las sucursales" : vista.tipo === "varias" ? nombresVarias : (selected ? lugar(selected) : "");
  const nombreVista = vista.tipo === "todas" ? "Todas las sucursales" : vista.tipo === "marca" ? `Todas · ${vista.marca}` : vista.tipo === "varias" ? `${vista.ids.length} sucursales` : etiqueta(selected);
  // Notificaciones de la vista: la sucursal elegida o todas las de «Todas» / «Todas · marca».
  const idsAvisos = useMemo(() => (vista.tipo === "una" ? (selected?.id ? [selected.id] : []) : vista.ids), [vista, selected?.id]);
  // El menú (módulos con «Activar») mira todos los locales de la vista: ver `locked` más arriba.
  const idsVistaKey = vista.tipo === "una" ? "" : vista.ids.join(",");
  useEffect(() => { setIdsMenu(idsVistaKey ? idsVistaKey.split(",") : null); }, [idsVistaKey]);
  // Números del menú (dueño, dic 2026): pedidos activos del Punto de venta siempre al día (realtime de PosOrder,
  // con una consulta que solo cuenta; dentro del POS manda el número del propio POS), y en Clientes el total de
  // clientes y los recuperados, en gris. Todo se pide después de pintar la página, sin bloquearla.
  const tienePos = allGroups.some((g) => g.id === "pos" && !g.locked);
  const tieneCli = allGroups.some((g) => g.id === "clientes" || g.id === "whatsapp" || (g.id === "loyalty" && !g.locked));
  const keyIds = idsAvisos.slice(0, 30).join(",");
  const [posVivo, setPosVivo] = useState<number | null>(null);
  const [cliN, setCliN] = useState<{ clientes: number | null; recuperados: number; miembros?: number; recActiva?: boolean; encActiva?: boolean; encuestas?: number; wsp?: number } | null>(null);
  useEffect(() => {
    setPosVivo(null);
    if (!tienePos || !keyIds) return;
    let vivo = true, t: ReturnType<typeof setTimeout> | null = null;
    const cargar = () => fetch(`/api/panel/contadores?que=pos&ids=${encodeURIComponent(keyIds)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && typeof d?.pos === "number") setPosVivo(d.pos); }).catch(() => {});
    const pronto = () => { if (t) clearTimeout(t); t = setTimeout(cargar, 700); };
    const t0 = setTimeout(cargar, 300);
    const sb = supabase;
    const chs = sb ? keyIds.split(",").map((id) => sb.channel(`menu-pos-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "PosOrder", filter: `restaurantId=eq.${id}` }, pronto)
      .subscribe()) : [];
    const iv = setInterval(() => { if (document.visibilityState === "visible") cargar(); }, 60_000);
    const onVis = () => { if (document.visibilityState === "visible") cargar(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { vivo = false; clearTimeout(t0); if (t) clearTimeout(t); clearInterval(iv); chs.forEach((ch) => sb?.removeChannel(ch)); document.removeEventListener("visibilitychange", onVis); };
  }, [tienePos, keyIds]);
  useEffect(() => {
    setCliN(null);
    if (!tieneCli || !keyIds) return;
    const k = `qc_cnt_cli6:${keyIds}`;
    try { const c = JSON.parse(sessionStorage.getItem(k) || "null"); if (c && Date.now() - c.t < 600_000) { setCliN(c.d); return; } } catch {}
    let vivo = true;
    const t = setTimeout(() => fetch(`/api/panel/contadores?que=clientes&ids=${encodeURIComponent(keyIds)}`)
      .then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!vivo || !d || d.error) return;
        const v = { clientes: d.clientes ?? null, recuperados: d.recuperados || 0, miembros: d.miembros || 0, recActiva: d.recActiva !== false, encActiva: d.encActiva !== false, encuestas: d.encuestas || 0, wsp: d.wsp || 0 };
        setCliN(v); try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d: v })); } catch {}
      }).catch(() => {}), 1500);
    return () => { vivo = false; clearTimeout(t); };
  }, [tieneCli, keyIds]);
  // Recuperación encendida o apagada desde su pantalla: el menú cambia «Activar» al instante.
  useEffect(() => {
    const h = (e: Event) => setCliN((c) => (c ? { ...c, recActiva: !!(e as CustomEvent).detail } : c));
    const he = (e: Event) => setCliN((c) => (c ? { ...c, encActiva: !!(e as CustomEvent).detail } : c));
    window.addEventListener("qc-recuperacion", h);
    window.addEventListener("qc-encuesta", he);
    return () => { window.removeEventListener("qc-recuperacion", h); window.removeEventListener("qc-encuesta", he); };
  }, []);
  const fmtN = (n: number) => n.toLocaleString("es-CL");
  // Encuestas: el menú muestra solo las respuestas NUEVAS desde la última vez que se entró a la pantalla.
  // Al entrar se guarda el total visto (en este navegador) y el número desaparece.
  const kEnc = `qc_enc_visto:${keyIds}`;
  const [encVisto, setEncVisto] = useState<number | null>(null);
  useEffect(() => { try { const v = localStorage.getItem(kEnc); setEncVisto(v == null ? null : Number(v) || 0); } catch { setEncVisto(null); } }, [kEnc]);
  const enEncuesta = !!pathname?.endsWith("/ecommerce/encuesta");
  useEffect(() => {
    if (!enEncuesta || cliN?.encuestas == null) return;
    try { localStorage.setItem(kEnc, String(cliN.encuestas)); } catch {}
    setEncVisto(cliN.encuestas);
  }, [enEncuesta, cliN?.encuestas, kEnc]);
  const encNuevas = Math.max(0, (cliN?.encuestas || 0) - (encVisto || 0));

  const nombresAvisos = useMemo(() => Object.fromEntries(restaurants.map((r: any) => [r.id, r.name === etiqueta(r) ? r.name : `${r.name} · ${etiqueta(r)}`])), [restaurants]); // eslint-disable-line react-hooks/exhaustive-deps
  const elegirTodas = () => { guardarVista("todas"); setVistaRaw("todas"); setLocOpen(false); setMob(false); };
  const elegirMarca = (k: string, rs: any[]) => {
    guardarVista(`marca:${k}`); setVistaRaw(`marca:${k}`); setLocOpen(false); setMob(false);
    // La sucursal elegida queda dentro de la marca (el POS en «todas» parte de ella).
    if (!rs.some((r) => r.id === selected?.id)) setSelectedRestaurant(rs[0].id);
  };
  // Varias sucursales (dueño, dic 2026): se marcan con el cuadro de cada una y se ven juntas con «Ver N sucursales».
  // Al abrir el selector parten marcadas las de la vista actual si es «varias».
  const [marcadas, setMarcadas] = useState<string[]>([]);
  useEffect(() => { if (locOpen) setMarcadas(vista.tipo === "varias" ? vista.ids : []); }, [locOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const marcar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const verMarcadas = () => {
    const ids = restaurants.map((r) => r.id).filter((id) => marcadas.includes(id));
    if (!ids.length) return;
    if (ids.length === 1) return elegirSucursal(ids[0]);
    if (ids.length === restaurants.length) return elegirTodas();
    const v = `varias:${ids.join(",")}`;
    guardarVista(v); setVistaRaw(v); setLocOpen(false); setMob(false);
    // La sucursal elegida queda dentro de las marcadas (el POS en «varias» parte de ella).
    if (!ids.includes(selected?.id)) setSelectedRestaurant(ids[0]);
  };
  const conMarcar = multi && restaurants.length > 2;
  const elegirSucursal = (id: string) => {
    // En celular, elegir sucursal cierra el cajón y se ve la misma sección del local elegido.
    guardarVista(""); setVistaRaw(""); setLocOpen(false); setMeOpen(false); setMob(false);
    if (id !== selected?.id) setSelectedRestaurant(id);
  };
  // Otras pantallas (Inicio › Ventas por sucursal) piden abrir una sucursal con el evento «qc:elegir-sucursal».
  const elegirRef = useRef(elegirSucursal); elegirRef.current = elegirSucursal;
  useEffect(() => {
    const h = (e: Event) => { const id = (e as CustomEvent).detail; if (typeof id === "string" && id) { elegirRef.current(id); window.scrollTo({ top: 0 }); } };
    window.addEventListener("qc:elegir-sucursal", h); return () => window.removeEventListener("qc:elegir-sucursal", h);
  }, []);

  // Notificaciones (dueño, dic 2026): el número del selector son los avisos sin leer de cada sucursal (antes eran los
  // pedidos activos; los pedidos que quedan abiertos ahora llegan como aviso). Rojo si hay algo urgente.
  const idsKey = restaurants.map((r) => r.id).slice(0, 30).join(",");
  const conteo = useConteo(idsKey ? idsKey.split(",") : [], locOpen);
  const activos = conteo ? Object.fromEntries(Object.entries(conteo).map(([k, v]) => [k, v.n])) : null;
  const urgentes = (rs: { id: string }[]) => !!conteo && rs.some((r) => conteo[r.id]?.urgente);
  const suma = (rs: { id: string }[]) => rs.reduce((n, r) => n + (Number(activos?.[r.id]) || 0), 0);
  // Con número de pedidos activos, la elegida se marca solo con el fondo (sin ✓, para que los números queden alineados).
  const Num = ({ n, rs }: { n: number | undefined; rs?: { id: string }[] }) => (activos && typeof n === "number" ? <small className={`v2-num${n > 0 ? (rs && urgentes(rs) ? " r" : " a") : ""}`}>{n}</small> : null);

  // «Esta sección se ve por sucursal»: en las vistas «Todas», salvo las secciones de VEN_TODAS(_EXACTO).
  const rel = pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
  const porSucursal = vista.tipo !== "una" && !VEN_TODAS_EXACTO.includes(rel) && !VEN_TODAS.some((x) => rel === x || rel.startsWith(x + "/"));
  // Con el aviso en vez del POS (Cocina, Tiempos o Configuración en «Todas»), la página se ve como cualquier otra.
  const enPos = enPosRuta && !porSucursal;

  const ini = (s?: string) => (s || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  // Rol para mostrar: Cajero, Garzón, Cocina y Visor salen de las secciones de la persona en esta sucursal
  // (igual que en Configuración › Usuarios, src/components/v2/usuarios/roles.ts).
  const rolEquipo = role === "OWNER" || role === "ADMIN" || role === "SUPERADMIN" ? null
    : ROL[rolDe({ role: "VIEWER", menuSections: Array.isArray(selected?.menuSections) ? selected.menuSections : null, posSections: Array.isArray(selected?.posSections) ? selected.posSections : null, isGarzon: !!selected?.isGarzon }).rol];
  const roleLabel = role === "OWNER" ? "Dueño" : role === "ADMIN" ? "Administrador" : role === "SUPERADMIN" ? "Superadmin" : rolEquipo?.nombre || "Equipo";
  const roleColor = role === "OWNER" || role === "SUPERADMIN" ? ROL.duena.color : role === "ADMIN" ? ROL.admin.color : rolEquipo?.color || ROL.duena.color;

  const Logo = ({ r, size = 32 }: { r: any; size?: number }) => r?.logoUrl
    ? <img src={r.logoUrl} alt="" className="v2-logo" style={{ width: size, height: size }} />
    : <span className="v2-logo v2-logo-i" style={{ width: size, height: size, fontSize: size * .4 }}>{ini(r?.name)}</span>;

  // «Todas las sucursales» / «Todas · marca» (dueño, dic 2026): los logos de las marcas apilados como cartas, con el
  // número de locales en una burbuja. Con una sola marca se apila su mismo logo (una carta por sucursal, hasta 3).
  const Pila = ({ rs, card = 24, paso = 6, badge = true }: { rs: any[]; card?: number; paso?: number; badge?: boolean }) => {
    const porMarca = new Map<string, any>();
    for (const r of rs) { const k = r.brandSlug ? `b:${r.brandSlug}` : `n:${(r.name || "").trim().toLowerCase()}`; if (!porMarca.has(k)) porMarca.set(k, r); }
    let caras = [...porMarca.values()].slice(0, 3);
    if (caras.length < 3) caras = Array.from({ length: Math.min(3, rs.length) }, (_, i) => caras[i] || caras[0]);
    const n = caras.length, w = card + paso * (n - 1);
    return (
      <span className="v2-pila" style={{ width: w, height: w }} aria-hidden>
        {caras.map((r, i) => (
          <span key={i} className="v2-pila-c" style={{ left: paso * i, top: paso * (n - 1 - i), zIndex: n - i, opacity: 1 - i * 0.12 }}>
            <Logo r={r} size={card} />
          </span>
        ))}
        {badge && rs.length > 1 && <span className="v2-pila-n">{rs.length}</span>}
      </span>
    );
  };
  const rsVista = vista.tipo === "una" ? [] : restaurants.filter((r: any) => vista.ids.includes(r.id));

  // ↗ «Ver como cliente» (004): al lado de Página de links, Tienda online y Menú digital abre su link real en otra pestaña.
  const slugSel = selected?.slug;
  const EXT: Record<string, [string, string]> = slugSel ? {
    paginalinks: [`/${slugSel}`, "Ver tu página de links como la ve tu cliente (se abre en otra pestaña)"],
    tienda: [`/ecommerce/${slugSel}`, "Ver tu tienda como la ve tu cliente (se abre en otra pestaña)"],
    menudig: [`/qr/${slugSel}`, "Ver tu menú digital como lo ve tu cliente (se abre en otra pestaña)"],
    // Loyalty: sin enlace externo, solo el número de miembros (dueño, dic 2026).
  } : {};
  // Logo del local en la pastilla del menú (celular); con «Todas» va el ícono de tienda.
  // «Todas las sucursales» (dueño, dic 2026): si alguna de las sucursales vistas tiene el plan vencido (en holgura o
  // pendiente), la cinta roja lo dice y lleva a Mi suscripción (en la vista de todas, donde se pagan juntas).
  const cintaMulti = (() => {
    if (vista.tipo === "una" || isDemo) return null;
    const ahora = Date.now();
    const mal = (rsVista as { name: string; branchName?: string | null; commune?: string | null; subscriptionStatus?: string; currentPeriodEnd?: string | null; billingExempt?: boolean; isDemo?: boolean }[])
      .filter((r) => !r.billingExempt && !r.isDemo && ((r.subscriptionStatus === "ACTIVE" && !!r.currentPeriodEnd && +new Date(r.currentPeriodEnd) < ahora) || r.subscriptionStatus === "PAST_DUE" || r.subscriptionStatus === "UNPAID"));
    if (!mal.length) return null;
    const nom = (r: (typeof mal)[number]) => [r.name, r.branchName || r.commune].filter(Boolean).join(" · ");
    // Días de holgura que quedan (5 días, igual que Mi suscripción): el menor entre las que siguen activas.
    const dias = mal.filter((r) => r.subscriptionStatus === "ACTIVE" && r.currentPeriodEnd).map((r) => Math.ceil((+new Date(r.currentPeriodEnd!) + 5 * 864e5 - ahora) / 864e5));
    const q = dias.length ? Math.min(...dias) : null;
    const qTxt = q == null ? "" : q > 1 ? `quedan ${q} días` : q === 1 ? "queda 1 día" : "último día";
    const tit = (mal.length === 1 ? `${nom(mal[0])} tiene el plan vencido` : `${mal.length} de tus sucursales tienen el plan vencido`) + (qTxt ? ` · ${qTxt} para pagar` : "");
    const corto = mal.length === 1 ? `${mal[0].branchName || mal[0].commune || mal[0].name}: ${qTxt || "plan vencido"}` : `${mal.length} sucursales vencidas${qTxt ? ` · ${qTxt}` : ""}`;
    // Celular (dueño, dic 2026): una sola línea compacta, texto corto a la izquierda y «Pagar →» a la derecha.
    return <div className="qc-cinta qc-cinta-dn qc-cm" role="status">
      <style>{`.qc-cinta{position:relative;z-index:26;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;padding:8px 16px;background:#FEAC01;color:#fff;font:500 13px/1.35 Inter,system-ui,sans-serif;text-align:center}
.qc-cinta-dn{background:#B42318}.qc-cinta b{font-weight:700}.qc-cinta span{opacity:.92}
.qc-cinta a{color:#fff;font-weight:700;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.qc-cinta svg{width:15px;height:15px;flex:none}
@media(max-width:700px){.qc-cinta span{display:none}}
.qc-cm .qc-cm-s,.qc-cm .qc-cm-a{display:none}
@media(max-width:700px){.qc-cm{flex-wrap:nowrap;justify-content:center;gap:8px;padding:8px 14px;font-size:12.5px}.qc-cm .qc-cm-t,.qc-cm .qc-cm-b{display:none}.qc-cm .qc-cm-s{display:block;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.qc-cm .qc-cm-a{display:inline;color:#fff;text-decoration:underline;text-underline-offset:3px;font-size:12.5px;flex:none}}`}</style>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></svg>
      <b className="qc-cm-t">{tit}</b><b className="qc-cm-s">{corto}</b><span>Págalas para que sus tiendas, cartas y pedidos sigan funcionando.</span><a className="qc-cm-b" href="/panel/suscripcion">Ir a Mi suscripción →</a><a className="qc-cm-a" href="/panel/suscripcion">Pagar →</a>
    </div>;
  })();
  const logoMenu = vista.tipo !== "una" ? <Pila rs={rsVista} card={18} paso={4} badge={false} /> : <Logo r={selected} size={24} />;
  // ── Arrastrar para ordenar (tipo Notion) ────────────────────────────────────────────────────────────────
  // Computador: el agarre ⋮⋮ aparece a la izquierda al pasar el mouse. Celular: se mantiene apretado (~0,4 s).
  // Mientras se arrastra, el menú se reordena en vivo; al soltar se guarda en la cuenta.
  const navRef = useRef<HTMLElement>(null);
  const blocksRef = useRef(blocks); blocksRef.current = blocks;
  const ordenRef = useRef(orden); ordenRef.current = orden;
  const arrRef = useRef<{ tipo: "g" | "s"; id: string; movio: boolean } | null>(null);
  const pressRef = useRef<{ t: number; x: number; y: number } | null>(null);
  const [arr, setArr] = useState<{ tipo: "g" | "s"; id: string } | null>(null);
  const puedeOrdenar = !(col && !mob);
  useEffect(() => {
    // Con el dedo: mientras se arrastra, que la página no haga scroll (si no, el navegador corta el arrastre).
    const tm = (e: TouchEvent) => { if (arrRef.current) e.preventDefault(); };
    window.addEventListener("touchmove", tm, { passive: false });
    return () => window.removeEventListener("touchmove", tm);
  }, []);
  const ids = (b: V2Block) => b.groups.map((g) => g.id);
  const mover = (y: number) => {
    const a = arrRef.current, nav = navRef.current;
    if (!a || !nav) return;
    const nr = nav.getBoundingClientRect();
    if (y < nr.top + 36) nav.scrollTop -= 10; else if (y > nr.bottom - 36) nav.scrollTop += 10;
    const bl = blocksRef.current;
    const lugar = (els: HTMLElement[], alto: (r: DOMRect) => number) => { const i = els.findIndex((e) => { const r = e.getBoundingClientRect(); return y < r.top + alto(r); }); return i < 0 ? els.length : i; };
    if (a.tipo === "s") {
      const otros = [...nav.querySelectorAll<HTMLElement>("[data-ds]")].filter((e) => e.dataset.ds !== a.id);
      const secs = otros.map((e) => e.dataset.ds!);
      secs.splice(lugar(otros, (r) => Math.min(r.height / 2, 24)), 0, a.id);
      if (secs.join("|") !== bl.filter((b) => b.sec).map((b) => b.sec).join("|")) { a.movio = true; setOrden({ secs, grupos: bl.flatMap(ids) }); }
    } else {
      const yo = nav.querySelector<HTMLElement>(`[data-dg="${a.id}"]`);
      const blk = bl.find((b) => b.groups.some((g) => g.id === a.id));
      if (!yo?.parentElement || !blk) return;
      const otros = [...yo.parentElement.querySelectorAll<HTMLElement>(":scope > [data-dg]")].filter((e) => e !== yo);
      const nuevos = otros.map((e) => e.dataset.dg!);
      nuevos.splice(lugar(otros, (r) => Math.min(r.height / 2, 18)), 0, a.id);
      if (nuevos.join("|") !== ids(blk).join("|")) { a.movio = true; setOrden({ secs: bl.filter((b) => b.sec).map((b) => b.sec!), grupos: bl.flatMap((b) => (b === blk ? nuevos : ids(b))) }); }
    }
  };
  const empezar = (tipo: "g" | "s", id: string) => {
    arrRef.current = { tipo, id, movio: false };
    setArr({ tipo, id });
    document.documentElement.classList.add("v2-arrastrando");
    const mv = (e: PointerEvent) => mover(e.clientY);
    const fin = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", fin); window.removeEventListener("pointercancel", fin);
      document.documentElement.classList.remove("v2-arrastrando");
      const a = arrRef.current; arrRef.current = null; setArr(null);
      // El clic que sigue al soltar no debe abrir la sección ni el grupo.
      const tapa = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", tapa, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", tapa, { capture: true }), 60);
      const o = ordenRef.current;
      if (a?.movio && o && !isDemo) fetch("/api/panel/menu-orden", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) }).catch(() => {});
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", fin); window.addEventListener("pointercancel", fin);
  };
  const soltarPresion = () => { const p = pressRef.current; if (p) { clearTimeout(p.t); pressRef.current = null; } };
  const arrastre = (tipo: "g" | "s", id: string) => !puedeOrdenar ? {} : {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return; // con mouse se usa el agarre
      soltarPresion();
      pressRef.current = { x: e.clientX, y: e.clientY, t: window.setTimeout(() => { pressRef.current = null; try { navigator.vibrate?.(12); } catch {} empezar(tipo, id); }, 380) };
    },
    onPointerMove: (e: React.PointerEvent) => { const p = pressRef.current; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) soltarPresion(); },
    onPointerUp: soltarPresion,
    onPointerCancel: soltarPresion,
    onContextMenu: (e: React.MouseEvent) => { if (pressRef.current || arrRef.current) e.preventDefault(); },
  };
  const agarre = (tipo: "g" | "s", id: string) => puedeOrdenar ? (
    <span className="v2-grip" title="Arrastra para ordenar" aria-hidden="true"
      onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); empezar(tipo, id); }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}><GripVertical /></span>
  ) : null;

  // Se llaman como funciones (no <GroupRow />): como se definen dentro del render, como componentes se
  // re-montarían en cada clic y el ícono/flecha parpadeaba al abrir un grupo.
  const GroupRow = ({ gr }: { gr: V2Group }) => {
    if (col && !mob) {
      // Menú a íconos: cada grupo es un ícono que lleva a su primera sección (o a la activa).
      const Icon = gr.icon;
      const isOn = activeGroup?.id === gr.id;
      const it = isOn && activeItem ? activeItem : gr.items[0];
      return it.external
        ? <a data-tour={gr.id} className={`v2-it v2-ic${isOn ? " on" : ""}`} href={it.href} target="_blank" rel="noopener noreferrer" title={gr.label}><Icon className="i" /></a>
        : <Link data-tour={gr.id} className={`v2-it v2-ic${isOn ? " on" : ""}${gr.locked ? " v2-lock" : ""}`} href={it.href} title={isOn ? `${gr.label} · mostrar menú` : gr.label}
            // Clic en la sección en la que ya estás: abre el menú (y su grupo) en vez de recargar la vista.
            onClick={isOn ? (e) => { e.preventDefault(); setOpen((o) => new Set(o).add(gr.id)); toggleCol(); } : undefined}><Icon className="i" /></Link>;
    }
    const ext = !gr.locked ? EXT[gr.id] : undefined;
    if (ext) return (
      <div data-tour={gr.id} className={`v2-itw${gr.items.length === 1 ? " sg" : ""}`}>
        {GroupRowBase({ gr })}
        <a className="v2-ext" href={ext[0]} target="_blank" rel="noopener noreferrer" title={ext[1]} aria-label={ext[1]}><ExternalLink /></a>
      </div>
    );
    return GroupRowBase({ gr });
  };
  const GroupRowBase = ({ gr }: { gr: V2Group }) => {
    const Icon = gr.icon;
    const single = gr.items.length === 1;
    const isOn = activeGroup?.id === gr.id;
    // Estilo Notion (dueño, dic 2026): a la izquierda va el ícono; al pasar el mouse se cambia por una flecha
    // (en celular la flecha está siempre, antes del ícono). La flecha solo abre o cierra las subsecciones;
    // el nombre abre la pantalla principal del grupo (main) o, si no tiene, abre o cierra igual que la flecha.
    const isOpen = open.has(gr.id);
    const lead = (
      <span className="v2-lead" role="button" tabIndex={-1} aria-label={`${isOpen ? "Cerrar" : "Abrir"} ${gr.label}`} title={`${isOpen ? "Cerrar" : "Abrir"} ${gr.label}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(gr.id); }}>
        <Icon className="i v2-li" /><ChevronRight className="v2-tw" />
      </span>
    );
    const nPos = enPosRuta ? posBadge : posVivo ?? 0;
    const badge = gr.id === "pos" && nPos > 0 ? String(nPos) : gr.badge;
    // Clientes: el total en gris (no es una alerta) y en Recuperación los recuperados.
    // Loyalty: los miembros (dueño, dic 2026).
    const gris = gr.id === "clientes" && cliN?.clientes ? fmtN(cliN.clientes) : gr.id === "loyalty" && !gr.locked && cliN?.miembros ? fmtN(cliN.miembros) : null;
    const subN = (href: string) => gr.id === "loyalty" && cliN?.miembros && href.endsWith("/loyalty/miembros") ? <span className="v2-bd gris" title="Miembros">{fmtN(cliN.miembros)}</span>
      // Recuperación vive en Tienda online (dic 2026): sus recuperados van ahí.
      // Encuestas: la cantidad de respuestas (antes decía «Apagada»; dueño, dic 2026).
      : href.endsWith("/pedir-online/clientes") ? (cliN?.wsp ? <span className="v2-bd gris" title="Clientes">{fmtN(cliN.wsp)}</span> : null)
      : href.endsWith("/ecommerce/encuesta") ? (encNuevas && !enEncuesta ? <span className="v2-bd" title="Encuestas nuevas">{fmtN(encNuevas)}</span> : null)
      : href.endsWith("/campanas/recuperacion") ? (cliN && !cliN.recActiva ? <span className="v2-act" title="La recuperación automática está apagada">Activar</span> : cliN?.recuperados ? <span className="v2-bd gris" title="Clientes recuperados">{fmtN(cliN.recuperados)}</span> : null)
      : gr.id !== "clientes" || !cliN ? null
      : href.endsWith("/clientes") && cliN.clientes ? <span className="v2-bd gris" title="Clientes">{fmtN(cliN.clientes)}</span> : null;
    // Minutos de Delivery y Retiro en una segunda línea bajo «Tiempos de entrega» (antes «50 · 35 min» al lado,
    // que no se entendía y se cortaba).
    const mini = posMin?.delivery || posMin?.retiro
      ? [posMin?.delivery && `Delivery ${posMin.delivery}′`, posMin?.retiro && `Retiro ${posMin.retiro}′`].filter(Boolean).join(" · ")
      : "";
    if (gr.main) {
      // Punto de venta, Mi carta, Clientes, Bodega: el nombre lleva a su pantalla y abre sus subsecciones.
      const [it, ...subs] = gr.items;
      return (
        <>
          <Link data-tour={gr.id} className={`v2-it v2-nt${subs.length ? " v2-has" : ""}${activeHref === it.href ? " on" : isOn ? " grp-on" : ""}${isOpen && subs.length ? " open" : ""}`} href={it.href}
            onClick={() => { if (subs.length) setOpen((o) => new Set(o).add(gr.id)); }}>
            {subs.length ? lead : <Icon className="i" />}<span>{gr.label}</span>{badge ? <span className="v2-bd">{badge}</span> : gris && <span className="v2-bd gris" title="Clientes">{gris}</span>}
          </Link>
          {isOpen && subs.length > 0 && (
            <div className="v2-sub">
              {subs.map((s) => (
                <Link key={s.href} className={`v2-it${s.href === activeHref ? " on" : ""}`} href={s.href}>
                  {mini && s.href.endsWith("/punto-de-venta/tiempos") ? <span className="v2-two">{s.label}<small className="v2-mini">{mini}</small></span> : s.label}{subN(s.href)}
                </Link>
              ))}
            </div>
          )}
        </>
      );
    }
    if (gr.locked) {
      return <Link data-tour={gr.id} className={`v2-it v2-lock${isOn ? " on" : ""}`} href={gr.items[0].href} title={`${gr.label} · no lo tienes activo: conócelo y actívalo`}><Icon className="i" /><span>{gr.id === "campanas" ? "Campañas" : gr.label}</span><span className="v2-act">Activar</span></Link>;
    }
    if (single) {
      const it = gr.items[0];
      const cls = `v2-it${isOn ? " on" : ""}`;
      return it.external
        ? <a data-tour={gr.id} className={cls} href={it.href} target="_blank" rel="noopener noreferrer"><Icon className="i" /><span>{gr.label}</span><ExternalLink className="lk" /></a>
        : <Link data-tour={gr.id} className={cls} href={it.href}><Icon className="i" /><span>{gr.label}</span>{gris && <span className="v2-bd gris" title="Clientes">{gris}</span>}</Link>;
    }
    return (
      <>
        <button data-tour={gr.id} className={`v2-it v2-nt v2-has${isOn ? " grp-on" : ""}${isOpen ? " open" : ""}`} onClick={() => toggle(gr.id)} aria-expanded={isOpen}>
          {lead}<span>{gr.label}</span>{badge ? <span className="v2-bd">{badge}</span> : gris && <span className="v2-bd gris" title="Clientes">{gris}</span>}
        </button>
        {isOpen && (
          <div className="v2-sub">
            {gr.items.map((it) => (
              <Link key={it.href} className={`v2-it${it.href === activeHref ? " on" : ""}`} href={it.href}>
                {mini && it.href.endsWith("/punto-de-venta/tiempos") ? <span className="v2-two">{it.label}<small className="v2-mini">{mini}</small></span> : it.label}{subN(it.href)}
              </Link>
            ))}
          </div>
        )}
      </>
    );
  };

  const Side = (
    <aside className={`v2-side${mob ? " mob" : ""}${col && !mob ? " col" : ""}`}
      // Cualquier link del menú cierra el cajón en celular, también los que solo cambian ?tab= (Categorías, Modificadores…).
      onClick={(e) => { if (mob && (e.target as HTMLElement).closest("a[href]")) setMob(false); }}>
      {/* Cabecera: una tarjeta con el logo del local, su nombre y la sucursal (o «Todas…»). Clic en la tarjeta abre
          «Cambiar sucursal». El botón para esconder el menú solo aparece al pasar el mouse. */}
      <div className="v2-hdr" ref={locRef}>
        {/* Opción B (dueño, dic 2026): arriba manda el local; «QuieroComer» va chico arriba del selector. Esta fila
            solo se ve con el menú a íconos (botón para mostrarlo). */}
        <div className="v2-app">
          <button className="v2-tg" onClick={toggleCol} title={col ? "Mostrar menú ([)" : "Esconder menú ([)"} aria-label={col ? "Mostrar menú" : "Esconder menú"}><PanelLeft /></button>
          <button className="v2-x" onClick={() => setMob(false)} aria-label="Cerrar menú"><X /></button>
        </div>
        {/* «QuieroComer» chico arriba de todo, sobre el selector del local (dueño, dic 2026). */}
        {/* El botón para esconder el menú va arriba, a la derecha de «QuieroComer» (dueño, dic 2026). */}
        <div className="v2-pierow">
          <Link className="v2-pie" href={basePath} onClick={irInicioGirando} aria-label="QuieroComer, ir al inicio"><img src="/logo.png" alt="" />QuieroComer</Link>
          <span className="v2-pier"><Campana modo="escritorio" ids={idsAvisos} nombres={nombresAvisos} base={basePath} />
          <button className="v2-tg v2-tg-f" onClick={toggleCol} title="Esconder menú ([)" aria-label="Esconder menú"><PanelLeft /></button></span>
        </div>
        <div className="v2-wsrow">
          <button className="v2-ws" onClick={() => abreSelector && setLocOpen((o) => !o)} title={col && !mob ? `${tituloVista} · ${subVista || ""}` : abreSelector ? "Cambiar sucursal" : undefined} style={abreSelector ? undefined : { cursor: "default" }} aria-expanded={abreSelector ? locOpen : undefined}>
            {vista.tipo !== "una" ? <Pila rs={rsVista} card={26} paso={5} badge={false} /> : <Logo r={selected} size={34} />}
            <span className="v2-ws-t"><b>{tituloVista}</b>{subVista && <small>{subVista}</small>}</span>
            {abreSelector && <ChevronsUpDown className="ud" />}
          </button>
          {/* Celular: el menú abierto no repite «QuieroComer» (ya está fijo arriba): solo el local y la X para cerrar. */}
          <button className="v2-x v2-x2" onClick={() => setMob(false)} aria-label="Cerrar menú"><X /></button>
        </div>
        {locOpen && (
          // Prototipo `openBranch`: Todas, por marca «Todas {marca}» (si tiene más de una) y cada sucursal
          // con el color de su marca, sus pedidos activos y ✓ en la elegida; «Agregar sucursal» y la nota.
          <div className="v2-pop v2-locs">
            {restaurants.length > 5 && (
              <label className="v2-psrch"><Search className="i" /><input autoFocus value={locQ} onChange={(e) => setLocQ(e.target.value)} placeholder="Buscar sucursal…" /></label>
            )}
            {multi && !locQ && (
              <button className={`v2-popi${vista.tipo === "todas" ? " on" : ""}`} onClick={elegirTodas}>
                <Pila rs={restaurants} card={20} paso={4} badge={false} /><span>Todas las sucursales<small>{restaurants.length} locales{marcas.length > 1 ? ` · ${marcas.length} marcas` : ""}</small></span><Num n={activos ? suma(restaurants) : undefined} rs={restaurants} />
                {vista.tipo === "todas" && !activos && <Check className="ck" />}
              </button>
            )}
            {marcas.map(({ k, marca, rs: todos }) => {
              const rs = locQ ? todos.filter((r) => `${r.name} ${lugar(r)} ${r.commune || ""}`.toLowerCase().includes(locQ.toLowerCase())) : todos;
              if (!rs.length) return null;
              const marcaOn = vista.tipo === "marca" && rs.some((r) => r.id === selected?.id);
              return (
                <div key={k}>
                  <div className="v2-pg"><Logo r={todos[0]} size={18} />{marca}</div>
                  {todos.length > 1 && !locQ && (
                    <button className={`v2-popi v2-pin${marcaOn ? " on" : ""}`} onClick={() => elegirMarca(k, todos)}>
                      <span>Todas {marca}</span><Num n={activos ? suma(rs) : undefined} rs={rs} />
                      {marcaOn && !activos && <Check className="ck" />}
                    </button>
                  )}
                  {rs.map((r) => {
                    const on = vista.tipo === "una" && r.id === selected?.id;
                    const mk = marcadas.includes(r.id);
                    return (
                      <button key={r.id} className={`v2-popi v2-pin${on ? " on" : ""}`} onClick={() => elegirSucursal(r.id)}>
                        {conMarcar && (
                          <span className={`v2-mk${mk ? " si" : ""}`} role="checkbox" aria-checked={mk} aria-label={`Marcar ${lugar(r) || r.name}`}
                            onClick={(e) => { e.stopPropagation(); marcar(r.id); }}><i>{mk && <Check />}</i></span>
                        )}
                        <span>{lugar(r) || r.name}</span><Num n={activos?.[r.id]} rs={[r]} />
                        {on && !(activos && typeof activos[r.id] === "number") && <Check className="ck" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {puedeAgregar && (
              <div className="v2-pfoot">
                <Link className="v2-popi" href={`${basePath}/configuracion/sucursales`} onClick={() => setLocOpen(false)}><Plus className="i" />Agregar sucursal</Link>
                {multi && <Link className="v2-popi" href={`${basePath}/configuracion/sucursales`} onClick={() => setLocOpen(false)}><Settings className="i" />Administrar sucursales</Link>}
              </div>
            )}
            {multi && (activos || conMarcar) && <p className="v2-pnote">{conMarcar ? "Marca el cuadro de cada sucursal para ver varias juntas. " : ""}{activos ? "El número son las notificaciones sin leer." : ""}</p>}
            {conMarcar && marcadas.length > 0 && (
              <div className="v2-mkbar">
                <span className="v2-mkn"><b>{marcadas.length}</b> {marcadas.length === 1 ? "marcada" : "marcadas"}<button type="button" className="v2-mkx" onClick={() => setMarcadas([])}>Quitar</button></span>
                <button type="button" className="v2-mkgo" onClick={verMarcadas}>{marcadas.length === 1 ? "Abrir" : "Ver juntas"}<span aria-hidden>→</span></button>
              </div>
            )}
          </div>
        )}
      </div>
      <button className="v2-srch" onClick={() => setQ("")} title="Buscar una sección"><Search className="i" /><span>Buscar o ir a…</span></button>
      <nav className="v2-nav" ref={navRef} onClickCapture={pestanaAlInstante}>
        {blocks.map((b, bi) => (
          <div key={b.sec || `b${bi}`} data-ds={b.sec || undefined} className={`v2-blk${arr?.tipo === "s" && arr.id === b.sec ? " v2-drag" : ""}`}>
            {b.sec && !(col && !mob) && (
              <button data-sec={b.sec} className={`v2-sec${gcol.includes(b.sec) ? " shut" : ""}`} onClick={() => toggleSec(b.sec!)} aria-expanded={!gcol.includes(b.sec)} title={`${gcol.includes(b.sec) ? "Mostrar" : "Ocultar"} ${b.sec}`} {...arrastre("s", b.sec)}>
                {agarre("s", b.sec)}<span>{b.sec}</span><em>{b.groups.length}</em><ChevronDown className="i" />
              </button>
            )}
            {b.groups.filter(() => col && !mob ? true : !b.sec || !gcol.includes(b.sec)).map((gr) => (
              <div key={gr.id} data-dg={gr.id} className={`v2-dw${arr?.tipo === "g" && arr.id === gr.id ? " v2-drag" : ""}`} {...arrastre("g", gr.id)}>
                {agarre("g", gr.id)}{GroupRow({ gr })}
              </div>
            ))}
          </div>
        ))}
        <div className="v2-blk v2-bottom">{bottom.map((gr) => <Fragment key={gr.id}>{GroupRow({ gr })}</Fragment>)}</div>
      </nav>
      <div className="v2-foot" ref={meRef}>
        <button className="v2-me" onClick={() => setMeOpen((o) => !o)} title="Tu usuario" aria-expanded={meOpen}>
          <span className="v2-av" style={{ background: roleColor }}>{ini(name)}</span>
          <span className="v2-me-t"><b>{name}</b><small>{roleLabel}</small></span>
          <ChevronDown className="i" />
        </button>
        {meOpen && (
          // Prototipo `openMe`: arriba quién es (nombre, correo, rol · sucursal), Mi perfil, Recorrido y, abajo,
          // Cerrar sesión en rojo. «Ver mi página» y «Volver al diseño anterior» se quedan entre medio.
          <div className="v2-pop v2-mepop">
            <div className="v2-cur">
              <span className="v2-av" style={{ background: roleColor, width: 36, height: 36, fontSize: 12.5 }}>{ini(name)}</span>
              <div>
                <b>{name}</b>
                {email && <small title={email}>{email}</small>}
                <small>{roleLabel} · {nombreVista}</small>
              </div>
            </div>
            <Link className="v2-popi" href={`${basePath}/perfil`} onClick={() => setMeOpen(false)}><User className="i" />Mi perfil</Link>
            <button className="v2-popi" onClick={() => { setMeOpen(false); abrirRecorrido(); }}><Play className="i" />Recorrido por la app</button>
            {selected?.slug && <a className="v2-popi" href={`https://quierocomer.com/${selected.slug}`} target="_blank" rel="noopener noreferrer" onClick={() => setMeOpen(false)}><ExternalLink className="i" />Ver mi página</a>}
            <button className="v2-popi" onClick={() => { setUiVersion("v1"); window.location.reload(); }}><Undo2 className="i" />Volver al diseño anterior</button>
            <div className="v2-pfoot"><button className="v2-popi v2-red" onClick={logout}><LogOut className="i" />Cerrar sesión</button></div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
    {/* La cinta va arriba de todo, sobre el menú lateral y el contenido (en el POS no: ocupa toda la pantalla). */}
    {!enPos && (cintaMulti ?? aviso)}
    <div className={`v2${enPos ? " v2-pos" : ""}${enPos && foco ? " v2-foco" : ""}`}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" precedence="default" />
      {Side}
      {mob && <div className="v2-scrim" onClick={() => setMob(false)} />}
      <div className="v2-main">
        <header className="v2-top">
          {/* Botón del menú en celular (opción C, dic 2026): pastilla blanca con el logo del local (redondo) y dos rayas. */}
          {/* Celular (dueño, dic 2026, opción 3): botón gris con dos rayas a la izquierda y la marca al lado.
              El nombre de la sección ya va como título de cada página. */}
          <button className="v2-burger qc-mbtn" onClick={() => setMob(true)} aria-label="Abrir menú"><span className="qc-mn" /></button>
          <div className="v2-brand">
            <Link className="v2-brand-a" href={basePath} onClick={irInicioGirando} aria-label="Ir al inicio del panel"><img src="/logo.png" alt="" /><b>QuieroComer</b></Link>
            {/* El nombre de la vista abre el menú con el selector de sucursales desplegado. */}
            {tituloVista && <button type="button" className="v2-brand-l" onClick={() => { setMob(true); if (abreSelector) setLocOpen(true); }} aria-label={abreSelector ? "Cambiar sucursal" : "Abrir menú"}>{vista.tipo === "todas" ? "Todas" : tituloVista}{vista.tipo !== "una" ? ` (${vista.ids.length})` : ""}</button>}
          </div>
          <div className="v2-crumb">
            {/* Pantalla principal de un grupo «main» (Mi carta, Clientes…): solo el nombre del grupo, sin «› Productos». */}
            {activeGroup && activeGroup.items.length > 1 && activeItem && !(activeGroup.main && activeItem.href === activeGroup.items[0].href)
              ? <><span>{activeGroup.label}</span><ChevronRight className="i" /><b>{activeItem.label}</b></>
              : <b>{activeGroup?.label || LABELS[pathname.slice(basePath.length)] || "Inicio"}</b>}
          </div>
          <span className="v2-topbell"><Campana modo="celular" ids={idsAvisos} nombres={nombresAvisos} base={basePath} /></span>
        </header>
        <LogoLocalCtx.Provider value={logoMenu}>
        <main className="v2-content" ref={contentRef}>
          {/* La franja «Estás probando X gratis» se quitó de todo el panel (dueño, dic 2026). */}
          <VistaSucursalProvider value={vista}>
            {porSucursal ? (
              // Vista «Todas»: esta sección es de una sucursal. Se elige aquí (o arriba en el menú).
              <div className="v2-porsuc">
                <span className="v2-porsuc-i"><Store /></span>
                <h2>Esta sección se ve por sucursal</h2>
                <p>Estás viendo <b>{nombreVista}</b>. Elige una sucursal para ver {activeItem && activeGroup && activeGroup.items.length > 1 ? `${activeGroup.label} › ${activeItem.label}` : activeGroup?.label || "esta sección"}.</p>
                <div className="v2-porsuc-l">
                  {restaurants.filter((r) => "ids" in vista && vista.ids.includes(r.id)).map((r: any) => (
                    <button key={r.id} onClick={() => elegirSucursal(r.id)}>
                      <Logo r={r} size={22} />
                      {/* Siempre el nombre del local arriba y la comuna o sucursal abajo (dueño, dic 2026). */}
                      <span>{r.name}{lugar(r) && <small>{lugar(r)}</small>}</span>
                      <ChevronRight className="i" />
                    </button>
                  ))}
                </div>
              </div>
            ) : children}
          </VistaSucursalProvider>
        </main>
        </LogoLocalCtx.Provider>
      </div>

      {q !== null && (
        <div className="v2-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setQ(null); }}>
          <div className="v2-cmd">
            <div className="v2-cmd-in"><Search className="i" />
              <input autoFocus value={q} placeholder="Buscar una sección…" onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setQi((i) => Math.min(i + 1, results.length - 1)); }
                  if (e.key === "ArrowUp") { e.preventDefault(); setQi((i) => Math.max(i - 1, 0)); }
                  if (e.key === "Enter" && results[qi]) go(results[qi].href);
                }} />
              <kbd>Esc</kbd>
            </div>
            <div className="v2-cmd-l">
              {results.length ? results.map((r, i) => (
                <button key={r.href} className={`v2-cmd-r${i === qi ? " on" : ""}`} onMouseEnter={() => setQi(i)} onClick={() => go(r.href)}>
                  <span>{r.full}</span><ChevronRight className="i" />
                </button>
              )) : <p className="v2-cmd-e">No encontramos «{q}».</p>}
            </div>
          </div>
        </div>
      )}

      {/* Aviso de lanzamiento «Renovamos QuieroComer»: una sola vez por persona (decide /api/panel/aviso-diseno). */}
      {!isDemo && <AvisoDisenoNuevo basePath={basePath} />}
      {/* Recorrido por la app: desde el aviso, tu usuario › Recorrido por la app o /panel?recorrido=1. */}
      <Recorrido basePath={basePath} />

      <style>{CSS + AVISOS_CSS}</style>
    </div>
    </>
  );
}

const CSS = `
.v2{--amber:#FEAC01;--amber-press:#EE9C00;--amber-ink:#A86E00;--amber-tint:#FFF1D1;--amber-tint2:#FFF8E8;--bg:#F5F4F1;--side:#fff;--line:#ECEAE5;--hover:#F4F3F0;--ink:#17160F;--ink2:#4C4A44;--ink3:#6B675F;--mute:#9a968d;--dark:#57534E;
 display:flex;height:100vh;height:100dvh;overflow:hidden;background:var(--bg);color:var(--ink);font-family:Inter,var(--font-body),system-ui,sans-serif;font-size:14px}
.v2 button:where(:not(.pos-embed *)){font:inherit;background:none;border:0;cursor:pointer;color:inherit}
.v2 a:where(:not(.pos-embed *)){color:inherit;text-decoration:none}
.v2 .i{width:17px;height:17px;flex:none}
.v2-side{width:252px;flex:none;background:var(--side);border-right:1px solid var(--line);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;height:100dvh;z-index:40}
.v2-hdr{position:relative;display:flex;flex-direction:column;gap:4px;padding:10px 10px 6px}
.v2-wsrow{display:flex;align-items:center;gap:4px}.v2-wsrow>.v2-ws{flex:1;min-width:0}
.v2-side.col .v2-wsrow{flex-direction:column-reverse;gap:6px}
/* Marca sutil en escritorio (el dueño la prefiere así: no compite con el nombre del local). */
.v2-app{display:flex;align-items:center;gap:6px;min-height:30px;padding:0 0 0 6px}
.v2-app b{font-size:13px;font-weight:600;letter-spacing:0;color:#A39E94}
.v2-home{display:flex;align-items:center;gap:6px;flex:1;min-width:0;text-decoration:none}.v2-home:hover b{color:#57534E}
.v2-app .v2-q{width:16px;height:16px;opacity:.85}
.v2-q{width:32px;height:32px;object-fit:contain;flex:none}
.v2-bdot{width:8px;height:8px;border-radius:9px;flex:none;display:inline-block}
.v2-tg{flex:none;color:var(--mute)!important;padding:7px;border-radius:8px;display:grid;place-items:center;opacity:0;transition:opacity .12s}
.v2-hdr:hover .v2-tg,.v2-tg:focus-visible,.v2-side.col .v2-tg{opacity:1}
.v2-tg:hover{background:var(--hover);color:var(--ink)!important}.v2-tg svg{width:17px;height:17px}
.v2-pt{font-size:12px;font-weight:700;color:var(--mute);padding:6px 9px 4px}
.v2-pg{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:600;color:var(--ink3);padding:10px 9px 4px}.v2-pg .v2-logo{border-radius:5px}
.v2-pin{padding-left:35px!important;position:relative}
.v2-mk{position:absolute;left:0;top:0;bottom:0;width:34px;display:grid;place-items:center;cursor:pointer}
.v2-mk i{width:17px;height:17px;border-radius:5px;border:1.5px solid #D6D3D1;background:#fff;display:grid;place-items:center;transition:background .12s,border-color .12s}
.v2-mk:hover i{border-color:#A8A29E}.v2-mk.si i{background:#FEAC01;border-color:#FEAC01}.v2-mk i svg{width:12px;height:12px;color:#fff;stroke-width:3}
.v2-mkbar{position:sticky;bottom:-6px;margin:6px -6px -6px;padding:8px 8px 8px 12px;background:#fff;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center;justify-content:space-between;border-radius:0 0 14px 14px}
.v2-mkn{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--ink3);white-space:nowrap}.v2-mkn b{color:var(--ink);font-weight:700}
.v2 .v2-mkx{padding:4px 6px;border-radius:7px;font-size:12.5px;font-weight:600;color:#A86E00;text-decoration:underline;text-underline-offset:2px;white-space:nowrap}.v2 .v2-mkx:hover{background:#FFF4D6}
.v2 .v2-mkgo{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;background:#FEAC01;color:#fff;font-size:13px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px -2px rgba(254,172,1,.55);transition:background .15s}.v2 .v2-mkgo:hover{background:#F0A000}
.v2-pico{width:28px;height:28px;border-radius:8px;background:#F3F1ED;display:grid;place-items:center;color:var(--ink3);flex:none!important}.v2-pico svg{width:15px;height:15px}
.v2-psrch{display:flex;align-items:center;gap:8px;height:34px;margin:2px 2px 6px;padding:0 10px;border-radius:9px;background:#F5F3F0}.v2-psrch .i{width:14px;height:14px;color:var(--mute)}.v2-psrch input{flex:1;min-width:0;border:0;background:none;outline:none;font-size:13px;color:var(--ink)}
.v2-popi.on{color:var(--ink)!important;font-weight:600}
.v2-popi .v2-num{margin-left:auto;font-size:11.5px;font-weight:600;color:var(--ink3);background:#F3F1ED;border-radius:20px;padding:1px 8px;flex:none}
.v2-popi .v2-num.a{background:#FEAC01;color:#fff;font-weight:700}.v2-popi .v2-num.r{background:#DC2626;color:#fff;font-weight:700}
.v2-pier{display:inline-flex;align-items:center;gap:2px}.v2-topbell{margin-left:auto;display:inline-flex}
.v2-popi .v2-num+.ck{display:none}.v2-popi span+.ck{margin-left:auto}
.v2-locs{max-height:min(80vh,560px);overflow-y:auto;right:auto;min-width:272px;border-radius:14px;padding:6px;box-shadow:0 18px 48px rgba(41,37,36,.16),0 2px 6px rgba(41,37,36,.06);width:max-content;max-width:min(360px,calc(100vw - 20px))}
.v2-locs .v2-popi.on{background:#FFF6E6}.v2-locs .v2-popi{padding:8px 10px;border-radius:9px}
.v2-cur{display:flex;align-items:center;gap:10px;padding:8px 9px 10px;border-bottom:1px solid var(--line);margin-bottom:4px}
.v2-cur>div{min-width:0}.v2-cur b{display:block;font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v2-cur small{display:block;color:var(--mute);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v2-cur small:last-child{white-space:normal}
.v2-porsuc{max-width:460px;margin:8vh auto 0;text-align:center;padding:0 4px}
.v2-porsuc-i{width:48px;height:48px;border-radius:14px;background:var(--amber-tint2);color:var(--amber-ink);display:inline-grid;place-items:center;margin-bottom:14px}
.v2-porsuc-i svg{width:22px;height:22px}
.v2-porsuc h2{font-size:19px;font-weight:800;letter-spacing:-.01em;margin:0 0 6px;color:var(--ink)}
.v2-porsuc p{margin:0 0 18px;color:var(--ink2);font-size:14px;line-height:1.5}.v2-porsuc p b{color:var(--ink)}
.v2-porsuc-l{display:flex;flex-direction:column;gap:8px;text-align:left}
.v2-porsuc-l button{text-align:left;display:flex;align-items:center;gap:10px;width:100%;padding:12px 14px;border:1px solid var(--line)!important;background:#fff!important;border-radius:12px;font-weight:600;color:var(--ink)!important}
.v2-porsuc-l button:hover{border-color:#E9A548!important;background:var(--amber-tint2)!important}
.v2-porsuc-l button>span:not(.v2-logo){flex:1;min-width:0}.v2-porsuc-l .v2-logo{flex:none}.v2-porsuc-l small{display:block;font-weight:500;font-size:12px;color:var(--mute)}
.v2-porsuc-l .i{color:var(--mute)}
.v2-pfoot{border-top:1px solid var(--line);margin-top:4px;padding-top:4px}
.v2-pnote{margin:6px 9px 2px;color:var(--mute);font-size:12px}
.v2-sec{display:flex;align-items:center;gap:4px;width:100%;font-size:11.5px!important;font-weight:600;color:#78736A!important;padding:8px 9px 4px;text-align:left;border-radius:6px}
.v2-sec:hover{color:var(--ink2)!important}
.v2-sec>span{flex:1;min-width:0}
.v2-sec .i{flex:none;width:14px!important;height:14px!important;opacity:.55;transition:transform .15s,opacity .15s}
.v2-sec:hover .i,.v2-sec.shut .i{opacity:.9}.v2-sec.shut .i{transform:rotate(-90deg)}
.v2-sec em{display:none;font-style:normal;font-size:11px;color:var(--mute);background:var(--hover);border-radius:999px;padding:0 7px}.v2-sec.shut em{display:inline}
.v2-side.col{width:68px}
.v2{--v2-sw:252px}.v2:has(.v2-side.col){--v2-sw:68px}.v2-pos,.v2-foco{--v2-sw:0px}
.v2-side.col .v2-hdr{align-items:center;padding:12px 6px 4px;gap:6px}.v2-side.col .v2-x,.v2-side.col .v2-ws-t,.v2-side.col .v2-app b,.v2-side.col .v2-app .v2-q,.v2-side.col .v2-ws .ud{display:none}.v2-side.col .v2-app{padding:0}
.v2-side.col .v2-ws{justify-content:center;padding:4px;flex:none;border-color:transparent;box-shadow:none;background:none}
.v2-side.col .v2-locs{width:260px;right:auto;left:calc(100% - 4px);top:8px}
.v2-side.col .v2-srch{justify-content:center;margin:4px 10px 8px;padding:8px}.v2-side.col .v2-srch span,.v2-side.col .v2-srch kbd{display:none}
.v2-side.col .v2-nav{padding:0 10px 10px}
.v2-it.v2-ic{justify-content:center;padding:9px}
.v2-side.col .v2-me{justify-content:center;padding:6px}.v2-side.col .v2-me-t,.v2-side.col .v2-me>.i{display:none}
.v2-side.col .v2-mepop{width:260px;right:auto;left:calc(100% - 4px);bottom:8px}
.v2-ws{min-width:0;display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:11px;text-align:left;background:#fff;border:1px solid var(--line);box-shadow:0 1px 2px rgba(41,37,36,.05);transition:border-color .12s,box-shadow .12s}
.v2-ws:hover{border-color:#DDD8D0;box-shadow:0 2px 6px rgba(41,37,36,.07)}.v2-ws[aria-expanded="true"]{border-color:#E8C98F;box-shadow:0 0 0 3px #FFF1D9}
.v2-ws .ud{width:16px;height:16px;color:var(--mute);flex:none;margin-left:auto}
.v2-logo-t{display:grid;place-items:center;background:#F3F1ED;color:var(--ink3)}
.v2-pila{position:relative;display:inline-block;flex:none}
.v2-pila-c{position:absolute;display:block;line-height:0;border-radius:9px;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(41,37,36,.18);transition:transform .2s}
.v2-pila-c .v2-logo{display:block;border-radius:8px}
.v2-ws:hover .v2-pila-c:nth-child(2){transform:translate(2px,-2px)}.v2-ws:hover .v2-pila-c:nth-child(3){transform:translate(4px,-4px)}
.v2-pila-n{position:absolute;right:-6px;bottom:-5px;z-index:5;min-width:17px;height:17px;padding:0 4px;border-radius:999px;background:#FEAC01;color:#fff;font-size:10px;font-weight:800;display:grid;place-items:center;box-shadow:0 0 0 2px #fff}.v2-logo-t svg{width:17px;height:17px}
.v2-logo{border-radius:9px;object-fit:cover;flex:none}
.v2-logo-i{display:grid;place-items:center;background:var(--amber);color:#fff;font-weight:800}
.v2-ws-t{min-width:0;display:flex;flex-direction:column}
.v2-ws-t b{font-size:14px;font-weight:600;letter-spacing:-.01em;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v2-ws-t small{display:block;color:var(--ink3);font-size:12px;font-weight:400;line-height:1.3;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v2-ws-t small span{overflow:hidden;text-overflow:ellipsis}.v2-ws-t small .i{width:13px;height:13px;color:var(--mute)}
.v2-dot{width:7px;height:7px;border-radius:50%;background:#16A34A;flex:none}
.v2-x{display:none;padding:7px;border-radius:8px;color:var(--mute)}.v2-x svg{width:18px;height:18px}
.v2-srch{display:flex;align-items:center;gap:8px;margin:4px 12px 8px;padding:7px 9px;border-radius:9px;background:var(--hover)!important;color:var(--mute)!important;text-align:left;font-size:13px!important}
.v2-srch .i{width:15px;height:15px}
.v2-srch kbd,.v2-cmd kbd{margin-left:auto;font:600 11px Inter,system-ui;border:1px solid var(--line);background:#fff;border-radius:5px;padding:1px 5px;color:var(--mute)}
.v2-nav{flex:1;overflow-y:auto;padding:0 10px 10px;display:flex;flex-direction:column}
.v2-blk{display:flex;flex-direction:column;gap:1px;margin-bottom:8px;border-radius:10px}
.v2-dw{position:relative;display:flex;flex-direction:column;gap:1px;border-radius:8px;-webkit-touch-callout:none}
.v2-nav{-webkit-user-select:none;user-select:none}
/* Ordenar el menú: el agarre aparece al pasar el mouse y se marca en ámbar; lo que arrastras se «levanta». */
.v2-grip{position:absolute;left:-11px;top:6px;width:16px;height:24px;display:grid;place-items:center;color:#A39E94;opacity:0;cursor:grab;border-radius:6px;z-index:2;transition:opacity .12s,color .12s,background .12s}
.v2-grip svg{width:15px;height:15px;stroke-width:2.2}.v2-grip:hover{color:var(--amber-ink);background:var(--amber-tint)}
.v2-dw:hover>.v2-grip,.v2-sec:hover>.v2-grip{opacity:.9}
.v2-sec{position:relative}.v2-sec>.v2-grip{top:4px}
.v2-drag{background:var(--amber-tint2,#FFF8E8)!important;box-shadow:0 0 0 1.5px #F5C55B,0 14px 30px -10px rgba(120,80,0,.35);position:relative;z-index:5;transform:scale(1.02) rotate(-.6deg);transition:transform .12s,box-shadow .12s}
.v2-drag>.v2-grip{opacity:1;color:var(--amber-ink);background:var(--amber-tint)}
.v2-drag .v2-it:hover,.v2-drag .v2-it{background:transparent}
html.v2-arrastrando .v2-nav .v2-dw:not(.v2-drag),html.v2-arrastrando .v2-nav .v2-blk:not(.v2-drag)>.v2-sec{opacity:.6;transition:opacity .15s}
html.v2-arrastrando,html.v2-arrastrando *{cursor:grabbing!important}
@media(hover:none){.v2-grip{display:none}}
.v2-bottom{margin-top:auto;padding-top:8px;border-top:1px solid var(--line);margin-bottom:0}
.v2-it{display:flex;align-items:center;gap:10px;width:100%;padding:7px 9px;border-radius:8px;color:var(--ink2)!important;font-weight:500;text-align:left;position:relative;white-space:nowrap;font-size:14px}
.v2-it:hover{background:var(--hover);color:var(--ink)!important}
.v2-it.on{background:var(--amber-tint);color:var(--ink)!important;font-weight:600}
.v2-it.on .i{color:var(--amber-ink)}
.v2-it.grp-on{color:var(--ink)!important;font-weight:600}
.v2-lead{position:relative;flex:none;width:25px;height:25px;margin:-4px;border-radius:6px;display:grid;place-items:center;cursor:pointer}
.v2-lead>svg{position:absolute;inset:0;margin:auto;transition:opacity .1s,transform .15s}
.v2-lead .v2-tw{width:15px!important;height:15px!important;color:var(--ink3);opacity:0}
.v2-it.open .v2-lead .v2-tw{transform:rotate(90deg)}
.v2-lead:hover{background:rgba(0,0,0,.06)}
.v2-nt.v2-has:hover .v2-lead .v2-li{opacity:0}.v2-nt.v2-has:hover .v2-lead .v2-tw{opacity:1}
.v2-it .chev{margin-left:auto;width:14px;height:14px;transition:transform .15s;color:var(--mute)}
.v2-it.open .chev{transform:rotate(90deg)}
.v2-it .lk{margin-left:auto;width:14px;height:14px;color:var(--mute)}
.v2-itw{position:relative}.v2-itw>.v2-it .v2-bd{margin-right:28px}.v2-itw>.v2-it:has(.v2-bd)>span:not(.v2-lead):not(.v2-bd){padding-right:4px!important}.v2-itw>.v2-it>span:not(.v2-lead):not(.v2-bd){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;padding-right:30px}
.v2-ext{position:absolute;right:6px;top:4px;width:26px;height:26px;border-radius:7px;display:grid;place-items:center;color:var(--mute)!important}
.v2-itw.sg .v2-ext{right:6px}
.v2-ext:hover{background:#ECEAE5;color:var(--ink)!important}.v2-ext svg{width:14px;height:14px}
/* Módulos sin activar: mismo color que el resto (dueño, dic 2026); los distingue la etiqueta «Activar». */
/* Celular (dueño, dic 2026): texto corto y botón compacto en la misma fila (antes el botón caía solo a la derecha). */
.v2-sub .v2-it{display:flex;align-items:center}
.v2-bd.gris{background:#F1EEE8;color:#78716C;font:600 11px/1.5 Inter,system-ui,sans-serif;letter-spacing:.01em;padding:1px 8px;font-variant-numeric:tabular-nums}
.v2-it.on .v2-bd.gris,.v2-it:hover .v2-bd.gris{background:#FFF1CC;color:#8A5A00}
.v2-bd{margin-left:auto;font:700 11px 'IBM Plex Mono',ui-monospace,monospace;background:var(--amber);color:#fff;border-radius:99px;padding:1px 7px;flex:none}
.v2-two{display:flex;flex-direction:column;line-height:1.25;min-width:0}.v2-mini{font-size:11.5px;color:var(--mute);font-weight:500;font-variant-numeric:tabular-nums;margin-top:1px}
/* Punto de venta dentro de la app: alto completo, sin barra de arriba ni márgenes. */
.v2.v2-pos{height:100dvh;min-height:0;overflow:hidden}
.v2-pos .v2-top{display:none}
.v2-pos .v2-main{height:100dvh;min-height:0}
.v2-pos .v2-content{padding:0;max-width:none;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.v2-pos .v2-content>.v2-legacy{flex:1;min-height:0;display:flex;flex-direction:column}
.v2-foco .v2-side{display:none}
.v2-act{margin-left:auto;font:600 10.5px Inter,system-ui,sans-serif;color:var(--amber-ink);background:var(--amber-tint2);border:1px solid #F3DDB0;border-radius:999px;padding:1px 7px;flex:none}
.v2-sub{margin:2px 0 4px 18px;border-left:1px solid var(--line);padding-left:8px;display:flex;flex-direction:column;gap:1px}
.v2-sub .v2-it{padding:6px 9px;font-size:13.5px}
.v2-sub .v2-it.on::before{content:"";position:absolute;left:-9px;top:7px;bottom:7px;width:2px;border-radius:2px;background:var(--amber)}
.v2-foot{position:relative;border-top:1px solid var(--line);padding:8px 10px}
.v2-me{display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:9px;width:100%;text-align:left}
.v2-me:hover{background:var(--hover)}
.v2-av{width:30px;height:30px;border-radius:50%;background:var(--dark);color:#fff;display:grid;place-items:center;font-size:11.5px;font-weight:700;flex:none}
.v2-me-t{flex:1;min-width:0}.v2-me-t b{display:block;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.v2-me-t small{color:var(--mute);font-size:11.5px}
.v2-pop{position:absolute;left:10px;right:10px;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(41,37,36,.14);padding:5px;z-index:60}
.v2-locs{top:calc(100% - 2px)}.v2-mepop{bottom:calc(100% - 4px)}
.v2-popi{display:flex;align-items:center;gap:9px;width:100%;padding:8px 9px;border-radius:8px;text-align:left;font-size:13.5px;font-weight:500;color:var(--ink2)!important}
.v2-popi:hover{background:var(--hover)}.v2-popi small{display:block;font-size:11px;color:var(--mute)}.v2-popi span{flex:1;min-width:0}
.v2-popi span.v2-logo,.v2-popi span.v2-pila,.v2-popi .v2-pila span{flex:none}.v2-popi span>small{margin-top:1px}
.v2-popi .ck{width:15px;height:15px;color:#B9740A}.v2-popi .i{width:16px;height:16px;color:var(--ink3)}
.v2-red{color:#B91C1C!important}.v2-red .i{color:#B91C1C!important}
.v2-main{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0;overflow:hidden}
.v2-top{position:sticky;top:0;z-index:30;height:53px;flex:none;display:flex;align-items:center;gap:10px;padding:0 20px;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.v2-burger{display:none}.v2-brand{display:none}
.qc-mbtn{align-items:center;justify-content:center;width:40px;height:40px;padding:0!important;margin-left:-4px;border-radius:12px!important;background:#F2F1EE!important;border:0!important;cursor:pointer;transition:background .15s;flex:none}
.qc-mbtn:active{background:#E8E6E1!important}
.qc-mbtn img{width:24px;height:24px;flex:none}
.qc-mbtn .v2-logo{width:24px!important;height:24px!important;border-radius:50%!important;object-fit:cover;flex:none;font-size:10px!important}.qc-mbtn .v2-logo-t{display:grid;place-items:center}.qc-mbtn .v2-logo-t svg{width:13px;height:13px}
.qc-mn{display:flex;flex-direction:column;gap:4px}
.qc-mn::before,.qc-mn::after{content:"";width:20px;height:2.2px;border-radius:2px;background:#4C4A44}.qc-mn::after{width:13px}
.v2-crumb{display:flex;align-items:center;gap:4px;font-size:14.5px;color:var(--ink2);min-width:0;white-space:nowrap;overflow:hidden}
.v2-crumb b{font-weight:700;color:var(--ink)}.v2-crumb span{font-weight:700;color:var(--ink)}.v2-crumb .i{width:14px;height:14px;color:var(--mute)}
.v2-content{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:24px 28px 48px;max-width:1240px;width:100%}
.v2-scrim{position:fixed;inset:0;background:rgba(23,22,15,.35);z-index:39}
.v2-ov{position:fixed;inset:0;background:rgba(23,22,15,.32);z-index:100;display:flex;justify-content:center;padding-top:12vh}
.v2-cmd{width:min(560px,92vw);background:#fff;border-radius:14px;box-shadow:0 24px 60px rgba(23,22,15,.25);overflow:hidden;align-self:flex-start}
.v2-cmd-in{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line)}
.v2-cmd-in input{flex:1;border:0;outline:0;font:inherit;font-size:15px;background:none;color:var(--ink)}
.v2-cmd-in .i{color:var(--mute)}
.v2-cmd-l{padding:6px;max-height:50vh;overflow:auto}
.v2-cmd-r{display:flex;align-items:center;width:100%;padding:10px 12px;border-radius:9px;text-align:left;font-weight:500;color:var(--ink2)!important}
.v2-cmd-r span{flex:1}.v2-cmd-r .i{width:14px;height:14px;color:var(--mute)}
.v2-cmd-r.on{background:#FFF4DE;color:var(--ink)!important}
.v2-cmd-e{padding:14px 12px;color:var(--mute);margin:0}
/* Opción B (dueño, dic 2026): en computador no hay barra de migas ni fila de marca arriba; el menú parte con el
   local y «QuieroComer» va chico al pie. El botón para esconder el menú queda al lado del usuario. */
.v2{--v2-th:0px}
.v2-top{display:none}
.v2-side:not(.col) .v2-app{display:none}
.v2-hdr{padding-top:12px}
.v2-side.col .v2-hdr{padding-top:12px}
.v2-foot{display:flex;align-items:center;gap:2px}.v2-foot>.v2-me{flex:1;min-width:0}
.v2-pierow{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:-6px}.v2-pierow .v2-pie{padding-bottom:0}.v2-tg-f{opacity:.75;padding:5px}.v2-tg-f:hover{opacity:1}.v2-side.col .v2-pierow{display:none}.v2-side.col .v2-tg-f{display:none}
.v2-pie{display:flex;align-items:center;gap:7px;padding:0 8px 6px;font-size:15px;font-weight:600;color:#A39E94!important;text-decoration:none}
.v2-pie img{width:18px;height:18px;opacity:.9}.v2-gira img{animation:v2gira .6s cubic-bezier(.4,0,.2,1)}@keyframes v2gira{to{transform:rotate(360deg)}}.v2-pie:hover{color:#57534E!important}.v2-side.col .v2-pie{display:none}
.v2-side.col .v2-pie{justify-content:center;padding:0 0 12px;font-size:0;gap:0}.v2-side.col .v2-pie img{width:18px;height:18px}
@media(max-width:900px){
 .v2{--v2-sw:0px!important}
 .v2-nt.v2-has{padding-left:4px}
 .v2-lead{width:auto;height:auto;margin:-4px 0;display:flex;align-items:center;gap:7px;padding:4px 2px 4px 5px}
 .v2-lead>svg{position:static;margin:0}
 .v2-lead .v2-tw{opacity:1;order:-1}
 .v2-nt.v2-has:hover .v2-lead .v2-li{opacity:1}
 .v2-blk>.v2-it:not(.v2-has):not(.v2-sec),.v2-blk>.v2-itw>.v2-it:not(.v2-has),.v2-dw>.v2-it:not(.v2-has),.v2-dw>.v2-itw>.v2-it:not(.v2-has){padding-left:31px}
 .v2-sub{margin-left:35px}
 .v2-side{position:fixed;left:0;top:0;bottom:0;height:auto;width:272px;transform:translateX(-102%);transition:transform .2s;box-shadow:0 0 40px rgba(0,0,0,.2)}
 .v2-side.mob{transform:none}
 .v2-x{display:block}
 .v2-tg,.v2-hdr:hover .v2-tg{display:none}
 .v2-burger{display:flex}
 .v2-side.mob .v2-app{display:none}
 .v2-crumb{display:none}
 .v2{--v2-th:53px}.v2-top{display:flex}.v2-pie,.v2-tg-f,.v2-pierow{display:none!important}.v2-hdr{padding-top:10px}
 .v2-brand{display:flex;align-items:center;gap:8px;min-width:0}
 .v2-brand-a{display:flex;align-items:center;gap:7px;flex:none;text-decoration:none;color:inherit}
 .v2-brand img{width:21px;height:21px;object-fit:contain;flex:none}
 /* Marca discreta: no debe competir con el título de cada sección. */
 .v2-brand b{font-size:15.5px;font-weight:700;letter-spacing:-.02em;color:#57534E;white-space:nowrap}
 /* Nombre del local al lado de la marca, sutil (gris, más chico, separado por una rayita). */
 .v2-brand-l{background:none;border-top:0;border-right:0;border-bottom:0;border-radius:0;font-family:inherit;cursor:pointer;text-align:left;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px!important;font-weight:500!important;color:#9a968d!important;-webkit-tap-highlight-color:transparent;padding:0 0 0 8px;margin-left:1px;border-left:1.5px solid #E2DFD9;line-height:18px}
 .v2-top{padding:0 16px;gap:10px}
 .v2-content{padding:18px 16px 40px}
}
`;
