# @illapa/web — una base de código para varios mercados

- `src/app`: routing Next.js.
- `src/sites`: identidad, estado y variantes técnicas por mercado.
- `src/templates`: estructuras compartidas para blog, tour, destino, categoría y portada.
- `src/components`: elementos reutilizables de interfaz.
- `src/features`: composición de casos de uso.
- `src/i18n`: mensajes de UI, no contenido editorial.
- `src/adapters`: cliente del contrato público de Payload.

Las portadas `/`, `/es/` y `/pt/` muestran el contenido y SEO publicados en Payload para cada mercado. `robots.ts` y la metadata de portada mantienen el bloqueo de indexación. Configura `CMS_BASE_URL` con la URL del CMS en `.env.local` de esta aplicación. Cada portada se lee con `GET /public/v1/content?siteId=…&pathname=%2F` (contrato versionado del CMS) y el CMS debe listar `illapa-en`, `illapa-es` e `illapa-pt` en `PUBLIC_READ_SITE_IDS`. Las portadas se consultan sin caché persistente. Cuando falta la portada o falla la consulta, se muestra la vista técnica.

Las pruebas de integración del CMS (`pnpm --filter @illapa/cms test:content`) publican portadas de prueba para los tres mercados en una base desechable. Con el CMS y la web en ejecución, comprueba sus vistas con `WEB_TEST_URL=http://localhost:3000 pnpm --filter @illapa/web test:integration`. Con el CMS detenido, ejecuta el mismo comando con `WEB_TEST_EXPECT_PREVIEW=true`.

La ruta de QA controlada (`/qa/<market>/<pathname>/`, p. ej. `/qa/es/destinos/cusco/`) consume `GET /public/v2/page` con `cache: 'no-store'` y validación por contrato (`PublicPageV2`). Permanece deshabilitada por defecto (`404`) salvo que `ILLAPA_QA_PAGES=true`, mantiene `robots: noindex, nofollow` y mantiene su ruta técnica independiente.

La cabecera y el pie consumen `GET /public/v2/settings` sin caché persistente. Los prefijos de mercado conservan sus portadas y rutas técnicas y admiten destinos CMS de página y categoría. Los clics de navegación editorial solicitan nuevamente los datos publicados. Consulte [Configuración por sitio](../../docs/content-model/SITE_SETTINGS.md).

`GET /api/identity/` (HU-00) declara qué sitios sirve este despliegue y la ruta base de cada uno, generado desde `src/sites/registry.ts` según `packages/contracts/frontend-identity-v1.ts`. Es público, sin caché y sin datos sensibles; el CMS lo consulta al registrar la «URL del frontend» de un sitio. Requiere la barra final (`trailingSlash`). La ruta pública de cada página se compone con `frontendPagePath` del mismo contrato (HU-01): `marketPath` la usa para enlazar y el CMS para abrir la página publicada.

Objetivo posterior: desplegar el mismo código de `apps/web` por mercado con releases/rollback independientes; cada sitio consumirá solamente contenido aprobado para su identidad `siteId` desde Payload.

No está implementado aún el aislamiento por dominio ni la publicación de contenidos comerciales.
Consultar `docs/architecture/MULTI_MARKET.md`.
