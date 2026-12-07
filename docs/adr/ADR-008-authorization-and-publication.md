# ADR-008 · Autoridad configurable y publicación directa

**Decisión funcional vigente · TER-45 y TER-44 · mandato del 5–6 de diciembre de 2026.** La aceptación técnica exige evidencia sobre la candidata consolidada; véase [MVP-SPEC](../content-model/MVP-SPEC.md).

El catálogo cerrado de capacidades vive en el CMS. Cada entrada identifica una operación del servidor y fija un ámbito. Los roles configurables contienen capacidades de un solo ámbito. Una membresía concede un rol en un sitio. Una concesión global asigna un rol para los módulos globales. Las capacidades de plantillas son globales y se comprueban con `requireGlobalCapability`.

La cuenta con rol de sistema `administrator` recibe todas las capacidades globales y las de cada sitio no archivado. La cuenta sigue sujeta a bloqueo y a separación de funciones en el flujo supervisado. El rol de sistema se cambia por otro administrador global y PostgreSQL conserva al último administrador recuperable.

Esta propuesta sustituye ADR-007 §2.2 en la elegibilidad del sitio activo. Puede seleccionarse cualquier sitio no archivado para el que la persona tenga autoridad efectiva. El sitio activo sigue estrechando el alcance de las operaciones por sitio. Los listados administrativos globales conservan su alcance global. Los administradores globales también pueden consultar políticas de sitios archivados para auditoría histórica. La creación de nuevas versiones exige un sitio sin archivar.

## Persistencia y autoridad

- `authorization_roles` almacena nombre, descripción, ámbito estable y selección de capacidades. Un trigger valida el catálogo y mantiene `authorization_role_capabilities`, el índice normalizado de permisos por rol.
- `site_memberships` referencia un rol del sitio y `global_grants` referencia un rol global. Se conservan los identificadores, fechas y auditoría de las membresías existentes. Las claves de los presets siguen disponibles para los clientes que usaban el campo `role`.
- Cambiar el rol de una membresía conserva su identificador, usuario y sitio. La misma escritura registra revocación y concesión en `membership_events`, con imágenes anterior y posterior en `authorization_events`.
- La aplicación y los triggers revalidan la cuenta y sus capacidades bajo `illapa_authority_guard`. El panel reutiliza el resultado durante un solo render, ligado al actor. Una llamada Local API independiente vuelve a consultar PostgreSQL aunque reciba el mismo objeto `req`. Para conceder un rol, el operador necesita gestión de membresías y cada capacidad del rol en el ámbito de destino. Para editar el catálogo, necesita gestión de roles y las capacidades afectadas en los sitios de sus asignaciones. Una persona no puede cambiar sus propias concesiones ni editar un rol que tiene asignado.
- El CMS firma el identificador del actor con la clave de atestación, el nonce de la base y la transacción. El runtime recibe acceso de escritura a las tablas con triggers. Las tablas derivadas, el catálogo y la auditoría se escriben a través del propietario de los triggers.

El alta de cuentas corresponde al administrador global. La administración delegada mediante `users.manage` permite consultar el directorio, desbloquear y eliminar cuentas sin asignaciones. La recuperación se realiza mediante el correo de la cuenta. El cambio de correo o contraseña se reserva a la propia cuenta y al administrador global. Un cambio de correo o rol de sistema retira las sesiones y los tokens de recuperación previos. Una asignación protege contra el desbloqueo o la eliminación delegados aunque la cuenta esté bloqueada, el sitio esté archivado o el rol esté vacío.

Fuera del administrador global, `users.manage` es efectiva solo si las capacidades acumuladas se limitan a esa capacidad y a `audit.read`, `pages.read` y `media.read`. Una delegación vigente de políticas también la suspende. Los roles y las asignaciones se conservan. El cálculo considera todos los ámbitos, incluidos los sitios archivados. La administración de accesos mantiene sus controles de ámbito y de autoconcesión. Puede coexistir con las capacidades que el operador necesita para delegar. Los comandos de edición, revisión y publicación siguen resolviendo sus propias capacidades y la independencia de la ronda.

El servidor y PostgreSQL consultan la misma elegibilidad de la cuenta bajo el bloqueo de autoridad. Si la auditoría registra que un operador delegado creó una cuenta o cambió el correo o la contraseña de otra, la cuenta de destino queda sin autoridad efectiva. Las concesiones nuevas, las delegaciones de políticas y la promoción al rol de sistema rechazan esa cuenta. Las revocaciones quedan disponibles. La autoridad futura requiere una cuenta distinta aprovisionada por un administrador global. La evidencia histórica se conserva.

El administrador global, el propietario de PostgreSQL y el proceso que custodia la clave integran la raíz de confianza. Las revisiones contrastan identidades autenticadas. La correspondencia entre cada identidad y una persona distinta depende del aprovisionamiento y de la custodia de las credenciales. El modelo de amenazas y la cobertura de auditoría se detallan en [Identidad y separación de funciones](../security/IDENTITY_AUTHORITY.md).

Las delegaciones históricas de políticas conservan las capacidades de gestión de políticas y exposición declarativa. Las nuevas asignaciones pueden expresarse en roles de sitio. Conservar estos permisos durante la transición preserva la autoridad vigente y su evidencia.

## Publicación supervisada y directa

Esta propuesta amplía ADR-006 con una decisión de publicación directa. El administrador global puede publicar directamente un borrador vigente de un sitio activo. Para otros usuarios, las páginas requieren `pages.publish.direct` y la política vigente del sitio y perfil. Cada versión de política puede habilitar todos los perfiles o enumerar los permitidos. La opción de solo revisión impide aplicar la publicación directa de esa política. Las rondas supervisadas conservan el quórum, los requisitos de independencia y la política que fijó el envío.

Los eventos conservan modo, actor, versión exacta y, cuando autoriza la política, su ID. La huella inmutable de la revisión se comprueba antes de aplicar el snapshot y queda registrada en los eventos de ruta. Una publicación revisada conserva el último revisor de la ronda. Una directa registra revisor nulo. Una segunda comprobación en PostgreSQL vincula la ruta y su publicación en la misma transacción. El flujo declarativo y los medios mantienen sus revisiones gobernadas.

## Migración y recuperación

Se añade el catálogo con los presets Editor, Revisor y Publicador. La migración convierte cada concesión anterior a la referencia correspondiente y mantiene su auditoría. La segunda migración etiqueta la publicación histórica como revisada y completa las huellas de ruta a partir del registro de revisiones. Vincula el actor de las escrituras declarativas a la misma firma verificable. Coordine el cambio de aplicación y migración en la misma ventana por el nuevo formato de atestación.

La migración de auditoría de cuentas empieza a registrar los cambios a partir de su instalación. La migración de separación de funciones añade funciones, triggers y un índice parcial a la auditoría fuera del esquema gestionado por Payload. Su reversión restaura las funciones anteriores y conserva los registros existentes.

El down requiere una base desechable marcada por OID y caducidad. Si ya hay concesiones sin representación anterior o publicaciones directas, la recuperación operativa requiere un respaldo previo en otra base. Un enum configurable habría exigido DDL para agregar roles. Resolver derechos desde el JWT habría retrasado revocaciones y omitido los cambios entre sesiones. El registro relacional bajo el guard existente conserva el alcance transaccional y la revocación inmediata.
