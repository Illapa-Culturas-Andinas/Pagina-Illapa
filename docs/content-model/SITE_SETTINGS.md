# Configuración por sitio (TER-40)

En **Configuración → Sitios**, una cuenta con `sites.manage` administra el nombre del catálogo, mercado, idioma principal, dominios previstos y estado. El identificador `siteId` es permanente. Los nombres de dominio son datos administrativos pendientes de verificación. El registro técnico de Next.js asocia cada prefijo con un `siteId`. Los dominios registrados no intervienen en DNS, TLS, redirecciones ni URLs canónicas.

En **Configuración → Ajustes del sitio**, seleccione el sitio en la cabecera y abra su documento de ajustes. Se admite uno por sitio. `settings.manage` permite crear, editar, enviar y devolver borradores del sitio concedido. Las capacidades de revisión y publicación existentes y la política del sitio gobiernan las decisiones. El administrador global conserva sus atribuciones. Las capacidades de lectura de contenido y medios habilitan sus selectores en el panel.

| Sección | Ajustes publicados |
| --- | --- |
| Marca y cabecera | Nombre comercial, lema, logotipo, favicon, tono natural o neutro, cabecera con marca o con marca y lema. |
| Navegación | Menú principal y pie heredado con un nivel de submenús. El orden del panel es el orden público. La casilla **Ocultar elemento** omite esa rama. |
| Pie | Hasta seis columnas ordenadas con título y hasta doce enlaces por columna. Las columnas vacías no se muestran. |
| Contacto | Nombre, correo, teléfono, número de WhatsApp en formato internacional y dirección. |
| Redes | Facebook, Instagram, YouTube, LinkedIn, TikTok y X, con una URL HTTPS pública por red. |
| SEO y relaciones | Título y descripción del sitio, intención editorial de indexación y selección de imágenes gobernadas. |

En cada elemento de menú elija página, categoría, enlace externo o, en el primer nivel, agrupador. Las páginas y categorías se guardan por identidad del mismo sitio. Al leer los ajustes, el CMS verifica la versión publicada de cada destino y calcula su ruta con la evidencia disponible. La categoría usa su cadena de ancestros publicados. El agrupador carece de enlace y se muestra mientras tenga al menos un hijo público y visible. Los enlaces externos pasan por la misma validación HTTPS del catálogo de componentes. Los vínculos antiguos a tours, artículos, destinos, experiencias y páginas siguen siendo legibles.

## Contrato público

`GET /public/v2/settings?siteId=illapa-pt` devuelve la última revisión publicada del sitio activo y permitido por `PUBLIC_READ_SITE_IDS`. Swagger protegido incluye el esquema `PublicSettingsV2`. Los medios se sirven mediante `/public/v1/image` con el uso `brand=logo` o `brand=favicon`, una variante y la generación de la revisión publicada. Una retirada de medios invalida también las URLs de imagen anteriores. El contrato omite identificadores internos, evidencias de derechos, dominios previstos y borradores.

`GET /public/v1/settings` conserva su DTO cerrado. Sus listas incluyen solo enlaces de contenido compatibles con v1. La cabecera y el pie de Next.js consumen v2. Las lecturas de ajustes, portadas, destinos e imágenes evitan la caché persistente, de modo que la siguiente navegación completa ve cambios y retiradas. Los destinos CMS tienen rutas dinámicas por mercado con prioridad para rutas técnicas y portadas. El destino de página muestra título y resumen, y el de categoría muestra título y descripción. La composición comercial de páginas queda en TER-27. La metadata de portada toma primero el SEO del sitio, con respaldo en el SEO de su portada editorial. Se mantiene `noindex, nofollow`.

## Migración

`20261206_002754_ter40_site_config` agrega campos anulables a ajustes y revisiones, relaciones de categoría, tablas ordenadas de redes y columnas, y el requisito SQL de `settings.manage` para crear, editar, enviar y devolver ajustes. Las huellas históricas se conservan al leer columnas nuevas vacías.

Aplique `pnpm --filter @illapa/cms db:preflight` y `pnpm --filter @illapa/cms migrate` como `illapa_owner` con el respaldo habitual. El CMS sigue funcionando como `illapa_app` con `push: false`. `migrate:down` se admite solo en una base desechable marcada según el [runbook de PostgreSQL](../runbooks/POSTGRESQL.md). Para una reversión que necesite conservar cambios TER-40, restaure el respaldo coherente de la base y los medios. Bajar el esquema descarta los campos nuevos y rompe la lectura histórica de revisiones aprobadas con esos campos.

La prueba poblada se inicia con las migraciones hasta TER-44 y `payload run test/ter40-seed.integration.ts`. Use un checkout que contenga el fixture con el esquema base. Aplique TER-40 en un lote independiente y compare las tres revisiones publicadas tras `migrate`, `migrate:down` y `migrate`. Con el CMS y la web ejecutándose sobre la misma base desechable, use `payload run test/ter40-settings.integration.ts` y `playwright test ter40-settings.spec.ts` desde `apps/cms`. El fixture usa `TER40_TEST_PASSWORD`, `CMS_TEST_REST_URL` en el puerto 31641 y `TER40_WEB_URL` en el 31640.
