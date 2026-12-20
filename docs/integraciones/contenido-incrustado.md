# Contenido incrustado

Lo único que el navegador de un visitante pide a terceros. La política de contenido de la web (`apps/web/src/proxy.ts`) no permite ningún otro origen.

| Servicio                      | Dónde aparece                          | Qué recibe el tercero                               |
| ----------------------------- | -------------------------------------- | --------------------------------------------------- |
| OpenStreetMap                 | Componente «Mapa»                      | La IP del visitante y el lugar mostrado             |
| YouTube (sin cookies) y Vimeo | Componente «Vídeo»                     | La IP del visitante y el vídeo mostrado             |
| WhatsApp (`wa.me`)            | Formulario y botones de contacto       | Lo que el visitante escribe, cuando decide enviarlo |
| Google y Tripadvisor          | Fotos de autor e iconos de las reseñas | La IP del visitante (ver las páginas de reseñas)    |

No hay analítica, píxeles ni tipografías de terceros: las tipografías se sirven desde la propia web.
