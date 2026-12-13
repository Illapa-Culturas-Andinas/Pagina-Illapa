# Activar la publicación directa del editor (HU-05, RF-16)

Procedimiento para que las cuentas con el rol **Editor** publiquen páginas sin esperar una aprobación. El mecanismo ya existe; aquí solo se configura. Son cuatro operaciones de panel (un rol y una política por sitio), todas auditadas con quien las hace. No hay migración ni script: no se ejecuta nada fuera del panel.

## 1. Qué cambia y qué no

- La publicación directa de una página exige **las dos** condiciones: que el rol de la persona tenga la capacidad **Publicar páginas directamente** (`pages.publish.direct`) y que el sitio tenga una política de Páginas vigente con **Permitir publicación directa**. Con una sola, el servidor responde 403 y el botón no aparece.
- El rol Editor es el mismo en todos los sitios. Al añadirle la capacidad, alcanza a cualquier sitio, actual o futuro, **en cuanto ese sitio tenga una política directa**. El alcance real lo decide la política de cada sitio.
- No cambia el flujo revisado (enviar, aprobar, publicar), que sigue disponible. No habilita la publicación directa de categorías, ajustes del sitio ni registros declarativos: las categorías de la ruta de una página deben estar ya publicadas.
- Cada publicación directa queda registrada con quién, cuándo, qué versión y en qué modo, y con la huella SHA-256 del contenido. No se crean aprobaciones ficticias.

## 2. Requisitos

1. Una cuenta **administradora que no tenga asignado el rol Editor** en ningún sitio. Nadie puede modificar un rol propio: el panel responde «No puede modificar un rol propio ni administrar capacidades que no posee».
2. Los sitios en estado **Activo** (un sitio en borrador o archivado no publica).
3. Decidir en qué sitios se activa. Lo habitual: `illapa-en`, `illapa-es` e `illapa-pt`.

## 3. Pasos

### 3.1 Añadir la capacidad al rol Editor (una vez)

1. **Usuarios → Roles y permisos → Editor**.
2. En **Capacidades**, grupo Páginas, marque **Publicar páginas directamente**. No desmarque las demás.
3. **Guardar**.

### 3.2 Crear la revisión de la política de Páginas (una por sitio)

Las políticas no se editan: cada cambio es una revisión nueva que **sustituye** a la vigente. Por eso hay que copiar los valores actuales.

1. Elija el sitio en el selector de la cabecera (el panel solo acepta políticas del sitio activo).
2. **Configuración → Políticas editoriales**. Busque la política vigente del sitio con **Tipo de contenido = Páginas** y **Perfil de página** vacío: es la de **Número de versión** más alto. Anote sus valores. Si no hay ninguna, el sitio usa los valores por defecto (1 aprobación, sin publicador independiente) y la versión nueva es la 1.
3. **Crear nuevo** y complete:

   | Campo | Valor |
   | --- | --- |
   | Identificador del sitio | el `siteId`, por ejemplo `illapa-es` |
   | Tipo de contenido | Páginas |
   | Perfil de página (opcional) | vacío |
   | Número de versión | la vigente más 1 (1 si no hay ninguna) |
   | Aprobaciones requeridas | **el mismo valor de la vigente** |
   | Exigir un publicador distinto del autor y de los revisores | **igual que la vigente** |
   | Capacidad adicional para aprobar · Impedir publicación de esta ronda | igual que la vigente |
   | Permitir publicación directa | marcado |
   | Perfiles con publicación directa | ninguno marcado (vale para todos los perfiles) |

4. **Guardar**. Repita en cada sitio.

> **Riesgo.** Si deja «Aprobaciones requeridas» o el publicador independiente en su valor por defecto, la revisión nueva relaja el flujo revisado del sitio. Copie siempre los valores vigentes.

Si un sitio tiene además una política **por perfil** (por ejemplo `tour`), esa prevalece sobre la general para las páginas de ese perfil y necesita su propia revisión con **Permitir publicación directa**.

> **«Impedir publicación de esta ronda» anula la publicación directa.** Si la política vigente tiene marcada esa casilla (`reviewOnly`), la publicación directa no surte efecto aunque **Permitir publicación directa** esté marcado: la función `illapa_direct_policy` de la base de datos exige `allow_direct AND NOT review_only`. El servidor responde 403 y el botón no aparece. Antes de copiar el valor vigente, decida: si el sitio debe publicar directamente, cree la revisión con **Impedir publicación de esta ronda** desmarcado (esto también vuelve a permitir publicar por el flujo revisado, así que confírmelo con quien fijó esa restricción); si la restricción debe seguir, no active la publicación directa en ese sitio. Lo mismo vale para una política por perfil.

## 4. Comprobación

1. **Usuarios → Consultar permisos**: con el correo de una persona editora y el sitio, debe aparecer **Publicar páginas directamente**.
2. **Usuarios → Auditoría de accesos**: aparece el «Cambio» del rol Editor con el correo de quien lo hizo y la fecha. El evento guarda las capacidades de antes y de después y no se puede alterar.
3. **Configuración → Políticas editoriales**: cada revisión nueva muestra en la columna **Actor** el identificador de la cuenta que la creó, y su ficha, la fecha de creación. Las revisiones no se pueden editar ni borrar.
4. Con una cuenta editora: abra una página con el borrador guardado, pestaña **Publicación → Publicar directamente**. En **Historial y dependencias → Decisiones editoriales** debe leerse la fecha, «Publicación directa», el correo de quien publicó y la versión; en **Rutas publicadas**, la huella SHA-256.
5. En un sitio sin política directa, la misma cuenta no ve el botón y el servidor responde 403.

## 5. Reversión

- **Un sitio**: cree otra revisión de su política de Páginas con **Permitir publicación directa** desmarcado, copiando el resto de valores. Deja de aplicarse de inmediato.
  - Si el sitio tiene además una política **por perfil** con publicación directa, esa prevalece sobre la general para las páginas de ese perfil: la revisión de la política general no la cierra. Cree también una revisión de cada política por perfil con **Permitir publicación directa** desmarcado (`allowDirect=false`), copiando el resto de valores.
- **Todos los sitios**: en **Usuarios → Roles y permisos → Editor**, desmarque **Publicar páginas directamente** y guarde.

En ambos casos lo ya publicado sigue publicado y su evidencia se conserva; los permisos se revalidan en cada operación, sin cerrar sesiones.

## 6. Evidencia automática

- `apps/cms/test/authorization.integration.ts` (escenario HU-05): cuenta con solo el rol Editor, 403 antes de activar y con una sola de las dos condiciones, publicación en tres sitios, 403 en un sitio sin política, evidencia en `editorial_events` y `route_events`, actor del rol y de las políticas, y reversión.
- `apps/cms/test/panel/authorization.spec.ts` (escenario HU-05): estos mismos pasos en el panel sobre tres sitios (EN, ES y PT) y el historial visto por la persona editora.
