# Taxonomía QuieroComer

La taxonomía es el motor de QuieroComer: es lo que la plataforma «sabe» de cada plato. Con ella decidimos qué
mostrarle a cada persona, a qué hora y en qué orden. La idea es que sea cada vez más completa y más certera, como una
IA gastronómica propia.

Este documento explica cómo funciona hoy y cómo mejorarla.

## 1. Qué sabemos de cada plato (las dimensiones)

| Dimensión | Qué dice | Ejemplos | De dónde sale |
|---|---|---|---|
| Tipo | Qué es el plato | sushi, pizza, hamburguesa, café, torta | IA |
| Cocina | De qué cocina viene | japonesa, peruana, chilena, italiana | IA |
| Momento | A qué hora del día se come | desayuno, almuerzo, once, cena, snack | IA (+ sección de la carta) |
| Ingredientes | Lo que lleva | salmón, palta, pollo, queso | IA |
| Sabor | Cómo es | dulce, salado, picante, frito, grillado, asado | IA |
| Estilo | Qué tipo de comida es | comida rápida, saludable | IA |
| Dieta | Para quién sirve | vegano, vegetariano, omnívoro | IA |
| Picante | Si pica | sí / no | IA (sabor) + lo que marca el local (Dish.isSpicy) |
| Sin gluten | Apto celíacos | sí / no | Lo que marca el local (Dish.isGlutenFree) |

Las listas exactas de valores válidos están en `src/lib/taxonomy-classify.ts` (`VALID_DISH_TYPES`, `VALID_CUISINES`,
`VALID_MEAL_SLOTS`, `VALID_INGREDIENTS`, `VALID_FLAVORS`, `VALID_ESTILOS`). La IA solo puede usar esos valores: lo que
invente fuera de la lista se descarta.

## 2. Los momentos del día (versión 2, dic 2026)

«Desayuno» no es «cualquier cosa que se pueda comer en la mañana». Es lo que una persona en Chile **pide** a esa hora.
Definiciones:

- **Desayuno**: café y bebidas calientes, jugos, batidos, tostadas, pan con palta/huevo/jamón y queso, huevos,
  croissant, medialunas, avena, granola, yogur, fruta, açaí, panqueques, waffles, bagels, brunch.
  **No** es desayuno: helados, postres de restaurante (tiramisú, cannoli, cheesecake), pizza, sushi, hamburguesas,
  pastas, carnes, pan de ajo, focaccia, agregados o extras, alcohol.
- **Once** (la merienda chilena, 17 a 20 h): café y té, sándwiches (ave palta, barros luco, churrasco), tostadas,
  empanadas, kuchen, queques, tortas, pasteles, alfajores, galletas, sopaipillas.
- **Almuerzo y cena**: platos de fondo y comida principal. Casi todo plato principal es [almuerzo, cena].
- **Snack**: para picar a cualquier hora: papas fritas, tablas, entradas, postres, helados, bebidas.

Un plato puede tener varios momentos (un waffle es desayuno, once y snack). Ante la duda, la IA **no** pone desayuno
ni once: es mejor mostrar menos platos en «Dónde tomar desayuno» que mostrar sushi.

**La sección de la carta es una señal fuerte.** Si el local tiene una sección «Desayunos» o «Brunch», sus platos son
de desayuno; si tiene «Once», son de once. La IA recibe el nombre de la sección junto a cada plato.

## 3. Cómo se etiqueta (la IA)

- Clasificador: `src/lib/taxonomy-classify.ts` (`classifyDishes`). Manda los platos de a 30, del mismo local, con
  nombre, descripción y sección de la carta, y la IA devuelve todas las dimensiones de una vez. Las reglas (qué es un
  combo, qué es una mechada, qué es desayuno…) están escritas en el texto que se le manda a la IA (`buildPrompt`).
- Barrido de /demo: `src/lib/taxonomia/barrido.ts`. Recorre los platos que se ven en /demo, etiqueta los nuevos o los
  que cambiaron y guarda el resultado.
- **Platos nuevos (la regla para el futuro)**: el cron `/api/cron/etiquetar-platos` corre cada 15 minutos. Cuando un
  local sube o cambia un plato, el barrido lo detecta (compara una «huella» del nombre, descripción, sección y local)
  y lo etiqueta solo. No hay que hacer nada a mano.
- Las cartas que se suben por el importador también pasan por el mismo clasificador (`src/lib/extractors/pipeline.ts`).

## 4. Dónde se guarda

- Tabla `DishTaxonomia` (creada con SQL, sin tocar el schema de Prisma): una fila por plato con `datos` (todas las
  dimensiones en JSON), el `estado` (ok / error), los intentos, la huella y la fecha. Desde la versión 2, `datos.v`
  dice con qué versión se etiquetó.
- Columnas del plato `Dish.txDishType`, `txCuisine`, `txMealSlot`, `txIngredient`, `txEstilo`: copia de lo mismo, para
  el resto de la plataforma (feed, carta, admin).
- El panel de admin muestra el avance en `/api/admin/etiquetado`.

## 5. Cómo la usa /demo

`src/lib/marketplace/demo.ts` (`etiquetar`) pasa a cada plato de /demo dos campos cortos:
- `tg`: tipo, cocina, «picante», «dulce», dieta y «sin gluten», separados por «|».
- `mo`: los momentos en letras (d desayuno, a almuerzo, o once, c cena, s snack). Solo para platos de la versión 2.

En `src/components/marketplace/MarketplaceDemo.tsx`:
- **Mis gustos**: la persona elige qué le gusta (sushi, pizza…) y su dieta. El muro muestra solo lo de sus gustos y
  sube lo que calza con su dieta (vegano, vegetariano, celíaco).
- **Ideas para desayunar / almorzar / once / cenar**: según la hora de Chile. Si el plato tiene `mo`, manda la
  taxonomía (solo entran platos de ese momento). Si todavía no lo tiene, se usan las reglas antiguas por palabras.
- **Dónde tomar desayuno / once, dónde almorzar / cenar**: se cuenta por local cuántos platos son de ese momento. Para
  desayuno y once el local necesita al menos 3 platos del momento, un cuarto de su carta, y pocos platos de fondo. La
  foto de la tarjeta es un plato del local que calza con el momento (no la portada).
- **Aprende de la persona**: lo que abre, agrega al carro y pide. Si come mucho dulce, lo dulce sube (también en el
  desayuno: waffles y panqueques antes que huevos); si casi no come dulce, baja. Lo mismo con el picante. Se guarda en
  su perfil de gustos.
- **El muro** también premia lo que calza con la hora (café en la mañana, sushi en la noche) usando el momento del plato.

## 6. Versiones

| Versión | Fecha | Qué cambió |
|---|---|---|
| 1 | dic 2026 | Primer barrido de /demo con todas las dimensiones. |
| 2 | dic 2026 | Se agrega «once». Desayuno estricto (fuera helados, postres de restaurante, pan de ajo, extras). La sección de la carta como señal fuerte. Café y té también en once. |

Para sacar una versión nueva:
1. Mejorar las reglas en `buildPrompt` (`src/lib/taxonomy-classify.ts`). Si se agrega un valor nuevo, sumarlo a la
   lista `VALID_…` correspondiente (solo agregar, no borrar valores que ya se usan).
2. Subir `VERSION` en `src/lib/taxonomia/barrido.ts`. Eso cambia la huella de todos los platos y el cron los vuelve a
   etiquetar solo (unos 180 platos cada 15 minutos).
3. Si /demo usa un dato nuevo, leerlo en `etiquetar()` de `demo.ts` y subir la llave del caché (`mk-demo-vN`).
4. Anotar la versión en la tabla de arriba.

## 7. Cómo revisar la calidad

Con acceso de lectura a la base (ver CLAUDE.md), por ejemplo:
- Platos de desayuno: `DishTaxonomia?select=dishId,datos&datos->momento=cs.["desayuno"]`
- Contar platos con un momento en todo QuieroComer: `Dish?select=id&txMealSlot=cs.{once}` con `Prefer: count=exact`.

Señales de que algo anda mal: sushi, pizza o hamburguesas en desayuno; helados en desayuno; un local de sushi en
«Dónde tomar desayuno». Si pasa, se corrige la regla en `buildPrompt`, se sube la versión y se anota aquí.

## 8. Ideas para hacerla más potente

- Corregir a mano: que el dueño o el admin pueda cambiar el momento de un plato y que esa corrección se respete.
- Aprender de los pedidos reales: a qué hora se pide cada plato de verdad, y ajustar el momento con eso.
- Más dimensiones: porción (individual / para compartir), temperatura (frío / caliente), ocasión (celebración, algo
  rápido), precio relativo dentro de su tipo.
- Que el gusto de cada persona se entrene por momento: puede que alguien quiera dulce en la once pero salado en el
  desayuno.
