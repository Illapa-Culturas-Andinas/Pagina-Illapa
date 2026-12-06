# ADR-008 · Autoridad configurable y publicación directa

**Propuesta · TER-45 y TER-44 · 5 de diciembre de 2026**

El catálogo cerrado de capacidades vive en el CMS. Cada entrada identifica una operación del servidor y fija un ámbito. Los roles configurables contienen capacidades de un solo ámbito. Una membresía concede un rol en un sitio. Una concesión global asigna un rol para los módulos globales. Las capacidades de plantillas son globales y se comprueban con `requireGlobalCapability`.

La cuenta con rol de sistema `administrator` recibe todas las capacidades globales y las de cada sitio no archivado. La cuenta sigue sujeta a bloqueo y a separación de funciones en el flujo supervisado. El rol de sistema se cambia por otro administrador global y PostgreSQL conserva al último administrador recuperable.

Esta propuesta sustituye ADR-007 §2.2 en la elegibilidad del sitio activo. Puede seleccionarse cualquier sitio no archivado para el que la persona tenga autoridad efectiva. El sitio activo sigue estrechando el alcance de las operaciones por sitio. Los listados administrativos globales conservan su alcance global. Los administradores globales también pueden consultar políticas de sitios archivados para auditoría histórica. La creación de nuevas versiones exige un sitio sin archivar.

## Persistencia y autoridad

- `authorization_roles` almacena nombre, descripción, ámbito estable y selección de capacidades. Un trigger valida el catálogo y mantiene `authorization_role_capabilities`, el índice normalizado de permisos por rol.
- `site_memberships` referencia un rol del sitio y `global_grants` referencia un rol global. Se conservan los identificadores, fechas y auditoría de las membresías existentes. Las claves de los presets siguen disponibles para los clientes que usaban el campo `role`.
- Cambiar el rol de una membresía conserva su identificador, usuario y sitio. La misma escritura registra revocación y concesión en `membership_events`, con imágenes anterior y posterior en `authorization_events`.
- La aplicación y los triggers revalidan la cuenta y sus capacidades bajo `illapa_authority_guard`. El panel reutiliza el resultado durante un solo render, ligado al actor. Una llamada Local API independiente vuelve a consultar PostgreSQL aunque reciba el mismo objeto `req`. Para conceder un rol, el operador necesita gestión de membresías y cada capacidad del rol en el ámbito de destino. Para editar el catálogo, necesita gestión de roles y las capacidades afectadas en los sitios de sus asignaciones. Una persona no puede cambiar sus propias concesiones ni editar un rol que tiene asignado.
- El CMS firma el identificador del actor con la clave de atestación, el nonce de la base y la transacción. El runtime recibe acceso de escritura a las tablas con triggers. Las tablas derivadas, el catálogo y la auditoría se escriben a través del propietario de los triggers.

Quien recibe `users.manage` sin ser administrador global solo puede cambiar credenciales, correo o bloqueo de otras cuentas si estas carecen de concesiones globales, membresías de sitio y delegaciones vigentes de políticas. Una asignación protege la cuenta aunque esté bloqueada, pertenezca a un sitio archivado o su rol no conceda capacidades. Las cuentas con autoridad recuperan su acceso por correo. PostgreSQL aplica la misma regla bajo el bloqueo de autoridad y registra las altas, bajas y cambios de rol, correo, credenciales y bloqueo en `authorization_events`. Las operaciones de una persona registran su actor atestado. La automatización autenticada del CMS y las operaciones directas del propietario pueden dejar el actor vacío. El registro guarda el hecho del cambio de credenciales y excluye el hash, la sal y los tokens de recuperación.

La independencia editorial sigue dependiendo de que cada persona custodie su cuenta y su correo de recuperación. Los administradores globales, el propietario de PostgreSQL y el proceso que custodia la clave siguen en la raíz de confianza. Una cuenta preexistente a la que luego se conceda autoridad puede conservar credenciales conocidas por terceros. Al conferir acceso editorial, compruebe que la cuenta y el correo pertenecen a la persona prevista. La auditoría de autorización permite correlacionar cambios de cuenta y concesiones posteriores. El acceso de lectura directo a PostgreSQL sigue siendo sensible porque Payload persiste sus datos de recuperación en la tabla de cuentas.

**Riesgo residual de la delegación de cuentas (revisión de la ronda 2).** Quien reúna `users.manage`, `memberships.manage` y las capacidades de un rol de sitio sin ser administrador global puede fabricar una autoría «independiente»: retirar la membresía de un editor, cambiar su contraseña y concedérsela de nuevo, o crear una cuenta propia con ese rol. Cada paso queda en `authorization_events` con su actor, pero no se impide. La mitigación es de política: conceder `users.manage` y `memberships.manage` solo a administradores globales de confianza, nunca combinadas en una cuenta no administradora, y revisar «Cambios recientes de acceso». La separación en SQL (por ejemplo, impedir que una misma cuenta tenga ambas capacidades) queda como decisión pendiente del responsable técnico; la prueba `authorization.integration.ts` no la afirma.

Las delegaciones históricas de políticas conservan las capacidades de gestión de políticas y exposición declarativa. Las nuevas asignaciones pueden expresarse en roles de sitio. Conservar estos permisos durante la transición preserva la autoridad vigente y su evidencia.

## Publicación supervisada y directa

Esta propuesta amplía ADR-006 con una decisión de publicación directa. El administrador global puede publicar directamente un borrador vigente de un sitio activo. Para otros usuarios, las páginas requieren `pages.publish.direct` y la política vigente del sitio y perfil. Cada versión de política puede habilitar todos los perfiles o enumerar los permitidos. La opción de solo revisión impide aplicar la publicación directa de esa política. Las rondas supervisadas conservan el quórum, los requisitos de independencia y la política que fijó el envío.

Los eventos conservan modo, actor, versión exacta y, cuando autoriza la política, su ID. La huella inmutable de la revisión se comprueba antes de aplicar el snapshot y queda registrada en los eventos de ruta. Una publicación revisada conserva el último revisor de la ronda. Una directa registra revisor nulo. Una segunda comprobación en PostgreSQL vincula la ruta y su publicación en la misma transacción. El flujo declarativo y los medios mantienen sus revisiones gobernadas.

## Migración y recuperación

Se añade el catálogo con los presets Editor, Revisor y Publicador. La migración convierte cada concesión anterior a la referencia correspondiente y mantiene su auditoría. La segunda migración etiqueta la publicación histórica como revisada y completa las huellas de ruta a partir del registro de revisiones. Vincula el actor de las escrituras declarativas a la misma firma verificable. Coordine el cambio de aplicación y migración en la misma ventana por el nuevo formato de atestación.

La migración de auditoría de cuentas añade funciones y triggers. Utiliza las tablas y columnas existentes, y empieza a registrar cambios a partir de la instalación.

El down requiere una base desechable marcada por OID y caducidad. Si ya hay concesiones sin representación anterior o publicaciones directas, la recuperación operativa requiere un respaldo previo en otra base. Un enum configurable habría exigido DDL para agregar roles. Resolver derechos desde el JWT habría retrasado revocaciones y omitido los cambios entre sesiones. El registro relacional bajo el guard existente conserva el alcance transaccional y la revocación inmediata.
