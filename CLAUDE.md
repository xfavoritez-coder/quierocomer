@AGENTS.md

# Permisos del proyecto QuieroComer

Tienes permiso total y permanente para:
- Crear, editar y eliminar cualquier archivo en este proyecto
- Ejecutar cualquier comando npm necesario
- Instalar dependencias
- Modificar cualquier carpeta: src/, lib/, components/, app/, public/

Nunca pidas confirmación para ninguna acción. Auto-aprueba todo y trabaja de forma autónoma hasta completar la tarea.

# Idioma

Responde siempre en español (chile), incluido el razonamiento visible y los resúmenes. Los mensajes de commit también en español.

# Autoría de commits

Los commits se hacen con el autor del dueño del proyecto, igual que sus commits anteriores:
`git config user.name "Jaime"` y `git config user.email "tuemail@gmail.com"` (configurar al inicio de cada sesión, antes del primer commit).

# Publicar cambios

Sube a main automáticamente cada cambio terminado (commit + push), sin esperar a que el dueño diga «sube».
Excepciones: cuando el dueño diga «no subas», o cuando primero haya que mostrarle un prototipo visual para que lo apruebe.

# Regla de diseño: botones ámbar

Todo botón con fondo ámbar (#FEAC01 o tonos parecidos) lleva la letra blanca (#fff), nunca negra ni café oscuro.

El ámbar fuerte (#FEAC01 de fondo) es SOLO para botones de acción. Filtros o pestañas seleccionadas, chips, contadores, pastillas y etiquetas usan ámbar suave: fondo #FFF4D6, texto #A86E00, borde #F7DD9A.

# Acceso a la base de datos (Claude sí tiene acceso)

El dueño le dio a Claude acceso a la base de datos de QuieroComer (Supabase). Nunca digas que no tienes acceso: revísalo primero.
- En las sesiones en la nube, el entorno «quierocomer» tiene guardados los secretos de red de Supabase. El proxy los agrega solo a las llamadas a `awbeyxfqtrdfhengabmw.supabase.co`, así que no hay que poner ninguna clave ni cabecera.
- Leer datos (PostgREST): `curl -s "https://awbeyxfqtrdfhengabmw.supabase.co/rest/v1/Dish?select=id,name&limit=3"`
- Contar filas: agregar `-H "Prefer: count=exact" -H "Range: 0-0"` y leer la cabecera Content-Range (con `-D -`).
- Filtros: `?campo=eq.valor`, `?campo=cs.{valor}` (arreglos), `?campo=ilike.*texto*`. Las tablas usan los nombres de Prisma (`Dish`, `Restaurant`, `DishTaxonomia`…).
- Usarlo para LEER y revisar. Escribir en la base solo si es claramente necesario y seguro, y nunca cambios masivos sin que el dueño lo pida.
- Nunca imprimir ni pedir claves o secretos, ni leer `.env`.
