# Reseñas de Tripadvisor

Condiciones leídas el 2026-12-20 en las páginas oficiales. Cambian sin aviso: antes de activar la integración en producción, y una vez al año, hay que volver a leerlas. Este resumen no sustituye al contrato, y el contrato propio puede conceder o quitar derechos respecto de lo que sigue.

| Documento                             | Dirección                                                            |
| ------------------------------------- | -------------------------------------------------------------------- |
| Aviso de retirada de la Content API   | https://tripadvisor-content-api.readme.io/reference/overview         |
| Términos generales de la API (Terra)  | https://docs.terra.tripadvisor.com/docs/api-master-terms             |
| Política de caché                     | https://docs.terra.tripadvisor.com/docs/caching-policy               |
| Política de enlaces                   | https://docs.terra.tripadvisor.com/docs/linking-policy               |
| Política de implementación de reseñas | https://docs.terra.tripadvisor.com/docs/review-implementation-policy |
| Marca                                 | https://docs.terra.tripadvisor.com/docs/display-requirements         |
| Acceso y límites                      | https://docs.terra.tripadvisor.com/docs/rate-limits                  |
| Precios del paquete Discover          | https://docs.terra.tripadvisor.com/docs/usage-based-pricing          |
| Seguridad                             | https://docs.terra.tripadvisor.com/docs/api-security                 |
| Referencia: reseñas de un lugar       | https://docs.terra.tripadvisor.com/reference/locationreviewsget      |

## Qué API usamos

La **«Content API» está retirada**: su documentación dice que ya no se actualiza y manda migrar a **Terra**, la plataforma actual. La integración se hace contra Terra:

- `GET https://terra.tripadvisor.com/api/locations/{id}`: nombre, valoración media con su icono, número de reseñas y enlaces a Tripadvisor.
- `GET https://terra.tripadvisor.com/api/locations/{id}/reviews`: reseñas, de la más reciente a la más antigua. Terra no busca entre todas: las saca de un conjunto fijo que define el contrato (las N más recientes o las de los últimos M meses).

La clave va en la cabecera `X-API-Key`. Sin clave válida responde 401; con una clave sin acceso a esa ruta, 403; por encima del límite, 429.

## Qué exigen las condiciones y cómo se cumple

| Condición                                                                                                                                                                                                                                              | Cómo se cumple                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No se puede guardar, copiar, descargar ni indexar nada, salvo el identificador del lugar, «excepto lo que disponga su contrato».                                                                                                                       | Por defecto la API no guarda nada. `REVIEWS_TRIPADVISOR_CACHE_SECONDS` permite guardar en memoria unos minutos, y solo debe usarse si el contrato lo autoriza. El CMS guarda solo el identificador.                  |
| **El texto de las reseñas nunca puede estar en el HTML ni en el JavaScript de la página.** Debe cargarse con una llamada aparte, bloqueada en `robots.txt`, para que los buscadores no lo lean. Tripadvisor audita esto y puede rescindir el contrato. | La web no pinta las reseñas en el servidor. El navegador las pide a `/v1/reviews` de la API, cuyo `robots.txt` cierra el paso a todos los rastreadores; la respuesta lleva además `X-Robots-Tag: noindex`.           |
| Las reseñas no deben ser indexables ni accesibles a robots (3.4.3).                                                                                                                                                                                    | Lo mismo.                                                                                                                                                                                                            |
| No se puede cambiar el orden ni mostrar solo algunas reseñas, valoraciones o posiciones (3.4.2 d y e).                                                                                                                                                 | Se muestra todo lo que devuelve Terra, en su orden. El número de reseñas se fija al pedirlas, no descartando después.                                                                                                |
| No se puede combinar con otro contenido, por ejemplo promediar con valoraciones de otra fuente (3.4.2 f).                                                                                                                                              | Cada fuente va en su recuadro, con su marca. No hay valoración combinada.                                                                                                                                            |
| Debe distinguirse con claridad del resto del contenido y de otras marcas (3.4.2 h).                                                                                                                                                                    | Recuadro propio con el nombre Tripadvisor en texto. **Pendiente**: sustituirlo por el logotipo oficial, que Tripadvisor entrega a sus clientes junto con sus normas de marca.                                        |
| Marca de Tripadvisor y enlaces de vuelta: el nombre del lugar y el número de reseñas enlazan a su ficha; «Leer más» en las reseñas recortadas; «Más en Tripadvisor» tras la última reseña; botón «Escribir una opinión».                               | El componente pone todos esos enlaces con las direcciones que entrega Terra.                                                                                                                                         |
| Usar los iconos de valoración que entrega la API, no unos propios.                                                                                                                                                                                     | Se usan `icon_url` y `rating_icon_url` de la respuesta.                                                                                                                                                              |
| **No se puede mostrar junto a funciones de reserva o de inventario de un tercero**, ni junto a enlaces a ellas (3.4.2 i).                                                                                                                              | **Riesgo abierto**: Illapa vende viajes y sus páginas llevan un formulario de consulta. Hay que confirmar con Tripadvisor por escrito que se puede, o mostrar sus reseñas solo en páginas sin formulario ni precios. |
| No usar en «sitios prohibidos»; dar acceso a Tripadvisor si la página estuviera protegida; retirar lo que pidan; aviso de retirada de contenidos (3.5).                                                                                                | Operativo: lo decide quien firma el contrato.                                                                                                                                                                        |
| Al terminar el contrato hay que borrar todo el contenido (7.3.1).                                                                                                                                                                                      | No hay nada guardado: basta con quitar la clave.                                                                                                                                                                     |

## Coste y límites

Paquete Discover (autoservicio): 10 peticiones por segundo y 10 000 al día en una ventana móvil de 24 horas. Se cobra por «entidad facturable»: una por la ficha y otra por las reseñas de cada lugar. Las primeras 1 000 de la vida de la cuenta son gratis; después, 0,015 USD cada una, bajando hasta 0,009 con el volumen. Cada visita que llega a ver las reseñas cuesta, por tanto, dos entidades. Se acota igual que Google: se piden al entrar en pantalla, solo para los lugares de `REVIEWS_TRIPADVISOR_LOCATION_IDS`, con tope diario y límite por visitante.

Ante un 429 no se reintenta enseguida: la documentación advierte de que alarga la espera. El cliente reintenta solo fallos de red y errores 5xx, con espera creciente y aleatoria.

## Datos personales

Las fotos de los autores y los iconos de valoración se cargan directamente de los servidores de Tripadvisor, así que el navegador del visitante se conecta a ellos al ver el recuadro. Hay que mencionarlo en la política de privacidad de la web.

## Credenciales

`TRIPADVISOR_API_KEY`, solo en la API. Rotación: crear una clave nueva en el panel de Terra, cambiar la variable, reiniciar la API y revocar la antigua.

## No verificado

No hay cuenta de Terra: los campos se tomaron de la referencia publicada y las pruebas usan respuestas simuladas con esa forma. Falta comprobar contra la API real, en particular si la ficha llega envuelta en `data` (el cliente acepta las dos formas), el formato del parámetro `locale` de la ficha y los dominios desde los que se sirven las imágenes (la web permite `*.tripadvisor.com` y `*.tacdn.com`).

## Pendiente de decidir

- Contratar Terra y con qué paquete; qué conjunto de reseñas incluye.
- Respuesta de Tripadvisor sobre mostrar reseñas en páginas con formulario de consulta.
