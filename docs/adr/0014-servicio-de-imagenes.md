# 14. Las imágenes viven en su propio servicio

Aceptada el 2026-12-30.

## Contexto

El CMS guardaba las imágenes en su volumen, las redimensionaba y las servía desde el dominio del panel, con el mismo nombre para los tres mercados. Cada web necesita su dirección y sus textos para los buscadores, y el CMS debe ocuparse solo del contenido.

Se pidió redimensionar con la API de iLoveIMG y comprimir con la de Squoosh:

- **iLoveIMG** tiene API para servidores, con clave y créditos. Redimensiona, pero al convertir entrega JPG, PNG o GIF: no genera WebP.
- **Squoosh** es una web que comprime en el navegador. No tiene API, y su biblioteca para Node (`@squoosh/lib`) está abandonada. Su codificador WebP se mantiene como paquete en jSquash (`@jsquash/webp`).

## Decisión

`apps/images` guarda, transforma y sirve imágenes, y nada más: no tiene base de datos ni conoce el contenido. El CMS le envía el archivo por la red interna, firmado; el servicio publica hasta cuatro anchos en WebP y devuelve un identificador. La dirección (`/<mercado>/<nombre>-<identificador>-<ancho>.webp`) la compone el CMS y el servicio solo mira el identificador y el ancho.

Redimensiona iLoveIMG si hay clave; sin ella, o si falla, el propio servicio. Comprime siempre el codificador de Squoosh, dentro del servicio.

## Consecuencias

El CMS deja de servir archivos nuevos y las imágenes tienen su dominio, sus respaldos y su límite de memoria. Cambiar el nombre de una imagen no rompe la dirección anterior, porque el nombre no se comprueba: dos direcciones pueden llevar al mismo archivo. A cambio, hay un servicio más que desplegar, y con el servicio caído no se pueden subir imágenes. Con iLoveIMG, cada imagen sale hacia un tercero y consume hasta cuatro tareas de la cuenta.

Se descartó guardar una copia por mercado con los metadatos dentro del archivo: triplica el espacio, y el texto que leen los buscadores es el de la página y el nombre del archivo.
