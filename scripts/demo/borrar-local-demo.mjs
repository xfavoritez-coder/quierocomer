// Borra el local demo («Fuego Demo», correo demo / clave demo) usando SOLO los ids de scripts/demo/manifiesto.json,
// en orden inverso al de creación. No toca nada que no esté en el manifiesto.
//
// Ojo: lo que se haya creado después desde el panel en el local demo (pedidos nuevos, productos, etc.) no está en
// el manifiesto; si alguna fila nueva apunta a una del manifiesto, el DELETE de esa tabla falla y el script se
// detiene. En ese caso hay que borrar primero esas filas (filtrando por restaurantId de los locales del resumen).
//
// Uso: NODE_USE_ENV_PROXY=1 node scripts/demo/borrar-local-demo.mjs --confirmar
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.SUPABASE_REST_URL || "https://awbeyxfqtrdfhengabmw.supabase.co/rest/v1";
const KEY = process.env.SUPABASE_KEY || "proxy-injected";
const DIR = path.dirname(fileURLToPath(import.meta.url));
const m = JSON.parse(fs.readFileSync(path.join(DIR, "manifiesto.json"), "utf8"));

if (!process.argv.includes("--confirmar")) {
  console.log("Esto BORRA el local demo de la base. Filas en el manifiesto:");
  for (const [t, ids] of Object.entries(m.tablas)) console.log(`  ${t.padEnd(26)} ${ids.length}`);
  console.log("Para borrar de verdad: agrega --confirmar");
  process.exit(0);
}

const tablas = Object.keys(m.tablas).reverse();
for (const t of tablas) {
  const ids = m.tablas[t].filter((x) => x.startsWith("qcdemo_") || t === "PosTable" || t === "PosSector" || t === "PosStaff" || t === "_DishToModifierTemplate");
  for (let i = 0; i < ids.length; i += 150) {
    const lote = ids.slice(i, i + 150);
    const q = t === "_DishToModifierTemplate"
      ? `A=in.(${[...new Set(lote.map((x) => `"${x.split("|")[0]}"`))].join(",")})`
      : `id=in.(${lote.map((x) => `"${x}"`).join(",")})`;
    const res = await fetch(`${BASE}/${t}?${q}`, { method: "DELETE", headers: { apikey: KEY, Prefer: "return=minimal" } });
    if (!res.ok) throw new Error(`DELETE ${t} → ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }
  console.log(`  ${t}: ${ids.length} borradas`);
}
console.log("Listo.");
