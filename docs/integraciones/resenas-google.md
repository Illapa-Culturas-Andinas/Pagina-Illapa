# Reseñas de Google

Condiciones leídas el 2026-12-20 en las páginas oficiales. Cambian sin aviso: antes de activar la integración en producción, y una vez al año, hay que volver a leerlas. Este resumen no sustituye al contrato.

| Documento                                                             | Dirección                                                                                    | Fecha que indica |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------- |
| Políticas y atribuciones de Places API                                | https://developers.google.com/maps/documentation/places/web-service/policies                 | 2026-12-19       |
| Términos específicos de Google Maps Platform (sección 15, Places API) | https://cloud.google.com/maps-platform/terms/maps-service-terms                              | 2026-12-16       |
| Referencia de `places` (objeto `Review`)                              | https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places | —                |
| Precios de Places                                                     | https://developers.google.com/maps/billing-and-pricing/pricing                               | —                |
| Políticas de las API de Business Profile                              | https://developers.google.com/my-business/content/policies                                   | 2026-12-09       |

## Qué API usamos

**Places API (New)**, `GET https://places.googleapis.com/v1/places/{placeId}`, con clave de API. Devuelve la valoración media, el número de reseñas y **como máximo 5 reseñas, ordenadas por relevancia**. No hay forma de pedir más ni de elegirlas.

La alternativa, **Business Profile API**, devuelve todas las reseñas del perfil propio, pero no está abierta: hay que solicitar acceso (Google responde en unos 14 días), el perfil debe estar verificado y se entra con OAuth de la cuenta que lo administra. No está implementada; si se obtiene el acceso, se añade como otro cliente del mismo módulo.

## Qué exigen las condiciones y cómo se cumple

| Condición                                                                                                                                                                      | Cómo se cumple                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No se puede guardar, precargar ni indexar el contenido (nombres, direcciones, reseñas). Solo el identificador del lugar (`place_id`) se puede guardar sin límite.              | La API no guarda reseñas de Google ni en base de datos ni en memoria: cada petición consulta a Google. El CMS guarda solo el `place_id`. Google recomienda refrescar los `place_id` de más de 12 meses.                    |
| Atribución «Google Maps», con el logotipo «siempre que sea posible» o el texto «Google Maps» sin traducir ni partir en dos líneas, dentro del mismo recuadro que el contenido. | El componente muestra el texto `Google Maps` con `translate="no"` y sin salto de línea, en la cabecera del recuadro. Queda pendiente sustituirlo por el logotipo oficial, que hay que descargar de la página de políticas. |
| El contenido de Google debe distinguirse del resto (borde, fondo o espacio) y no mezclarse con contenido de otras fuentes.                                                     | Cada fuente va en su propio recuadro. Nunca se mezclan ni se promedian valoraciones de fuentes distintas.                                                                                                                  |
| Cada reseña lleva el crédito de su autor: avatar, nombre y enlace a su perfil.                                                                                                 | Se muestran los tres, tal como los entrega la API.                                                                                                                                                                         |
| El visitante debe poder abrir cada reseña en Google Maps (`googleMapsUri`).                                                                                                    | Cada reseña enlaza a su original.                                                                                                                                                                                          |
| Hay que indicar cómo se ordenan y filtran las reseñas.                                                                                                                         | Aviso fijo: «Las más relevantes según Google Maps».                                                                                                                                                                        |
| Recomendado: fecha relativa, aviso de traducción, enlace para denunciar (`flagContentUri`) y aviso de que Google no verifica las reseñas.                                      | Se muestran la fecha relativa, el enlace para denunciar y el aviso.                                                                                                                                                        |
| En lugares de Francia hay que mostrar el mes y año de la visita (`visitDate`).                                                                                                 | Se muestra cuando la API lo entrega.                                                                                                                                                                                       |
| El contenido de Places no se puede usar junto a un mapa que no sea de Google (15.2).                                                                                           | **Riesgo abierto**: el componente «Mapa» de la web usa OpenStreetMap. La web no muestra las reseñas de Google en una página que tenga ese componente.                                                                      |
| Se puede usar sin mapa (15.1).                                                                                                                                                 | Es nuestro caso.                                                                                                                                                                                                           |

## Coste

Pedir reseñas factura la petición entera como «Place Details Enterprise + Atmosphere»: las primeras 1 000 al mes son gratis y después cuesta 25 USD por cada 1 000 (precio de lista, baja con el volumen). Como no se puede guardar el resultado, **cada visita que llega a ver las reseñas es una petición facturable**. Para acotarlo:

- las reseñas se piden solo cuando el recuadro entra en pantalla;
- la API acepta solo los lugares de `REVIEWS_GOOGLE_PLACE_IDS`;
- hay un tope diario de peticiones (`REVIEWS_DAILY_LIMIT`) y un límite por visitante.

## Datos personales

Las fotos de los autores se cargan directamente de los servidores de Google (no se pueden copiar), así que el navegador del visitante se conecta a ellos al ver el recuadro. Hay que mencionarlo en la política de privacidad de la web. La API no guarda la IP del visitante: para el límite de peticiones usa una huella que solo vive en memoria.

## Credenciales

`GOOGLE_PLACES_API_KEY`, solo en la API. En la consola de Google Cloud: restringir la clave a «Places API (New)» y a la IP del servidor. Rotación: crear una clave nueva, cambiar la variable, reiniciar la API y borrar la antigua; no hay nada guardado que dependa de ella.

## No verificado

No hay clave de Google en este proyecto: los campos se tomaron de la referencia publicada y las pruebas usan respuestas simuladas con esa forma. Falta una prueba contra la API real antes de activar la integración.

## Pendiente de decidir

- Cuenta de facturación de Google Cloud y presupuesto mensual.
- Si se solicita el acceso a Business Profile API.
- Si se sustituye el mapa de OpenStreetMap por uno de Google en las páginas donde se quieran reseñas de Google.
