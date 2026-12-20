# 6. Las reseñas de terceros se piden a su fuente y no se guardan

Aceptada el 2026-12-20.

## Contexto

Las condiciones de Google y de Tripadvisor prohíben guardar, precargar o indexar sus reseñas y exigen atribución (ver `docs/integraciones/`).

## Decisión

La API pide las reseñas a la fuente cuando un visitante las va a ver y las entrega al navegador; no hay base de datos, disco ni trabajos que las precarguen. El servidor de la web no las pinta: su texto nunca está en el HTML.

## Consecuencias

Se cumplen las condiciones y no hay contenido ajeno que caduque en nuestra base. A cambio, las reseñas no aportan texto al SEO, dependen de que la fuente responda y cada vista consume cuota, por lo que hay límite por visitante y tope diario.
