# PLAN: Portada pública conectada al CMS

## Cambios por módulo (en orden de dependencia)
1. **Contrato y lectura pública en `apps/cms`** — Crear una consulta específica para portadas que no reutilice los permisos editoriales del resolvedor privado. Entrada: `siteId` y `pathname`; salida: sitio activo, `home: null | { title, summary, seo: { title, description } }` y `languages: [{ siteId, locale, path }]`. Solo incluir homes publicadas; los idiomas disponibles también exigen sitio activo y home publicada.
2. **Endpoint público TER-13** — Registrar en `payload.config.ts` un `GET /api/public/home` anónimo y de solo lectura. Validar parámetros, responder `home: null` cuando no exista publicación y nunca devolver borradores, relaciones, `body`, `sections` ni el documento Payload completo.
3. **Adaptador y configuración de `apps/web`** — Crear el cliente tipado en `src/adapters`, configurar la URL del CMS en `.env.example` y usar caché Next.js con `revalidate: 60`. Convertir respuestas vacías, errores HTTP y fallos de red al modelo de fallback sin filtrar secretos en logs.
4. **Páginas, metadata y composición Home** — Adaptar las páginas `/`, `/es/` y `/pt/` y `HomePage` para consultar su `siteId`. Con contenido: usar título, resumen y SEO del contrato; sin contenido o con CMS indisponible: conservar textos técnicos y `noindex`. Mantener las rutas y las reglas de indexación actuales.
5. **Plantilla y selector de idiomas** — Hacer que `HomeTemplate` reciba el contenido ya resuelto y que `MarketNavigation` consuma `languages`, usando las etiquetas locales existentes y mostrando únicamente alternativas activas y publicadas. Completar pruebas unitarias e integración del contrato, adaptador y vistas.

## Punto de entrada
Crear `apps/cms/src/public/home.ts` con la consulta y el tipo de salida de `readPublishedHome(siteId, pathname)`. Este contrato es la dependencia común del endpoint y del adaptador web; definirlo primero evita acoplar el frontend al esquema interno de Payload.

## Riesgos
- Si se reutiliza directamente `resolvePublishedRoute`, exigirá identidad editorial y el acceso anónimo fallará; si se relajan sus permisos, puede romperse el aislamiento editorial.
- Si la caché no incluye `siteId` y `pathname`, una portada o sus idiomas pueden mezclarse con los de otro mercado.
- Si el endpoint serializa documentos completos en vez del DTO, puede exponer borradores o campos fuera del alcance.
- Si página, metadata y selector usan respuestas con TTL distintos, título, SEO e idiomas quedarán temporalmente inconsistentes tras publicar.

## Verificación prevista
- Publicar homes con títulos identificables en los tres sitios y comprobar, dentro de 60 segundos, H1, resumen y metadata correctos en `/`, `/es/` y `/pt/`, sin contenido cruzado.
- Verificar que borradores, sitios inactivos y homes no publicadas no aparecen; el selector solo muestra idiomas activos y publicados.
- Probar parámetros inválidos, sitio ajeno, ausencia de publicación, error HTTP y CMS detenido: deben producir rechazo controlado o vista técnica con `noindex`, sin secretos en logs.
- Confirmar que la respuesta pública contiene únicamente los campos aprobados y que ninguna operación de escritura queda habilitada.
- Ejecutar las pruebas relevantes de CMS/web y, al final, `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`.
