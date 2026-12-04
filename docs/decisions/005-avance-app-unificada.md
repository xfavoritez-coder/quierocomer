# 005 · Avance de la construcción de la app unificada

Registro de lo construido a partir del plan `004-app-unificada.md`. Todo vive en la rama
`claude/relaxed-curie-nzm31u`. **Nada de esto está en producción** hasta que el dueño lo revise y se
publique.

## Cómo probarlo

1. Publicar la rama en un entorno de prueba (o en producción, ver «Antes de publicar»).
2. Entrar al panel y abrir **`/panel?diseno=nuevo`**. Eso enciende el diseño nuevo **solo en ese navegador**
   (cookie `qc_ui=v2`).
3. Para volver: **`/panel?diseno=anterior`**, o en el menú del usuario (abajo a la izquierda), «Volver al
   diseño anterior».
4. El login nuevo está en **`/entrar`**. Funciona con las mismas cuentas.

Sin el interruptor, todos siguen viendo exactamente el panel de hoy.

## Antes de publicar (obligatorio)

Correr en Supabase (SQL Editor) **las migraciones en orden**. Solo agregan columnas o tablas; no borran ni
cambian nada de lo que existe:

| Archivo | Qué agrega |
|---|---|
| `prisma/migrations/app_unificada_01_proveedor_entrega.sql` | `Proveedor.diasEntrega`, `Proveedor.horaLimite` |
| `prisma/migrations/app_unificada_02_bodega_config.sql` | `Bodega.conteoCiego`, `Bodega.recordatorioConteo`, `Bodega.avisoMinimo` |

⚠️ **Si se publica el código sin correr estas migraciones, se caen las pantallas de Proveedores y Configuración de Inventario (las viejas y las
nuevas)**, porque las APIs ya leen esas columnas.

## Lo construido

| Paso del 004 | Estado | Dónde |
|---|---|---|
| Menú lateral nuevo (agrupado como el prototipo, planes y permisos de siempre, buscador Ctrl K, celular) | ✅ | `src/components/admin/layouts/AdminLayoutV2.tsx` |
| Interruptor del diseño nuevo | ✅ | `src/lib/admin/uiVersion.ts`, `src/components/v2/pick.tsx` |
| Kit de piezas del diseño (encabezado, cajas, filas, indicadores, panel lateral, interruptor, campos) | ✅ | `src/components/v2/ui.tsx` |
| Login `/entrar` (correo y contraseña, recuperar, panel ámbar) | ✅ | `src/app/entrar/` |
| Inventario › Proveedores | ✅ | `src/components/v2/inventario/Proveedores.tsx` |
| Inventario › Configuración | ✅ | `src/components/v2/inventario/Configuracion.tsx` |

Capturas: `docs/diseno/capturas/app/`.

## Decisiones tomadas al construir (revisables)

- **La app queda en `/panel`** (no en la raíz ni en `/app`). Ver «Revisión final» del 004.
- **`/panel/login` no redirige todavía a `/entrar`.** Se activa el día del lanzamiento, para que hoy nadie vea un login distinto.
- **Términos y Privacidad** no aparecen en el pie de `/entrar`: hoy no existen esas páginas. Se agregan cuando existan.
- **El WhatsApp del proveedor se guarda en el campo `telefono` que ya existe**, en vez de crear una columna nueva.
- **Las pantallas que todavía no están migradas** se ven dentro del menú nuevo con su diseño actual. Así el menú nuevo se puede usar desde ya.
