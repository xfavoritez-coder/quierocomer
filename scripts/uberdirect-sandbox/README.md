# Uber Direct — autotest de sandbox (certificación)

Corre la **Certification Checklist** de Uber Direct contra el sandbox, usando las
credenciales de prueba. No toca la base de datos ni producción: son llamadas
directas a la API de Uber (`https://api.uber.com/v1`, OAuth en `login.uber.com`).

Es el "self-test" del paso de certificación: Uber usa la misma checklist cuando
certifica. Integración: `RESTAURANT` · `CL` · ticket **EUD-73823**.

## Credenciales (sandbox)

Las encuentras en el [dashboard de Uber Direct](https://direct.uber.com/) →
pestaña **Developer**. Crea un archivo `.env.uberdirect` en la raíz del repo (NO se
commitea):

```
UBER_DIRECT_CUSTOMER_ID=649c9a3a-21bf-4335-81d8-7b2e4ac12ed0
UBER_DIRECT_CLIENT_ID=ob4jMHx0iHzioF1giRdW6AVy0TJB9-bt
UBER_DIRECT_CLIENT_SECRET=...   # ← del dashboard (Developer), es el secreto
```

> El Customer ID y el Client ID vienen en el correo de bienvenida. El **Client
> Secret** solo está en el dashboard.

## Uso

```bash
node --env-file=.env.uberdirect scripts/uberdirect-sandbox/sandbox.mjs cert
```

`cert` corre toda la batería e imprime un resumen PASS/FAIL por caso. Comandos
sueltos para repetir uno:

| Comando | Caso(s) de la checklist |
|---|---|
| `token` | 1 — OAuth (token único, reutilizado) |
| `quote` | 2–7 — Quote con direcciones estructuradas + lat/long |
| `create` | 8–24 — Create Delivery con todos los campos (idempotency, deliverable/undeliverable action, precio por ítem, notas, external_id/store_id, manifest_reference, verificación con foto en pickup y dropoff) |
| `discard` | 11 — `undeliverable_action = discard` |
| `no-courier` | 12 — sin RoboCourier (no courier available) |
| `robo` | 25 — happy path con RoboCourier (sigue el ciclo completo) |
| `robo-unhappy` | 26 — unhappy path (`cannot_access_customer_location`) |
| `get <id>` | 29 — Get Delivery |
| `cancel <id>` | 30 — Cancel Active Delivery |

Ejemplo suelto:

```bash
node --env-file=.env.uberdirect scripts/uberdirect-sandbox/sandbox.mjs robo
```

## Webhooks (casos 27–28)

El script no recibe webhooks (corre en tu máquina). Los webhooks de **delivery
status** y **courier update** se validan con la URL configurada en el dashboard de
Uber Direct apuntando al endpoint ya desplegado:

```
https://quierocomer.com/api/ecommerce/uber/webhook
```

Durante `robo` / `robo-unhappy`, Uber dispara esos webhooks. Confirma la recepción
en los logs del servidor o viendo que el pedido cambie de estado.

## Notas

- **No generar un token por request.** El script pide el token una vez y lo reusa
  (Uber lo exige; el código de producción también lo cachea ahora).
- **Precios por ítem:** se mandan como precio **unitario** en CLP (sin ×100); la
  suma de `precio × cantidad` cuadra con `manifest_total_value`.
- **undeliverable_action por defecto = `return`** (devolver al local), según lo
  acordado. En el caso 11 se prueba `discard` explícitamente.
- Las direcciones de prueba son de Santiago (Providencia → Las Condes). Si Uber
  responde "undeliverable area" en sandbox, ajústalas en `sandbox.mjs`.
