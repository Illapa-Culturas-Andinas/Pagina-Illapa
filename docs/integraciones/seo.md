# Resultados y SEO

**Resultados y SEO** (`/admin/seo`) reúne en el panel lo que dicen Search Console, Analytics, Clarity, PageSpeed y Screaming Frog del sitio activo; **Inicio** enseña el resumen de 28 días. Todo es de **solo lectura**: nada de lo que se hace aquí cambia esas herramientas. Contrato en `packages/contracts/seo-v1.openapi.json`; código en `apps/api/src/modules/seo` y `apps/cms/src/admin/seo`.

## Qué da cada herramienta

| Herramienta                | Qué se ve en el panel                                                                                                                                    | Cómo llega                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Google Search Console      | Clics, apariciones y puesto medio por día; búsquedas y páginas; búsquedas en los puestos 5 a 20; páginas que muestran las respuestas con IA de Google    | API, con una cuenta de servicio    |
| Google Analytics 4         | Visitas, canales y visitas que mandan ChatGPT, Perplexity, Claude y otros asistentes, con sus eventos clave                                              | API, con la misma cuenta           |
| Microsoft Clarity          | Visitas, cuánto se baja en la página, clics que no responden o repetidos, regresos inmediatos y errores, de los últimos tres días                        | API, con un token por sitio        |
| PageSpeed Insights         | Notas de una página en móvil u ordenador, lo que vivieron sus visitantes y qué arreglar primero                                                          | API, al pulsar **Medir**           |
| Screaming Frog             | Enlaces rotos, títulos y descripciones que faltan o se repiten, páginas con poco texto o muy escondidas, imágenes pesadas; comparado con la vez anterior | Un archivo CSV que se carga a mano |
| Direcciones que no existen | Las que alguien pidió en la web y dieron error 404, con cuántas veces y un botón para redirigirlas                                                       | La propia web; no necesita cuentas |
| Google Tag Manager         | Si está puesto; lo que cargue se decide en su propia consola                                                                                             | La web, si el visitante acepta     |

Screaming Frog es un programa de escritorio y no tiene una API a la que llamar. El archivo se lee en el navegador de quien lo carga: al CMS llega solo el resumen (colección `crawls`, hasta 50 direcciones por aviso).

## Quién hace qué

1. El CMS sabe qué propiedades tiene cada sitio (su ficha, pestaña **Medición y SEO**, que solo cambia un administrador).
2. Al abrir la pantalla, el CMS firma un token de minutos con el sitio activo y sus propiedades (`seo`). La API solo lee lo que dice ese token: nadie puede pedir los datos de otro sitio.
3. La API llama a las herramientas y filtra por la dirección del sitio. Una que falle no tapa a las demás.

La API recuerda lo leído en memoria una hora (Clarity, seis; un fallo, cinco minutos) y no lo guarda en la base.

Varios mercados pueden compartir propiedad: los resultados se separan por su dirección. Mientras la web nueva no se lance, **Medir otra dirección** enseña los de la anterior, por ejemplo `https://illapa.com/es/`.

## Direcciones que no existen

La web pregunta al CMS por cada página. Si no existe ni tiene redirección, el CMS anota la dirección (colección `missing-paths`) y cuántas veces se pidió; no guarda nada del visitante. Solo cuenta lo que pide la web, que se identifica con `CMS_READER_SECRET`: **sin ese secreto la lista queda vacía**. No se anotan archivos ni lo que buscan los robots de ataque, hay un tope de 1000 por sitio, y se olvidan solas a los 90 días (a los 14 si se pidieron una vez). Una que ya tiene página o redirección deja de salir.

## Archivo para asistentes de IA

`/llms.txt` resume el sitio con las páginas del menú y del pie, por si un asistente lo lee. Ningún buscador ha dicho que lo use para posicionar. No existe mientras la indexación esté cerrada (`SITE_INDEXABLE`) o con `ALLOW_AI_CRAWLERS=false`.

## Configuración

En el servidor, solo para la API:

| Variable                 | Qué es                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `GOOGLE_SERVICE_ACCOUNT` | Archivo JSON de la cuenta de servicio, en base64 (`base64 -w0 cuenta.json`). Uno a medias no arranca |
| `PAGESPEED_API_KEY`      | Clave de PageSpeed Insights. Sin clave, Google rechaza casi todo por cuota                           |
| `CLARITY_API_TOKENS`     | `illapa-es:token,illapa-en:token`: un token de exportación por sitio                                 |

Pasos, una sola vez:

1. En Google Cloud, activar **Google Search Console API**, **Google Analytics Data API** y **PageSpeed Insights API**.
2. Crear una cuenta de servicio, sin ningún papel en el proyecto, y una clave JSON para ella.
3. Añadir el correo de esa cuenta en Search Console (Configuración › Usuarios y permisos) con permiso **Restringido**, y en Analytics (Administrar › Gestión de accesos a la propiedad) como **Lector**.
4. Crear una clave de API restringida a **PageSpeed Insights API** y a la IP del servidor.
5. En Clarity, en cada proyecto: Settings › Data Export › Generate new API token.
6. En la ficha de cada sitio, pestaña **Medición y SEO**, escribir las propiedades.

La cuenta de servicio pide solo los permisos `webmasters.readonly` y `analytics.readonly`. Para rotar una credencial: crear otra, cambiar la variable, reiniciar la API y borrar la antigua.

## Qué carga la web

Con una etiqueta de Tag Manager, Analytics o Clarity en la ficha del sitio, la web pregunta al visitante si acepta las cookies de medición. Hasta que dice que sí no se carga nada, y **Rechazar** está a la misma altura que **Aceptar**. El enlace **Cookies de medición** del pie cambia la respuesta y borra las cookies que dejaron las herramientas. Sin ninguna etiqueta no hay aviso. La vista previa del panel nunca se mide.

- El permiso es para medir: a Google y a Clarity se les dice que el almacenamiento publicitario está denegado. Una etiqueta de anuncios dentro de Tag Manager necesitaría otro aviso.
- La política de contenido (`apps/web/src/proxy.ts`) solo admite enviar datos a Google Analytics, Tag Manager y Clarity. Una etiqueta de otra empresa puesta en Tag Manager no podrá enviar nada, y las de tipo «HTML personalizado» necesitan el nonce de la página: añadir una es un cambio de código.
- No ponga Analytics a la vez en Tag Manager y en la ficha: cada visita contaría dos veces.
- Las visitas de quien rechaza no se cuentan: Analytics enseñará menos que Search Console.
- La política de privacidad de la web tiene que nombrar las herramientas que se activen.

## Límites

- Search Console llega con dos o tres días de retraso y oculta las búsquedas de muy pocas personas: las filas no suman el total.
- Los datos de la IA de Google empiezan el 18 de mayo de 2026 y no dicen qué se preguntó.
- Clarity admite 10 consultas al día por proyecto y solo da los últimos tres días.
- PageSpeed: 40 mediciones por persona y hora.

## Si falla

En **Herramientas conectadas**, el panel dice el estado de cada una:

- «Falta el acceso en el servidor»: no está su variable en la API.
- «Falta su dato en la ficha del sitio»: la pestaña **Medición y SEO** está vacía.
- «No deja leer este sitio»: la cuenta no tiene permiso en esa propiedad, o la propiedad está mal escrita.
- «No responde ahora»: lo demás. Se vuelve a intentar a los cinco minutos.

## No verificado

No hay credenciales de estas herramientas en el proyecto: las pruebas usan respuestas simuladas con la forma de su documentación. Al conectar hay que comprobar:

- que los totales de 28 días coinciden con los de Search Console y Analytics para la misma dirección;
- que Clarity entrega sus métricas con los nombres esperados. Su documentación solo enseña un ejemplo, el de visitas; una que no se reconozca no aparece.

## Comparado con los complementos de WordPress

Rank Math, Yoast y All in One SEO solo funcionan en WordPress: no se pueden instalar aquí. Lo que ofrecen y dónde está en este CMS (comparativas de [All in One SEO](https://aioseo.com/yoast-vs-rank-math-vs-all-in-one-seo/) y [Yoast](https://yoast.com/yoast-seo-vs-rank-math-lets-compare-features), leídas el 2 de enero de 2027):

| Lo que ofrecen                                      | En este CMS                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| Mapa del sitio, canónicas, `hreflang`, migas        | Sí, automático                                                              |
| Datos estructurados                                 | Sí, generados del contenido                                                 |
| Redirecciones, también al cambiar una dirección     | Sí, y carga en bloque                                                       |
| IndexNow (avisar a Bing al publicar)                | Sí                                                                          |
| Búsqueda principal, vista previa de Google y avisos | Sí, en la ficha de cada página y en **Páginas por mejorar**                 |
| Títulos, descripciones y preguntas con IA           | Sí, el asistente los propone                                                |
| Datos de Search Console y Analytics en el panel     | Sí, aquí                                                                    |
| Evolución del puesto en Google                      | El medio, con su cambio. No hay seguimiento diario de una lista de palabras |
| Registro de direcciones que dan 404                 | Sí, con redirección desde la misma lista                                    |
| Archivo `llms.txt`                                  | Sí, automático al abrir la indexación                                       |
