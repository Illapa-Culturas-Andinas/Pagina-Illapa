# Integraciones

Cada servicio externo con el que habla la plataforma, en una página: qué se usa, quién lo llama, qué datos salen, cómo se configura y qué pasa si falla. Las integraciones viven en la API (`apps/api`), salvo la de imágenes, que es de su servicio (`apps/images`); la web y el CMS no llaman a terceros desde el servidor.

| Integración                                      | Para qué                                                                        | Quién la llama                |
| ------------------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------- |
| [Reseñas de Google](resenas-google.md)           | Opiniones de Google Maps en las páginas                                         | API                           |
| [Reseñas de Tripadvisor](resenas-tripadvisor.md) | Opiniones de Tripadvisor en las páginas                                         | API                           |
| [Resultados y SEO](seo.md)                       | Search Console, Analytics, Clarity y PageSpeed en el panel; etiquetas de la web | API y navegador del visitante |
| [Asistente de contenidos](asistente.md)          | Chat del panel que redacta y traduce borradores                                 | API                           |
| [API para otros sistemas](api.md)                | Tours, contenido y leads para otras empresas                                    | Cada empresa llama a la API   |
| [OTM](otm.md)                                    | Itinerarios del OTM en el panel                                                 | API                           |
| [CRM](crm.md)                                    | Leads de la web y el tour del que vienen                                        | El CRM llama a la API         |
| [iLoveIMG](iloveimg.md)                          | Redimensionar las imágenes subidas                                              | Servicio de imágenes          |
| [Turnstile](turnstile.md)                        | Frenar robots en los formularios públicos                                       | API y navegador               |
| [Correo saliente](correo.md)                     | Contraseñas, avisos de consultas y reclamaciones                                | CMS y API                     |
| [Almacén de respaldos](respaldo-externo.md)      | Copia cifrada de los respaldos                                                  | Contenedor `backup`           |
| [Observabilidad](observabilidad.md)              | Métricas y trazas de la API                                                     | API y Prometheus              |
| [Contenido incrustado](contenido-incrustado.md)  | Mapas, vídeos y WhatsApp en la web                                              | El navegador del visitante    |
