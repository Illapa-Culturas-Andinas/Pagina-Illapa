# Diagnóstico editorial de borradores de Pages (TER-43)

El **Diagnóstico editorial** de Espacio editorial comprueba la versión guardada de una Page antes de enviarla a revisión o publicarla. Es una herramienta textual y accesible para redactores y revisores: no reproduce la página pública ni contiene un constructor visual.

Next.js (`apps/web`) es responsable de plantillas, composición, CSS y presentación responsive. El CMS conserva formularios tipados, texto enriquecido, medios, taxonomías, aprobación editorial y orden **semántico** del contenido. No existen canvas, simulación móvil/escritorio, controles de posición o CSS, renderizadores de bloques ni vistas duplicadas del frontend.

## Uso editorial

1. Seleccione el sitio, **Pages** y un documento guardado. Un borrador nuevo todavía no tiene identidad ni versión que diagnosticar.
2. Complete los formularios y use **Subir**, **Bajar** y **Quitar** para ordenar o editar datos semánticos. Estas acciones no definen una composición visual.
3. **Guardar borrador** crea la versión que se diagnostica. Los cambios locales se señalan como «cambios sin guardar» y nunca se envían al endpoint.
4. **Actualizar diagnóstico** repite autenticación, autorización, validación de campos y comprobación de referencias y medios.
5. La cabecera identifica colección, documento, versión exacta y estado (`draft`, `in-review`, `approved`, `published` o `rejected`). Cada hallazgo muestra ruta de campo, código, severidad y mensaje.

Una respuesta sin hallazgos significa que el contenido supera las validaciones de campos, relaciones y rutas comprobadas; no concede aprobación ni garantiza que la transición de publicación esté disponible. El flujo sigue verificando estado editorial, independencia de revisores, políticas, permisos y ciclo de vida del sitio al ejecutar cada acción.

## Validación alineada con publicación

La proyección reutiliza `validateContent` del flujo editorial:

- primero valida la estructura del borrador para obtener sus referencias tipadas;
- después ejecuta la validación completa exigida al enviar, aprobar y publicar;
- cada referencia se comprueba con `authorizeReferences` en modo de publicación, dentro de una transacción de solo lectura que siempre se revierte.

Así se detectan campos obligatorios o malformados, gramática Lexical no admitida, destinos de otro sitio o inexistentes, destinos aún no publicados y medios ausentes, de otro sitio, de tipo incorrecto, no publicados o retirados. La validación completa informa del primer problema estructural/de completitud que encuentre; las referencias recuperables se diagnostican en su orden editorial. No se duplica otro conjunto de reglas de campos y referencias.

Las reglas de ruta de envío y publicación se comprueban sin reservar ni modificar rutas: portada y ruta `/`, forma canónica y rutas reservadas (las mismas funciones del router), ruta ocupada por otro contenido del sitio (`route-conflict`) y cambio de una URL publicada sin motivo, decisión y nota (`route-change-undocumented`). Los demás fallos de ruta usan `route-invalid`. La consulta de ocupación es orientativa: publicar vuelve a comprobarla bajo bloqueo.

El orden de los arrays y bloques se conserva en el snapshot y determina el orden de las comprobaciones. Los metadatos Lexical heredados, como `format` e `indent`, se validan como datos de texto enriquecido: **no autorizan controles de layout, posicionamiento ni CSS editorial**.

## Endpoint privado

`GET /api/editorial/draft-diagnostics?siteId=<siteId>&id=<documentId>&version=<versionId>`

- Existe únicamente para Pages. Otras colecciones conservan sus validaciones en el flujo editorial; no se duplican en este endpoint sin un consumidor y criterios propios.
- Exige sesión de `users`, usuario no bloqueado y membresía vigente `editor`, `reviewer` o `publisher` en el sitio del documento. Un administrador global sin membresía no tiene acceso.
- El documento debe pertenecer al sitio indicado y `version` debe coincidir con `editorial_resources.version_id`. Una versión antigua devuelve **409**; ausencia de autoridad o sitio archivado devuelve **403** sin revelar contenido.
- Lee el snapshot nativo exacto asociado al ledger y vuelve a comprobar su huella. No acepta contenido de página en la solicitud. La lectura privilegiada de la versión ocurre solo después de autorizar y no habilita lectura anónima de borradores por REST o Local API.
- Las referencias se validan contra el sitio autorizado y su estado de publicación. Un medio retirado genera `media-withdrawn`; nunca se devuelven sus bytes, una URL o metadatos de imagen.
- Membresía, bloqueo del usuario, sitio y versión se vuelven a comprobar inmediatamente antes de responder. Una revocación confirmada durante la lectura impide la respuesta.
- Hay un máximo de **400 comprobaciones** y un plazo de **15 segundos** por solicitud. Los trabajos que superan el plazo terminan con **503** y no continúan con las referencias relacionadas.
- Todas las respuestas usan `Cache-Control: private, no-store`, `Vary: Cookie, Authorization`, `X-Robots-Tag: noindex, nofollow`, `nosniff` y CSP restrictiva.

El DTO contiene solo identidad y hallazgos:

<!-- contract-example: DraftDiagnostics -->
```json
{
  "siteId": "site-key",
  "id": "42",
  "collection": "pages",
  "version": "7",
  "state": "draft",
  "diagnostics": [
    {
      "path": "sections.items.image",
      "code": "media-withdrawn",
      "severity": "error",
      "message": "El medio #9 fue retirado; sustituya la referencia antes de publicar."
    }
  ]
}
```

No incluye título o texto editorial, HTML, árbol Lexical, árbol de bloques, URLs de imágenes ni datos renderizables. El cliente valida esta forma cerrada antes de presentarla y pinta los mensajes como texto; no usa `dangerouslySetInnerHTML`, `srcDoc`, iframe ni ejecución de JavaScript del editor.

La antigua ruta `/api/editorial/page-preview` se retira sin alias. El contrato público `/public/v1`, `apps/web`, los datos y las migraciones no cambian.

## Verificación

- `test/draft-diagnostics.test.mjs`: seis bloques y orden de referencias, campos incompletos, Lexical hostil, DTO sin contenido renderizable y ausencia de sumideros HTML.
- `test/draft-diagnostics.integration.ts`: servidor HTTP y PostgreSQL reales; identidad de colección/documento/versión/estado, validación de publicación, orden semántico, retirada de endpoint y negativos de anonimato, otro sitio, revocación durante lectura, administrador sin membresía, usuario bloqueado, sitio archivado, versión obsoleta, timeout y medios retirados.
- `test/panel/draft-diagnostics.spec.ts`: diagnóstico textual accesible, ausencia de canvas/controles responsive/renderizado, XSS inerte, errores de petición, foco al añadir y reordenamiento persistente tras guardar/recargar.

Estas pruebas forman parte de las suites unitarias y del job `content` sobre base y almacenamiento desechables. No habilitan publicación anónima, indexación, dominios, despliegue ni una apariencia frontend.
