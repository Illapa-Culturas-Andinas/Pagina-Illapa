# 3. Un sitio por mercado, no campos traducidos

Aceptada.

## Contexto

La web se publica en tres idiomas para tres mercados, cada uno con su dominio.

## Decisión

Cada mercado es un sitio con sus propias páginas, rutas y calendario de publicación. Comparten diseño (plantillas y componentes), no contenido. La web es el mismo código desplegado una vez por mercado (`SITE_ID`).

## Consecuencias

Cada mercado publica a su ritmo y con su propia estructura de direcciones. A cambio, una página nueva no aparece sola en los demás idiomas: se copia con «Copiar a otro idioma» y se traduce.
