# Decisiones de arquitectura

Una decisión por archivo: qué se decidió, por qué y qué se aceptó a cambio. Una decisión no se edita para cambiarla: se añade otra que la sustituye y se enlazan.

| N.º | Decisión                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1   | [El CMS usa las piezas propias de Payload](0001-payload-nativo.md)                                                             |
| 2   | [El orden de una plantilla se guarda una vez y se resuelve al leer](0002-plantillas-resueltas-al-leer.md)                      |
| 3   | [Un sitio por mercado, no campos traducidos](0003-un-sitio-por-mercado.md)                                                     |
| 4   | [La web funciona sin JavaScript de cliente](0004-html-nativo-en-la-web.md)                                                     |
| 5   | [Cada servicio hace una cosa y el código común vive una vez](0005-limites-entre-servicios.md)                                  |
| 6   | [Las reseñas de terceros se piden a su fuente y no se guardan](0006-resenas-sin-guardar.md)                                    |
| 7   | [Los límites de peticiones se cuentan en PostgreSQL](0007-limites-de-peticiones-en-postgresql.md)                              |
| 8   | [Métricas en un Prometheus propio y trazas por OTLP](0008-observabilidad-propia.md)                                            |
| 9   | [Política de contenido con nonces y páginas renderizadas por petición](0009-csp-con-nonces.md)                                 |
| 10  | [Toda la plataforma en un solo servidor con Docker Compose](0010-un-servidor-con-docker-compose.md)                            |
| 11  | [Los respaldos salen del servidor cifrados con una clave que él no puede abrir](0011-respaldos-cifrados-fuera-del-servidor.md) |
| 12  | [Se despliegan imágenes publicadas y firmadas, nunca construidas en el servidor](0012-versiones-firmadas.md)                   |
| 13  | [Las webs en un alojamiento aparte y el resto en el servidor](0013-webs-en-alojamiento-aparte.md)                              |
| 14  | [Las imágenes viven en su propio servicio](0014-servicio-de-imagenes.md)                                                       |
| 15  | [Otros sistemas entran con una clave propia, no con la del panel](0015-claves-para-otros-sistemas.md)                          |
