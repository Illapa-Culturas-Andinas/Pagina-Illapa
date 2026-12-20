# 2. El orden de una plantilla se guarda una vez y se resuelve al leer

Aceptada.

## Contexto

Cientos de páginas comparten la misma maquetación por tipo (tour, destino, artículo). Copiar el orden de los componentes a cada página obliga a reescribirlas todas cuando cambia.

## Decisión

El orden vive solo en la plantilla. Cada página guarda su contenido, y la lectura pública combina ambos en el momento (`apps/cms/src/public`).

## Consecuencias

Cambiar una plantilla cambia todas sus páginas a la vez y ninguna puede quedar desfasada. A cambio, una plantilla afecta a todos los mercados: por eso reordenarlas puede reservarse a los administradores (Políticas).
