# @illapa/cms — Payload central de Illapa

TER-13 integra de forma optativa el bloque `governed-image` de Pages en el DTO público v1. Sólo proyecta título y alt de una imagen vigente; consulta `available_media` en cada lectura. No existe una URL pública de imagen ni PDF para este bloque. Consulte el [contrato público](../../docs/content-model/TER-13-PUBLIC-V1.md) antes de consumirlo.

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL 17. Node 24.22.1 y pnpm 11.28.11.

Registra Users, Media gobernada por sitio, Sites, site-memberships y las colecciones TER-10: Tours, Destinations, Experiences, Articles y Pages. Usa versiones exactas, aprobaciones independientes, rutas configurables y registro SQL transaccional. La Fase A de TER-13 añade [lectura pública de contenido v1](../../docs/content-model/TER-13-PUBLIC-V1.md) para cinco modelos; la integración de bloques y medios permanece bajo revisión. No hay redirecciones activas.

El panel admite administradores vigentes y miembros con roles por sitio. Abra el menú → **Espacio editorial** (`/admin/editorial`) para crear/recuperar borradores, proponer rutas, relacionar contenido, revisar y publicar. Las escrituras nativas permanecen bloqueadas. Un administrador distinto debe conceder cada rol; no hay privilegios editoriales globales implícitos.

[Manual editorial, modelos, seguridad y handoff](../../docs/content-model/EDITORIAL_MODELS.md). [Matriz TER-9](../../docs/security/EDITORIAL.md). [PostgreSQL y recuperación](../../docs/runbooks/POSTGRESQL.md). [Docker Desktop local](../../infra/local/cms/README.md).

Sitios draft permiten preparar/revisar; active permite publicación privada; archived conserva lectura con membresía y congela la edición. Un publicador del sitio puede registrar la retirada de un medio publicado por motivos de derechos. Publicar no verifica dominios ni activa URLs públicas. No se habilitan campos editoriales localizados. Consulte el [manual de medios](../../docs/content-model/MEDIA.md) para cargas, revisión independiente y entrega privada.

Configuración local desde `.env.example`; `push: false` exige preflight y migraciones versionadas. No use down/reset sobre bases persistentes. Los down requieren identidad desechable ligada al OID/caducidad de TER-8.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm --filter @illapa/cms db:preflight
pnpm --filter @illapa/cms migrate
```

Las pruebas de integración requieren bases desechables vacías y servidor REST real. `test:integration` conserva TER-8; `test:editorial` usa su config y base fixture TER-9. `test:content` requiere la base `illapa_ter10_test` y un directorio privado vac?o y exclusivo, con el mismo `ILLAPA_MEDIA_DIR` en el servidor y la suite; después, `test:panel` recorre el panel en Chromium (`pnpm --filter @illapa/cms exec playwright install chromium`). CI ejecuta las tres integraciones y conserva capturas del panel durante siete días. No ejecute estas suites sobre datos reales.

## Administración de cuentas y permisos por sitio

1. Inicia sesión en `/admin/login` con una cuenta administradora. Abre **Users** en `/admin/collections/users`, pulsa **Create New**, introduce correo y contraseña, selecciona **member** en **Role** y guarda con **Save**.
2. Abre **Site Memberships** en `/admin/collections/site-memberships` y pulsa **Create New**. En **User** selecciona el correo de la persona, en **Site** el sitio y en **Role** el permiso editorial. Pulsa **Save**. Cada registro concede un rol en un solo sitio.
3. Para que la misma persona edite en un sitio y revise en otro, crea dos registros con el mismo usuario, cada uno con su sitio y rol. En **Espacio editorial** selecciona el sitio para ver las acciones disponibles.
4. Para revocar un permiso, abre la lista **Site Memberships**, identifica la fila por usuario, sitio y rol, y marca su casilla de selección. Pulsa **Delete** en las acciones de la lista y confirma la eliminación. Selecciona solo la fila del permiso que deseas revocar. Para cambiar un rol, revoca el anterior y crea el nuevo. La siguiente petición comprueba los permisos vigentes, incluso si la sesión ya estaba abierta.

| Permiso efectivo | Alcance | Acciones |
| --- | --- | --- |
| member sin membresía | Cuenta propia | Consultar y actualizar su perfil. Sin acceso editorial. |
| administrator | Global | Administrar cuentas, sitios y membresías de terceros. Requiere una concesión editorial explícita de otro administrador para trabajar en un sitio. |
| editor | Sitio concedido | Crear y editar borradores, enviar a revisión. |
| reviewer | Sitio concedido | Revisar versiones y aprobarlas conforme a las reglas de independencia. |
| publisher | Sitio concedido | Publicar versiones con aprobación vigente. |

Los roles de varios registros se acumulan dentro de su sitio. Los permisos editoriales no habilitan la administración de cuentas o membresías ni la modificación de código o esquemas.

