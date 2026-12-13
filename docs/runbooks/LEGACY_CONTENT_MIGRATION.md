# Migración del contenido anterior a Páginas (ADR-007 M2 y M4)

Procedimiento para trasladar, sitio por sitio, el contenido de las colecciones `tours`, `destinations`, `experiences` y `articles` al modelo unificado `pages` con su perfil (`tour`, `destination`, `experience`, `article`). No se refiere a WordPress. M5 (retirada de v1 y eliminación de las colecciones anteriores) **no** forma parte de este procedimiento y requiere una aprobación posterior específica.

## 1. Qué hace y qué no hace

- **Esquema** (`payload migrate`): `20261207_010000_profiles`, `20261207_010100_profile_identity`, `20261207_020000_legacy_content_map` y `20261207_030000_legacy_cutover`. Son aditivas: no copian contenido ni cambian evidencia.
- **Datos** (operación explícita, nunca automática): `pnpm --filter @illapa/cms legacy:migrate` con la conexión del **propietario del esquema**. El rol de ejecución (`illapa_app`) no puede ejecutarla: la operación comprueba la sesión y `legacy_content_map` es de solo lectura para ese rol.
- Por cada documento anterior se crea (o reutiliza tras una reversión) una página con **versiones nuevas**, evidencia y huella propias. Los snapshots, autores y decisiones anteriores permanecen intactos. La evidencia nueva nombra al actor actual de migración; `provenance` conserva autores, estados y eventos fuente exactos. Ningún trigger de autoridad se suspende.
- Estados: una publicación vigente se transfiere tras comprobar equivalencia pública. Para cada revisión de trabajo, se registra su estado original y una decisión motivada por documento: colección, identidad de versión, esquema y huella cambiaron, por lo que una revisión/aprobación/rechazo queda ligada a su snapshot fuente y la nueva versión requiere revisión propia. El estado y el motivo de procedencia se muestran en Páginas. No se atribuye una aprobación nueva a revisores históricos.
- Referencias: relaciones, destacados, enlaces contextuales, enlaces Lexical y el destino superior se reescriben a las páginas que sustituyen a los documentos anteriores (`relatedPages`, `profileData.parent`). Medios, categorías y etiquetas se conservan.
- Rutas: las reservas exactas publicada y reservadas pasan a la página **sin cambiar la ruta**. El evento usa `publication_mode=transfer`, sin revisor, con `transfer_source_event`, `transfer_run` y propietario anterior. Las reservas `previous` permanecen con el propietario anterior. El rol `illapa_app` no puede registrar transferencias.
- M4: al iniciar, el sitio queda congelado (`legacy_site_freeze`): las colecciones anteriores de ese sitio rechazan escrituras en la aplicación (409) y en PostgreSQL (`illapa_legacy_read_only`).
- v1 sigue respondiendo igual mediante la proyección de compatibilidad (ADR-007 §2.8).

## 2. Requisitos previos

1. Copia de seguridad completa y restauración verificada en un clon (`tools/ops/verify-restore.mjs`, [POSTGRESQL.md](POSTGRESQL.md)). Ensayar primero en ese clon.
2. Migraciones de esquema aplicadas (`payload migrate`) y clave de atestación instalada.
3. Ventana de mantenimiento editorial: congelación y corte comparten el guard de autoridad de los comandos editoriales. La copia no deshabilita triggers ni adquiere un lock DDL sobre revisiones.
4. El operador selecciona explícitamente `ILLAPA_LEGACY_ACTOR=<id>`: una cuenta actual con lectura de Páginas/Medios y creación/edición de Páginas en el sitio. El administrador global conserva sus permisos sin necesitar membresía; una cuenta miembro necesita las concesiones vigentes. El job no elige la primera cuenta elegible ni atribuye la operación a una persona que el operador no designó. Las políticas por perfil deben ser equivalentes a las de las colecciones fuente; el plan muestra cada diferencia y `apply` la rechaza antes de congelar. Resolver diferencias mediante nuevas revisiones de políticas aprobadas, conservando las históricas.
5. Aprobación explícita del sitio a migrar.

## 3. Ejecución

Variables comunes: `DATABASE_URL` del propietario (`illapa_owner`), `PAYLOAD_SECRET`, `ILLAPA_ATTESTATION_KEY_ID`, `ILLAPA_ATTESTATION_KEY`, `ILLAPA_LEGACY_SITE=<siteId>` y `ILLAPA_LEGACY_ACTOR=<id>` para plan, apply y rollback. `verify` es de solo lectura y no registra autoría nueva.

1. **Plan** (solo lectura): `ILLAPA_LEGACY_COMMAND=plan`. Informa documentos por colección, publicados, ya migrados, reservas por estado y problemas de conversión (`issues`). No continuar con `issues` no vacío.
2. **Aplicación**: `ILLAPA_LEGACY_COMMAND=apply ILLAPA_LEGACY_CONFIRM=<siteId>` y, opcionalmente, `ILLAPA_LEGACY_REPORT=<fichero>`. El registro, congelación y línea base v1 se confirman juntos bajo el guard editorial. Después, copia, transferencia, reconciliación con los lectores públicos reales y estado `verified` se ejecutan en **una misma transacción**. Las otras conexiones solo ven los propietarios anteriores hasta que esa transacción se verifica y confirma. Cualquier error descarta el corte completo; no existe opción para publicar un corte sin verificar.
3. **Verificación** posterior en cualquier momento: `ILLAPA_LEGACY_COMMAND=verify`.

El informe incluye `actorId`, `copied`, `transferred`, `skipped` y `reconciliation`: documentos sin página, huellas de las versiones nuevas, evidencia anterior intacta, propietario de cada ruta transferida, rutas publicadas anteriores pendientes, referencias de medios y diferencias de la salida v1 (`v1.different`). Se registra en `legacy_migration_runs.report`; el actor queda persistido desde `started`, junto con la congelación y antes de copiar. Las versiones nuevas y los eventos de transferencia nombran a ese operador; los autores originales siguen en su evidencia y procedencia.

## 4. Reintento, interrupción e idempotencia

- Una interrupción antes del commit de la copia, incluso después de transferir tentativamente todas las rutas, descarta el corte completo. La congelación y línea base originales permanecen. `apply` reanuda el mismo `runId`, sin tomar la salida migrada como línea base nueva. Un crash posterior al commit encuentra el registro `verified` ya confirmado junto al corte.
- `apply` sobre un corte `verified` es un no-op: devuelve `alreadyVerified=true`, cero copias/transferencias y `skipped` con los documentos ya correspondidos. No vuelve a reconciliar ni modifica la línea base, el informe original, `phase` o `finished_at`. No incluye una reconciliación nueva ni certifica que el contenido actual siga igual al anterior al corte.
- Todo reintento exige el mismo actor explícito registrado y sus permisos actuales. Una cuenta distinta, revocada o bloqueada provoca rechazo sin modificar el run verificado. Un registro antiguo sin `actorId` explícito no se reasigna automáticamente: preservar su evidencia y resolverlo mediante recuperación auditada antes de reanudar.
- El corte incluye los documentos confirmados antes de congelar; M4 impide nuevas escrituras heredadas. Un run `verified` no se amplía sobre la marcha: el contenido posterior se administra en Páginas.

## 5. Reversión

`ILLAPA_LEGACY_COMMAND=rollback ILLAPA_LEGACY_CONFIRM=<siteId> ILLAPA_LEGACY_ACTOR=<id>` (operador actual explícito, validado y registrado en un run de rollback propio):

- devuelve cada ruta publicada a su propietario anterior con un `route_event` de transferencia inversa que vuelve a apuntar a la versión aprobada anterior (la salida v1 vuelve a ser la original, verificado en las pruebas);
- restablece las reservas exactas registradas al cortar; una ocupación incompatible provoca rechazo atómico, nunca `ON CONFLICT DO NOTHING`;
- retira de publicación las copias (estado `draft`, sin vínculos publicados), marca las correspondencias como `rolled-back` y descongela el sitio.

No se elimina nada: páginas, versiones y evidencia quedan como registro. Un `apply` posterior reutiliza las mismas páginas. La reversión **se rechaza** si cualquier página copiada o transferida avanzó de versión/estado o cambió sus claims desde el corte. Esto incluye el borrador copiado que consigue después su primera publicación. La operación deja íntegros publicación, enlaces y rutas ante el rechazo.

La comprobación `verify` carga la línea base persistida; si falta, falla explícitamente y no certifica equivalencia. Después del corte una publicación legítima puede diferir de esa línea base histórica: `verify` muestra esas diferencias sin sobrescribir la verificación original. No se usa `apply` para convertir actividad editorial posterior en un fallo del corte anterior. Las bases congeladas por versiones anteriores sin esa evidencia requieren recuperación o reconciliación operativa de su input original antes de reanudar.

El `down` de las migraciones de esquema solo se admite en bases desechables acreditadas y rechaza ejecutarse si existen correspondencias, transferencias, perfiles nuevos, políticas por perfil o configuración de categorías. La recuperación de una base persistente es la reversión anterior o un respaldo previo verificado.

## 6. Después de migrar

- Las personas editoras trabajan en Páginas: el perfil y sus datos especializados aparecen en el editor. Las colecciones anteriores se consultan en Configuración › Contenido heredado, en solo lectura.
- Las políticas por colección anteriores (`tours`, `articles`…) no se trasladan solas; si se necesitan exigencias distintas, crear políticas de perfil de Páginas ([UNIFIED_PAGES.md §1.1](../content-model/UNIFIED_PAGES.md)).
- La ruta de un tour migrado sigue siendo la revisada (sin slug ni categoría principal). Adoptar la ruta derivada exige un cambio de URL documentado y revisado como cualquier otra página.

## 7. Ensayo verificado

`apps/cms/test/legacy-migration.integration.ts` ejecuta, sobre una base desechable poblada con contenido sintético publicado (medios gobernados, jerarquía de destinos, referencias cruzadas, cambio de URL con reserva histórica, borrador posterior, documento solo en borrador y una página nativa que referencia un tour), las fases `seed` y `runtime` como `illapa_app` y `schema`, `apply` y `rollback` como propietario. Comprueba down/up del esquema sin cambios en la evidencia, interrupción sin efectos, aplicación verificada, idempotencia, salida v1 idéntica, solo lectura en aplicación y PostgreSQL, edición y republicación de un tour desde Páginas, reversión rechazada para una página republicada, reversión correcta y nueva aplicación con las mismas páginas.
