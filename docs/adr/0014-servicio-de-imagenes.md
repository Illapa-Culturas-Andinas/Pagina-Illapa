# 14. Las imágenes viven en su propio servicio

Aceptada el 2026-12-30.

## Contexto

El CMS guardaba las imágenes en su volumen, las redimensionaba y las servía desde el dominio del panel, con el mismo nombre para los tres mercados. Cada web necesita su dirección y sus textos para los buscadores, y el CMS debe ocuparse solo del contenido.

Se pidió redimensionar con la API de iLoveIMG y comprimir con la de Squoosh:

- **iLoveIMG** tiene API para servidores, con clave y créditos. Redimensiona, pero al convertir entrega JPG, PNG o GIF: no genera WebP.
- **Squoosh** es una web que comprime en el navegador. No tiene API, y su biblioteca para Node (`@squoosh/lib`) está abandonada. Su codificador WebP se mantiene como paquete en jSquash (`@jsquash/webp`).

## Decisión

`apps/images` guarda, transforma y sirve imágenes, y nada más: no tiene base de datos ni conoce el contenido. El CMS le envía el archivo por la red interna, firmado; el servicio publica hasta cuatro anchos en WebP y devuelve un identificador. La dirección (`/<mercado>/<nombre>-<identificador>-<ancho>.webp`) la compone el CMS y el servicio solo mira el identificador y el ancho.

Redimensiona iLoveIMG si hay clave; sin ella, o si falla, el propio servicio. Comprime siempre el codificador de Squoosh, dentro del servicio: sin límites, sin clave y sin coste.

Solo se guarda WebP. El JPG o PNG que se sube no queda en el disco:

- Las fotos se comprimen con calidad 75, la de Squoosh por defecto, con su esfuerzo máximo y el color nítido en los bordes (`method: 6`, `use_sharp_yuv`).
- Ninguna versión pasa de 300 KB: si pesa más, se repite con menos calidad hasta que cabe.
- Los logotipos y los iconos transparentes se guardan sin pérdida mientras no pasen de 30 KB: idénticos al PNG y más ligeros.
- Un WebP que ya llega optimizado se publica tal cual en su ancho: volver a comprimirlo solo lo empeoraría.

Ampliada el 2026-12-31: además de la foto entera, el servicio guarda un recorte por cada forma de las plantillas, alrededor del punto de interés. Se hacen todos al subir, y no según dónde se use la foto, porque la biblioteca es común y la misma foto sirve de portada, de tarjeta y de miniatura. Se descartó recortar al vuelo con cada visita: la primera esperaría varios segundos y cualquiera podría pedir trabajo al servidor. Los recortes se hacen siempre en el servicio, también con clave de iLoveIMG: serían once tareas más por imagen.

## Consecuencias

El CMS deja de servir archivos nuevos y las imágenes tienen su dominio, sus respaldos y su límite de memoria. Cambiar el nombre de una imagen no rompe la dirección anterior, porque el nombre no se comprueba: dos direcciones pueden llevar al mismo archivo. A cambio, hay un servicio más que desplegar, y con el servicio caído no se pueden subir imágenes. Con iLoveIMG, cada imagen sale hacia un tercero y consume hasta cuatro tareas de la cuenta.

Sin el original, unos anchos nuevos habría que generarlos desde la versión mayor (1920 píxeles) o volviendo a subir la foto.

Se descartó guardar una copia por mercado con los metadatos dentro del archivo: triplica el espacio, y el texto que leen los buscadores es el de la página y el nombre del archivo.
