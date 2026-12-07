# Integración Fudo — qué falta (handoff)

Estado al **6-dic-2026**. La integración de inserción de pedidos del ecommerce al POS **Fudo** (Integrations API, `https://dev.fu.do/integrations-api`) está **funcionalmente completa en código** y pusheada a `main`. Es **inerte** hasta que un local se configure con `ecommerceConfig.pos.provider = "fudo"`.

## ✅ Ya hecho
- **Cliente API** (`src/lib/ecommerce/fudo.ts`): auth OAuth (token Bearer 24 h cacheado), `sendOrderToFudo` (POST /orders con doble header), `fetchFudoProducts/Categories`, `verifyFudoSignature` (HMAC webhooks).
- **Dispatch** (`src/lib/ecommerce/pos.ts`): `dispatchOrderToPos` rutea por `provider`; valida el código por línea; candado atómico anti-duplicado.
- **Código producto POS externo**: se reutiliza el MISMO campo de Toteat (`Dish.toteatProductId`) para ambos POS; Fudo lo interpreta como id numérico. Relabel en `/panel/ecommerce/carta`.
- **UI de admin** (`/admin/locales` → "POS destino"): selector con opción Fudo + campos (Client ID, Client Secret, token de integrador, id medio de pago). Secretos cifrados en reposo.
- **Webhook** (`/api/pos/fudo/webhook`): verifica firma y aplica el estado al pedido (preparando → listo → en camino → entregado, o cancelado), con push al cliente. Monotónico. Lookup por id de Fudo o por nuestro id único.

## ⏳ Falta para PRODUCCIÓN (bloqueante, trámite externo)
> **Estado:** correo a soporte@fu.do **ENVIADO el 6-dic-2026**, esperando respuesta con el token de integrador y los pasos de alta partner.

1. **Token de partner / integrador real de Fudo.** Escribir a **soporte@fu.do** para:
   - Que nos den de alta como integración partner y nos emitan el **`Fudo-Integrator-Token`** (va en el env `FUDO_INTEGRATOR_TOKEN` o por local).
   - Confirmar acceso a la Integrations API. Según su doc, el alta puede tardar **hasta ~1 mes** y **requiere el módulo Delivery** activo en la cuenta.
2. **Dar de alta la "Aplicación externa"** en cada local (Fudo: Administración → Aplicaciones externas) para obtener `clientId` + `clientSecret`, y cargarlos en `/admin/locales`.
3. **Configurar los webhooks** en Fudo (Administración → Aplicaciones externas → editar → eventos) apuntando a `https://quierocomer.com/api/pos/fudo/webhook` para ORDER-CONFIRMED / READY-TO-DELIVER / DELIVERY-SENT / CLOSED / REJECTED.
4. **Mapear los códigos** de producto: llenar el "código producto POS externo" (= id numérico de Fudo, de `GET /products`) en cada plato de la carta. Sin esto el dispatch falla con "Sin código producto POS externo".
5. **Prueba E2E** en sandbox/producción con un local real.

## 💡 Opcionales (mejoras, no bloqueantes)
- **Reembolso automático** al recibir `ORDER-REJECTED` de un pedido pagado online (hoy solo se marca CANCELLED y el local reembolsa a mano).
- **Catálogo de Fudo en el editor de carta**: hoy muestra nombres/precios solo para locales Toteat; agregar un fetch del catálogo Fudo para validar nombres al asignar el código.
- **Status de Fudo en el panel** `/api/panel/integraciones` (hoy solo contempla Toteat).
- **Subitems reales de modificadores** en Fudo (necesita mapear `productGroupId`; hoy los modificadores van en el comentario de la línea).
- **ID del medio de pago** (`paymentMethodId`): mapear el id del medio en Fudo para reportar el pago en el pedido.

## Archivos clave
- `src/lib/ecommerce/fudo.ts` — cliente + webhook handler + `applyFudoWebhookEvent`
- `src/lib/ecommerce/pos.ts` — dispatch por proveedor
- `src/lib/ecommerce/config.ts` / `configSecrets.ts` — `FudoPosCreds` + cifrado
- `src/app/api/pos/fudo/webhook/route.ts` — endpoint del webhook
- `src/app/(main)/admin/locales/page.tsx` — UI de config
- `src/app/(panel)/panel/ecommerce/carta/page.tsx` — asignación del código POS externo
