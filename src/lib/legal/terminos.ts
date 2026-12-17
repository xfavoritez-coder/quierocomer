// Términos y condiciones del servicio y política de privacidad de QuieroComer (dueño, dic 2026 · «alta oficial»).
// Borrador escrito en lenguaje simple: CONFIRMAR LA REDACCIÓN CON UN ABOGADO antes de darlo por definitivo.
// Si se cambia algo de fondo, subir TERMINOS_VERSION: el panel le vuelve a pedir la aceptación a cada local y en la
// tabla TermsAcceptance queda qué versión aceptó cada uno, cuándo, desde dónde y quién.
// Archivo sin dependencias del servidor: lo usan las páginas públicas, el panel y las APIs de alta.

export const TERMINOS_VERSION = "2026-12-17";
export const TERMINOS_FECHA = "17 de diciembre de 2026";
export const CONTACTO_LEGAL = "hola@quierocomer.com";

export type SeccionLegal = { t: string; p: string[] };

export const TERMINOS: SeccionLegal[] = [
  { t: "1. Qué es esto", p: [
    "Estos términos regulan el uso de QuieroComer, el software para restaurantes que incluye la carta digital, la tienda online, el punto de venta y los demás módulos que se contraten. Al crear tu cuenta o al aceptarlos en tu panel, aceptas estos términos a nombre del local o de la empresa que representas, y declaras que tienes facultades para hacerlo.",
    "En este texto, «QuieroComer» o «nosotros» es el proveedor del software; «el local» o «tú» es el restaurante o negocio que lo usa; y «tus clientes» son las personas que piden o compran en tu local a través de QuieroComer.",
  ] },
  { t: "2. El servicio", p: [
    "Te damos acceso a un panel en internet para administrar tu carta, recibir pedidos, cobrar, comunicarte con tus clientes y revisar tus ventas, según los módulos que tengas activos. Las funciones disponibles de cada módulo son las que se ven en el panel en cada momento; podemos mejorarlas, cambiarlas o reemplazarlas, cuidando que no pierdas lo esencial de lo que contrataste.",
    "Algunas funciones dependen de servicios de terceros (pasarelas de pago, empresas de reparto, mapas, correo, WhatsApp, sistemas de caja e integraciones). Su funcionamiento y sus condiciones dependen de esos terceros.",
  ] },
  { t: "3. Tu cuenta", p: [
    "Los datos que entregas al registrarte deben ser reales y estar al día. Eres responsable de cuidar tus contraseñas y de lo que hagan los usuarios que invites a tu panel (garzones, cocina, caja, administradores). Si crees que alguien entró a tu cuenta sin permiso, avísanos de inmediato.",
    "Si un vendedor de QuieroComer te ayudó a crear la cuenta, igual debes revisar y aceptar estos términos la primera vez que entres a tu panel.",
  ] },
  { t: "4. Prueba gratis, planes y pagos", p: [
    "Los módulos pagados pueden probarse gratis durante 7 días, sin tarjeta. Al terminar la prueba, el módulo sigue activo solo si lo contratas.",
    "Los precios vigentes están en quierocomer.com/precios, son mensuales, en pesos chilenos y más IVA, y se pagan por adelantado. No hay permanencia: puedes dar de baja un módulo cuando quieras desde Mi suscripción y seguirá activo hasta el final del período pagado. No devolvemos períodos ya iniciados, salvo que la ley lo exija.",
    "Si cambiamos un precio, te avisaremos con al menos 30 días de anticipación; el cambio corre desde tu siguiente período. Si un pago no se realiza, podemos pausar los módulos pagados hasta que se regularice; tus datos no se borran por eso.",
  ] },
  { t: "5. Los pedidos y ventas de tu local", p: [
    "QuieroComer es una herramienta tecnológica: el vendedor frente a tus clientes es siempre el local. Tú defines tus productos, precios, horarios, zonas de reparto, promociones y cupones, y eres responsable de ellos: de la calidad e inocuidad de los alimentos, de informar alérgenos e ingredientes, de cumplir lo ofrecido, de emitir boletas o facturas y de tus obligaciones tributarias y sanitarias.",
    "Los pagos en línea de tus clientes los procesa la pasarela que tú conectes (por ejemplo Webpay, Mercado Pago o Flow), con sus propias condiciones y comisiones. QuieroComer no cobra comisión por pedido en la tienda online, salvo que un plan diga expresamente otra cosa. Los reclamos de tus clientes sobre un pedido los atiende el local; te ayudaremos con la información que tengamos en el sistema.",
  ] },
  { t: "6. Tu contenido", p: [
    "Tu carta, fotos, logo, textos y marcas siguen siendo tuyos. Nos das permiso para guardarlos, adaptarlos (por ejemplo, ajustar el tamaño de una foto o traducir un texto) y mostrarlos dentro del servicio, incluidas las páginas públicas de tu local y los espacios de QuieroComer donde aparecen los locales que lo usan. Puedes pedirnos que dejemos de mostrar tu local en esos espacios cuando quieras.",
    "Declaras que tienes derecho a usar lo que subes y que no infringe derechos de otros. Si nos ayudas a cargar tu carta desde otra página o una foto, revisa que el resultado esté correcto antes de publicarlo.",
  ] },
  { t: "7. Datos de tus clientes", p: [
    "Los datos que tus clientes entregan al pedir, reservar o sumarse a tu programa de fidelidad los usas tú para atenderlos; QuieroComer los trata por tu encargo para prestarte el servicio, conforme a la ley chilena de protección de datos personales. No vendemos esos datos ni los usamos para ofrecerles productos de otros locales.",
    "Si envías campañas por correo o WhatsApp, hazlo solo a personas que aceptaron recibirlas. Cada correo incluye la opción de darse de baja y el sistema la respeta. Cuando una persona pida ver, corregir o borrar sus datos, te ayudaremos a cumplirlo. Más detalle en nuestra Política de privacidad.",
  ] },
  { t: "8. Uso correcto", p: [
    "No está permitido usar QuieroComer para vender productos ilegales, enviar spam, suplantar a otro negocio, intentar entrar a cuentas o sistemas ajenos, copiar el software o sobrecargarlo a propósito. Si eso ocurre, podemos suspender la cuenta, avisándote cuando sea posible.",
  ] },
  { t: "9. Disponibilidad y soporte", p: [
    "Trabajamos para que el servicio funcione siempre, pero puede haber interrupciones por mantenimiento, fallas de internet, de proveedores o de terceros. Cuando planifiquemos una mantención que afecte la operación, intentaremos hacerla fuera del horario de servicio de los locales.",
    "El soporte se entrega por WhatsApp, correo y desde el panel, en el horario publicado en el sitio.",
  ] },
  { t: "10. Responsabilidad", p: [
    "En la medida que la ley lo permita, QuieroComer no responde por ventas perdidas, lucro cesante ni daños indirectos, ni por fallas de servicios de terceros. Si se nos atribuye alguna responsabilidad, su monto máximo será lo que el local nos pagó en los 3 meses anteriores al hecho. Nada de esto limita los derechos que la ley te reconoce y que no pueden renunciarse.",
  ] },
  { t: "11. Término", p: [
    "Puedes cerrar tu cuenta cuando quieras escribiéndonos. Después del cierre guardamos tus datos 30 días por si cambias de opinión o quieres pedir una copia de tus ventas y clientes; luego los borramos o anonimizamos, salvo lo que la ley nos obligue a conservar.",
  ] },
  { t: "12. Cambios a estos términos", p: [
    "Si cambiamos estos términos, te avisaremos en tu panel y por correo. Los cambios de fondo te los pediremos aceptar de nuevo; si no estás de acuerdo, puedes dar de baja el servicio sin costo adicional.",
  ] },
  { t: "13. Ley aplicable y contacto", p: [
    "Estos términos se rigen por las leyes de Chile. Cualquier diferencia la intentaremos resolver primero conversando; si no es posible, la verán los tribunales ordinarios de Santiago.",
    `Para cualquier consulta sobre estos términos, escríbenos a ${CONTACTO_LEGAL}.`,
  ] },
];

export const PRIVACIDAD: SeccionLegal[] = [
  { t: "1. Quién es responsable", p: [
    "QuieroComer es responsable de los datos de las cuentas de los locales que usan el servicio. Los datos de los clientes de cada local los decide y usa ese local, y QuieroComer los trata por su encargo para prestar el servicio.",
  ] },
  { t: "2. Qué datos tratamos", p: [
    "De los locales: nombre del negocio, dirección, datos de contacto del dueño y de los usuarios del panel, datos de facturación, carta, ventas y la configuración del servicio.",
    "De los clientes de los locales: nombre, correo, teléfono, dirección de entrega, pedidos y, si la persona lo entrega, su fecha de cumpleaños y sus preferencias (por ejemplo, si quiere recibir promociones).",
    "De quienes visitan los sitios: datos técnicos de uso (páginas vistas, dispositivo, dirección IP aproximada) para que el servicio funcione, se mantenga seguro y podamos mejorarlo.",
  ] },
  { t: "3. Para qué los usamos", p: [
    "Para prestar el servicio: mostrar la carta, recibir y entregar pedidos, cobrar, enviar comprobantes y avisos del pedido, llevar la fidelidad y mostrar reportes al local.",
    "Para comunicaciones de marketing del local solo cuando la persona lo aceptó, con la opción de darse de baja en cada mensaje.",
    "Para seguridad, prevención de fraude, soporte y para cumplir obligaciones legales.",
  ] },
  { t: "4. Con quién se comparten", p: [
    "Con el local donde la persona pidió o se registró. Con proveedores que nos ayudan a prestar el servicio (alojamiento de datos, correo, mensajería, mapas, pasarelas de pago y empresas de reparto que el local elija), solo con lo necesario para su función. Con autoridades, cuando la ley lo exige. No vendemos datos personales.",
  ] },
  { t: "5. Cuánto tiempo", p: [
    "Mientras la cuenta o la relación con el local esté activa, y después el tiempo que exijan las leyes tributarias u otras. Al cerrar una cuenta, los datos se borran o anonimizan según lo indicado en los Términos.",
  ] },
  { t: "6. Tus derechos", p: [
    "Puedes pedir acceso a tus datos, corregirlos, borrarlos, oponerte a su uso para marketing o pedir una copia, escribiendo al local o a QuieroComer. Responderemos dentro de los plazos de la ley chilena de protección de datos personales.",
  ] },
  { t: "7. Seguridad", p: [
    "Usamos conexiones cifradas, contraseñas protegidas y accesos por permisos. Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te avisaremos según lo que exige la ley.",
  ] },
  { t: "8. Contacto", p: [
    `Escríbenos a ${CONTACTO_LEGAL} para cualquier consulta sobre privacidad. Si cambiamos esta política, publicaremos la nueva versión en esta página con su fecha.`,
  ] },
];
