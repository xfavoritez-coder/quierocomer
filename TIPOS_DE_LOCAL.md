# Tipos de local en QuieroComer

Modelo de referencia de cómo un local usa QuieroComer según su **POS** y su **Tienda online (ecommerce)**. Conteos a **6-dic-2026** (prod).

> **Idea clave:** los "tipos" son **combinaciones canónicas** de unos pocos interruptores independientes (ver [Ejes](#ejes-independientes)). Un local real puede mezclar ejes, así que el tipo es una etiqueta conceptual, no un campo en la base de datos.

---

## Los 3 tipos canónicos

### Tipo 1 — Full (POS + Tienda online, todo nativo)
El local opera **todo dentro de QuieroComer**: toma pedidos, cobra, cuadra caja y maneja mesas en el POS nativo, y además vende por la Tienda online. Los pedidos de ecommerce/tomador se espejan al tablero del Centro de pedidos.

- `posEnabled = true` (pilar POS / board)
- `posRegisterEnabled = true` o sin definir (POS operativo completo: mesas + arqueo de caja + cobros)
- `pos.provider = none` (sin POS externo)
- Tienda online activa
- `effectivePosMode = false` → el board se alimenta de los pedidos de QuieroComer (`mirrorOnlineOrderToCentro`)

**Hoy: 358 locales.** Ej: Sushi Yabai, Banzai Bowls, Raíz Cocina Vegana.

### Tipo 2 — "Hand Roll" (ecommerce + POS externo con pseudo-POS)
El local usa un **POS externo (Toteat)** como caja/fiscal, pero QuieroComer **trae los pedidos de Toteat de vuelta** (ingest por webhook) y los procesa en un **pseudo-POS** (el tablero del Centro de pedidos). El POS nativo queda como **tablero**: sin mesas, sin arqueo y sin cobros, porque todo eso lo hace Toteat.

- `posEnabled = true` (board = pseudo-POS)
- `posRegisterEnabled = false` (**solo tablero**: delega caja/cobro/fiscal a Toteat)
- `toteatWebhookSecret` presente (**ingest**: Toteat → board)
- `pos.provider = toteat` (**dispatch**: pedidos de ecommerce → Toteat)
- `posSendToToteat = true` (híbrido: los pedidos tomados en el POS nativo también se comandan a Toteat)
- `effectivePosMode = true`

**Hoy: 1 local "puro" (Hand Roll).** `cmo22e53z0000l404vsw2cksk`.

### Tipo 3 — Solo ecommerce + POS externo (dispatch puro)
El local **solo** usa la Tienda online de QuieroComer. Los pedidos de ecommerce se **envían** a su POS externo (Toteat o **Fudo**) y ahí se preparan y cobran. No hay tablero ni pseudo-POS en QuieroComer; el estado del pedido vuelve por **webhook** y actualiza el seguimiento que ve el cliente (`OnlineOrder`).

- `posEnabled = false` (sin board)
- `pos.provider = toteat | fudo` (solo dispatch)
- sin ingest, sin pseudo-POS
- `effectivePosMode = true`

**Hoy: 0 locales.** Es exactamente lo que habilita la [integración Fudo](FUDO_PENDIENTE.md) (`posEnabled=false` + `pos.provider=fudo` + webhook `/api/pos/fudo/webhook` → estado al `OnlineOrder`).

---

## Ejes independientes

Lo que de verdad define a un local son estos interruptores (en `Restaurant` y `centroPedidosConfig` / `ecommerceConfig`). Los tipos de arriba son combinaciones de estos:

| Eje | Flag | Dónde |
|---|---|---|
| Board / pseudo-POS | `posEnabled` | `Restaurant.posEnabled` |
| **Register operativo** (mesas + caja + cobros) | `posRegisterEnabled` | `centroPedidosConfig` · unifica los 3 flags legacy (`posTablesEnabled`/`posCashEnabled`/`posChargesEnabled`) vía `posFeatures()` |
| Dispatch ecommerce → POS externo | `pos.provider` (`toteat`\|`fudo`) | `ecommerceConfig.pos` |
| Ingest POS externo → board | `toteatWebhookSecret` | `Restaurant.toteatWebhookSecret` (webhook `/api/ecommerce/toteat/webhook`) |
| Híbrido nativo → Toteat | `posSendToToteat` | `centroPedidosConfig` |
| Tienda online | ecommerce activo | `Restaurant.ecommerceEnabled` |

Helpers: `posFeatures(centro)` y `posRegisterOn(centro)` en `src/lib/ecommerce/config.ts`; `effectivePosMode(centro, ecommerce)` decide si el board se alimenta del POS externo (true) o de los pedidos de QuieroComer (false).

### Casos que mezclan ejes (no encajan 100% en un tipo)
Es válido y existe hoy. Ejemplos:
- **Haruna**: `posRegisterEnabled=true` (POS full) **+** `pos.provider=toteat` → Tipo 1 que además despacha su ecommerce a Toteat.
- **Kojo Sushi**: `posRegisterEnabled=true` (POS full) **+** ingest de Toteat → Tipo 1 con una capa de ingest encima.

Por eso el "tipo" es una etiqueta de referencia; la verdad operativa son los ejes.

---

## Resumen de conteos (6-dic-2026)
- Tipo 1 (full): **358**
- Tipo 2 (Hand Roll, solo-tablero + Toteat): **1**
- Tipo 3 (ecommerce + POS externo, sin board): **0** (lo habilita Fudo)
- No operativos (leads/fichas incompletas): ~465 + 10 showcase
- **0 locales con Tienda online activa y sin ningún POS** → todo local operativo es tipo 1 o 2.
