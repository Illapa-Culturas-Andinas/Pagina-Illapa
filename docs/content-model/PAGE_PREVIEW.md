# Vista previa estructural de Pages (TER-43)

La vista previa integrada en **Espacio editorial** permite comprobar el orden y la configuración guardada de los bloques `prose`, `selection`, `governed-image`, `hero`, `cta` y `gallery`. Es una representación estructural privada del CMS, **no** una reproducción del frontend Next.js: ese contrato visual requiere una decisión independiente con el responsable del frontend.

## Uso editorial

1. Seleccione el sitio, **Pages** y un documento guardado. La preview no existe para un borrador que todavía no tiene identidad y versión.
2. Añada bloques y use **Subir**, **Bajar** y **Quitar**. El foco se conserva en la fila o en el control correspondiente y el nombre accesible identifica el tipo de bloque.
3. **Guardar borrador** crea la versión que la preview puede leer. Los cambios locales se señalan como «cambios sin guardar» y nunca se envían al endpoint de preview.
4. **Actualizar vista previa** repite la autenticación y autorización. Móvil usa 390 px y Escritorio un máximo de 960 px.
5. La cabecera indica documento, versión y estado (`draft`, `in-review`, `approved`, `published` o `rejected`). La UI también distingue carga, sin permiso/sitio archivado, versión obsoleta y error.

Cada bloque conserva su índice nativo. Los enlaces de borrador se muestran como texto y explican que aún no tienen ruta pública. Un destino inexistente o de otro sitio no se resuelve. Un medio retirado, de otro sitio, de tipo incorrecto o no entregable se sustituye por un diagnóstico, sin URL ni bytes.

## Endpoint privado

`GET /api/editorial/page-preview?siteId=<siteId>&id=<documentId>&version=<versionId>`

- Exige sesión de `users`, usuario no bloqueado y membresía vigente `editor`, `reviewer` o `publisher` en el sitio del documento. Un administrador global sin membresía no tiene acceso.
- El documento debe ser una Page del sitio indicado y `version` debe coincidir con `editorial_resources.version_id`. Una versión antigua devuelve **409**; ausencia de autoridad o sitio archivado devuelve **403** sin revelar contenido.
- Lee el snapshot nativo exacto asociado al ledger y vuelve a comprobar su huella. No acepta contenido de página en la solicitud.
- Resuelve enlaces y medios contra el sitio autorizado en cada petición. Las imágenes usan exclusivamente `/assets/<revision>/card?preview=1`; ese endpoint vuelve a comprobar sesión, sitio, estado y retirada al descargar.
- Todas las respuestas usan `Cache-Control: private, no-store`, `Vary: Cookie, Authorization`, `X-Robots-Tag: noindex, nofollow`, `nosniff` y CSP restrictiva.

El DTO contiene únicamente metadatos de la versión y una proyección segura de bloques. Lexical se valida con la gramática cerrada existente y se convierte en nodos React de texto, formato, listas y enlaces internos. No hay `dangerouslySetInnerHTML`, `srcDoc`, iframe ni ejecución de HTML/JavaScript del editor. No se modificó `/public/v1`, `apps/web` ni los contratos públicos.

## Verificación

- `test/page-preview.test.mjs`: seis bloques, orden, diagnósticos, Lexical hostil y ausencia de sumideros HTML.
- `test/page-preview.integration.ts`: servidor HTTP y PostgreSQL reales; estados editoriales, versión exacta, orden, imágenes privadas y negativos de anonimato, otro sitio, revocación, administrador sin membresía, sitio archivado, versión obsoleta y retirada.
- `test/panel/page-preview.spec.ts`: preview estructural, anchos, errores, XSS inerte, foco al añadir y reordenamiento persistente tras guardar/recargar.

Estas pruebas forman parte de las suites unitarias y del job `content` sobre una base y almacenamiento desechables. No habilitan publicación anónima, indexación, dominios, despliegue ni una apariencia frontend aprobada.
