# Migración del contenido anterior a Páginas (ADR-007 M2 y M4)

Procedimiento para trasladar, sitio por sitio, el contenido de las colecciones `tours`, `destinations`, `experiences` y `articles` al modelo unificado `pages` con su perfil (`tour`, `destination`, `experience`, `article`). No se refiere a WordPress. M5 (retirada de v1 y eliminación de las colecciones anteriores) **no** forma parte de este procedimiento y requiere una aprobación posterior específica.

## 1. Qué hace y qué no hace

- **Esquema** (`payload migrate`): `20261207_010000_profiles`, `20261207_010100_profile_identity` y `20261207_020000_legacy_content_map`. Son aditivas: no copian contenido ni cambian evidencia.
- **Datos** (operación explícita, nunca automática): `pnpm --filter @illapa/cms legacy:migrate` con la conexión del **propietario del esquema**. El rol de ejecución (`illapa_app`) no puede ejecutarla: la operación comprueba la sesión y `legacy_content_map` es de solo lectura para ese rol.
- Por cada documento anterior se crea (o reutiliza tras una reversión) una página. Las versiones aprobadas del documento anterior se copian como **versiones nuevas** de la página, con su propia evidencia (`editorial_revisions`, algoritmo `illapa-content/2`) y huella; los snapshots y la evidencia anteriores no se modifican. La evidencia nueva nombra como autor al autor de la revisión que reproduce.
- Estados: una versión publicada se publica en la página; una versión posterior en borrador, revisión o aprobación pasa a **borrador** de la página (la aprobación pertenece a la versión anterior y no se transfiere). Un documento nunca publicado se copia como borrador.
- Referencias: relaciones, destacados, enlaces contextuales, enlaces Lexical y el destino superior se reescriben a las páginas que sustituyen a los documentos anteriores (`relatedPages`, `profileData.parent`). Medios, categorías y etiquetas se conservan.
- Rutas: la reserva publicada y la reservada pasan a la página **sin cambiar la ruta**, con un `route_event` de transferencia (`transferred_from_collection/document`). Las reservas `previous` (históricas) permanecen con el propietario anterior.
- M4: al iniciar, el sitio queda congelado (`legacy_site_freeze`): las colecciones anteriores de ese sitio rechazan escrituras en la aplicación (409) y en PostgreSQL (`illapa_legacy_read_only`).
- v1 sigue respondiendo igual mediante la proyección de compatibilidad (ADR-007 §2.8).

## 2. Requisitos previos

1. Copia de seguridad completa y restauración verificada en un clon (`tools/ops/verify-restore.mjs`, [POSTGRESQL.md](POSTGRESQL.md)). Ensayar primero en ese clon.
2. Migraciones de esquema aplicadas (`payload migrate`) y clave de atestación instalada.
3. Ventana de mantenimiento editorial del sitio: la copia toma un bloqueo exclusivo de `editorial_revisions` durante su transacción.
4. El sitio tiene al menos una persona miembro con `pages.read` y `media.read`: Payload valida las relaciones con ese alcance de lectura (no otorga escritura).
5. Aprobación explícita del sitio a migrar.

## 3. Ejecución

Variables comunes: `DATABASE_URL` del propietario (`illapa_owner`), `PAYLOAD_SECRET`, `ILLAPA_ATTESTATION_KEY_ID`, `ILLAPA_ATTESTATION_KEY`, `ILLAPA_LEGACY_SITE=<siteId>`.

1. **Plan** (solo lectura): `ILLAPA_LEGACY_COMMAND=plan`. Informa documentos por colección, publicados, ya migrados, reservas por estado y problemas de conversión (`issues`). No continuar con `issues` no vacío.
2. **Aplicación**: `ILLAPA_LEGACY_COMMAND=apply ILLAPA_LEGACY_CONFIRM=<siteId>` y, opcionalmente, `ILLAPA_LEGACY_REPORT=<fichero>`. Secuencia: registro de la ejecución y congelación; línea base de la salida pública v1 del sitio (todas las rutas publicadas, listados y ajustes); copia en **una transacción**; reconciliación. Si la reconciliación detecta cualquier diferencia, la operación revierte el sitio automáticamente (salvo `ILLAPA_LEGACY_AUTO_ROLLBACK=false`) y termina con código 2.
3. **Verificación** posterior en cualquier momento: `ILLAPA_LEGACY_COMMAND=verify`.

El informe incluye `copied`, `transferred`, `skipped` y `reconciliation`: documentos sin página, huellas de las versiones nuevas, evidencia anterior intacta, propietario de cada ruta transferida, rutas publicadas anteriores pendientes, referencias de medios y diferencias de la salida v1 (`v1.different`). Se registra en `legacy_migration_runs`.

## 4. Reintento, interrupción e idempotencia

- Una interrupción durante la copia revierte la transacción completa del sitio: no quedan páginas, correspondencias ni rutas transferidas. El sitio permanece congelado y la ejecución queda como `failed`. Basta repetir `apply`.
- `apply` sobre un sitio ya migrado no copia nada (`skipped` = documentos ya correspondidos) y vuelve a verificar.
- Los documentos creados antes de la congelación y no migrados se copian en la siguiente ejecución.

## 5. Reversión

`ILLAPA_LEGACY_COMMAND=rollback ILLAPA_LEGACY_CONFIRM=<siteId>`:

- devuelve cada ruta publicada a su propietario anterior con un `route_event` de transferencia inversa que vuelve a apuntar a la versión aprobada anterior (la salida v1 vuelve a ser la original, verificado en las pruebas);
- retira las reservas de las páginas y restablece la reserva del borrador anterior si existía;
- retira de publicación las copias (estado `draft`, sin vínculos publicados), marca las correspondencias como `rolled-back` y descongela el sitio.

No se elimina nada: páginas, versiones y evidencia quedan como registro. Un `apply` posterior reutiliza las mismas páginas. La reversión **se rechaza** si una página migrada se ha republicado o ha cambiado de ruta después de la migración: esa decisión es editorial (devolver la página a borrador o publicar una corrección revisada) y no se resuelve automáticamente.

El `down` de las migraciones de esquema solo se admite en bases desechables acreditadas y rechaza ejecutarse si existen correspondencias, transferencias, perfiles nuevos, políticas por perfil o configuración de categorías. La recuperación de una base persistente es la reversión anterior o un respaldo previo verificado.

## 6. Después de migrar

- Las personas editoras trabajan en Páginas: el perfil y sus datos especializados aparecen en el editor. Las colecciones anteriores se consultan en Configuración › Contenido heredado, en solo lectura.
- Las políticas por colección anteriores (`tours`, `articles`…) no se trasladan solas; si se necesitan exigencias distintas, crear políticas de perfil de Páginas ([UNIFIED_PAGES.md §1.1](../content-model/UNIFIED_PAGES.md)).
- La ruta de un tour migrado sigue siendo la revisada (sin slug ni categoría principal). Adoptar la ruta derivada exige un cambio de URL documentado y revisado como cualquier otra página.

## 7. Ensayo verificado

`apps/cms/test/legacy-migration.integration.ts` ejecuta, sobre una base desechable poblada con contenido sintético publicado (medios gobernados, jerarquía de destinos, referencias cruzadas, cambio de URL con reserva histórica, borrador posterior, documento solo en borrador y una página nativa que referencia un tour), las fases `seed` y `runtime` como `illapa_app` y `schema`, `apply` y `rollback` como propietario. Comprueba down/up del esquema sin cambios en la evidencia, interrupción sin efectos, aplicación verificada, idempotencia, salida v1 idéntica, solo lectura en aplicación y PostgreSQL, edición y republicación de un tour desde Páginas, reversión rechazada para una página republicada, reversión correcta y nueva aplicación con las mismas páginas.
