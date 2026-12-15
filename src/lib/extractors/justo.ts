import * as cheerio from "cheerio";
import type { ExtractionResult, ExtractedDish } from "./types";

/**
 * Extract menu data from a Justo-powered restaurant website.
 * Justo uses Remix SSR — menu data is in the HTML of the /pedir page.
 *
 * Structure:
 * - Categories: sections with h2/h3 headers
 * - Dishes: <a href="/pedir/{id}/{slug}"> containing h4 (name), p (desc), span (price), img (photo)
 * - Images: https://tofuu.getjusto.com/orioneat-local/resized2/{id}-x-300.webp
 *
 * Diseño nuevo de Justo (dic 2026): las categorías son <section id="cat-{id}"> (antes <div>), el nombre del plato va
 * en <h3 class="orderProductName"> (antes <h4>), los platos con descuento traen una pastilla «-25%» y algunas fotos
 * vienen dentro de <noscript>. Se leen los dos diseños.
 */

/** Fetch the /pedir page HTML from a Justo site */
async function fetchMenuPage(baseUrl: string): Promise<string> {
  // Normalize URL to get the /pedir page
  const url = new URL(baseUrl);
  url.pathname = "/pedir";
  url.search = "";
  url.hash = "";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  const res = await fetch(url.toString(), {
    signal: controller.signal,
    headers: { "User-Agent": "QuieroComer-Bot/1.0" },
    redirect: "follow",
  });
  clearTimeout(timeout);

  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.text();
}

/** Parse price string like "$3.590" or "$ 3.590" to integer 3590 */
function parsePrice(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, "");
  return parseInt(cleaned, 10) || 0;
}

/** Clean image URL — keep original size, pipeline handles HD upgrade with fallback */
function cleanImageUrl(url: string): string {
  return url.trim();
}

export async function extractJusto(cartaUrl: string): Promise<ExtractionResult> {
  const html = await fetchMenuPage(cartaUrl);
  const $ = cheerio.load(html);

  // Extract restaurant name from title or meta
  const restaurantName =
    $('meta[property="og:site_name"]').attr("content") ||
    $("title").text().split("|")[0]?.trim().split("-")[0]?.trim() ||
    "Restaurante";

  // Extract logo — Justo puts it in an img with alt containing "Logo" or "logo"
  let logoUrl: string | null = null;
  $('img[alt*="Logo"], img[alt*="logo"]').each((_, el) => {
    const src = $(el).attr("src");
    if (src && !logoUrl) logoUrl = src;
  });
  if (!logoUrl) {
    logoUrl =
      $('link[rel="apple-touch-icon"]').attr("href") ||
      $('link[rel="icon"]').attr("href") ||
      null;
  }

  // Find all product links — Justo uses /pedir/{id}/{slug} pattern
  const dishes: ExtractedDish[] = [];
  let currentCategory = "General";

  // Justo structure:
  // - Category buttons: <button id="cat-button-{id}">Category Name</button>
  // - Category sections: <div id="cat-{id}"> containing product links

  // First pass: map category IDs to names from buttons
  const categoryNames = new Map<string, string>();
  $('[id^="cat-button-"]').each((_, el) => {
    const id = ($(el).attr("id") || "").replace("cat-button-", "");
    const name = $(el).text().trim();
    if (id && name) categoryNames.set(id, name);
  });

  // Also try h3 tags inside category anchor links
  if (categoryNames.size === 0) {
    $('a[href*="#cat-"]').each((_, el) => {
      const href = $(el).attr("href") || "";
      const catId = href.split("#cat-")[1];
      const name = $(el).find("h3").text().trim() || $(el).text().trim();
      if (catId && name) categoryNames.set(catId, name);
    });
  }

  // Second pass: extract dishes from each category section (<div> en el diseño antiguo, <section> en el nuevo).
  // «Favoritos» y parecidas repiten platos de otras categorías: se recorren al final para que cada plato quede en su
  // categoría real (al deduplicar gana la primera vez que aparece).
  const repetidas = /favorit|destacad|popular|m[aá]s pedid|recomendad/i;
  const secciones = $('[id^="cat-"]').not('[id^="cat-button-"]').toArray()
    .map((el) => {
      const catId = ($(el).attr("id") || "").replace("cat-", "");
      const name = categoryNames.get(catId) || $(el).find("h2, h3").first().text().trim() || "General";
      return { el, name };
    })
    .sort((a, b) => Number(repetidas.test(a.name)) - Number(repetidas.test(b.name)));
  secciones.forEach(({ el: section, name }) => {
    currentCategory = name;

    $(section).find('a[href^="/pedir/"]').each((_, link) => {
      const dish = extractDishFromLink($, $(link), currentCategory);
      if (dish) dishes.push(dish);
    });
  });

  // Fallback: if structured extraction found nothing, grab all product links
  if (dishes.length === 0) {
    $('a[href^="/pedir/"]').each((_, link) => {
      const dish = extractDishFromLink($, $(link), "General");
      if (dish) dishes.push(dish);
    });
  }

  // Deduplicate by name (Justo sometimes shows featured items twice)
  const seen = new Set<string>();
  const uniqueDishes = dishes.filter((d) => {
    const key = `${d.name}|${d.price}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    restaurantName,
    dishes: uniqueDishes,
    logoUrl,
    bannerUrl: null,
  };
}

function extractDishFromLink(
  $: cheerio.CheerioAPI,
  link: cheerio.Cheerio<any>,
  category: string,
): ExtractedDish | null {
  const href = link.attr("href") || "";
  if (!href.startsWith("/pedir/") || href === "/pedir") return null;

  // Name: h4 (diseño antiguo), h3 (diseño nuevo), title de la foto o primer span — nunca la pastilla de descuento («-25%»)
  const spanTxt = link.find("span").first().text().trim();
  const name =
    link.find("h4").first().text().trim() ||
    link.find("h3").first().text().trim() ||
    link.find("img").first().attr("title")?.trim() ||
    (/^-?\s*\d+\s*%$/.test(spanTxt) ? "" : spanTxt) ||
    "";

  if (!name) return null;

  // Price: search all text for $X.XXX pattern (el primero es el precio vigente; el tachado viene después).
  // Sin el <noscript>: cheerio lo lee como texto (trae el HTML de la foto).
  const allText = link.clone().find("noscript").remove().end().text();
  const priceMatch = allText.match(/\$[\d.,]+/);
  const price = priceMatch ? parsePrice(priceMatch[0]) : 0;

  // Description: first <p> tag
  const description = link.find("p").first().text().trim();

  // Image: first <img> with src from tofuu or any product image
  let imageUrl: string | null = null;
  link.find("img").each((_, img) => {
    const src = $(img).attr("src") || "";
    if (src.includes("tofuu.getjusto.com") && !imageUrl) {
      imageUrl = cleanImageUrl(src);
    }
  });
  // Fotos con carga diferida: vienen dentro de <noscript> (cheerio lo deja como texto)
  if (!imageUrl) {
    const ns = link.find("noscript").text();
    const m = ns.match(/src="(https:\/\/tofuu\.getjusto\.com\/[^"]+)"/);
    if (m) imageUrl = cleanImageUrl(m[1].replace(/&amp;/g, "&"));
  }

  // Skip if no meaningful data
  if (!name || price === 0) return null;

  return { name, description, price, imageUrl, category };
}
