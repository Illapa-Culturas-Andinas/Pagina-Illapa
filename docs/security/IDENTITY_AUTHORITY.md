# Identidad y separación de funciones

TER-45 y TER-44 protegen la integridad de las identidades del CMS, sus sesiones y concesiones, las aprobaciones de revisiones exactas, las publicaciones y la auditoría que les da trazabilidad. El modelo considera a una cuenta delegada que puede acumular roles y a un proceso que tiene únicamente la credencial de conexión de `illapa_app`. Los límites de confianza abarcan el administrador global, el propietario de PostgreSQL y el proceso del CMS con la clave de atestación.

## Responsabilidades

| Responsabilidad | Control |
| --- | --- |
| Alta de cuentas y cambios del rol de sistema | Administrador global. El cambio de rol exige otro administrador y conserva al último administrador recuperable. La provisión inicial utiliza el servicio atestado. |
| Administración delegada de cuentas | `users.manage` efectiva para la consulta del directorio y el desbloqueo o la eliminación de cuentas sin asignaciones. |
| Recuperación de credenciales | Canje de token por correo y cambio por la propia cuenta. El administrador global conserva la capacidad de administrar credenciales. |
| Administración de accesos | `roles.manage` y `memberships.manage`, con comprobación de las capacidades a delegar en el ámbito de destino y prohibición de cambios propios. |
| Edición y revisión | Capacidades del sitio, versión exacta y actor distinto del autor en las decisiones de revisión. |
| Publicación | Capacidad correspondiente y reglas de la ronda. El administrador global puede publicar directamente en un sitio activo y la evidencia registra el modo directo con revisor nulo. |

## Amenazas y controles

| Amenaza | Control |
| --- | --- |
| Se acumula gestión de cuentas junto con gestión de accesos o permisos editoriales mediante roles, sitios o delegaciones distintos. | El cálculo del permiso efectivo suspende `users.manage` cuando existe cualquier capacidad asignada fuera de la lista de consulta compatible o una delegación vigente de políticas. La lista permite `users.manage`, `audit.read`, `pages.read` y `media.read`. La evaluación incluye los roles de ámbitos archivados. |
| Se retira una membresía temporalmente, se cambia la contraseña o el correo y se restituye el acceso. | El servidor y PostgreSQL reservan los cambios de credenciales y correo. La regla sigue aplicándose durante el intervalo sin asignaciones. |
| Se crea una segunda cuenta y después se le concede autoridad propia o mediante otro operador. | El alta se reserva al administrador global. La evidencia de altas delegadas históricas y de cambios delegados de correo o contraseña invalida la elegibilidad para obtener autoridad. Las concesiones existentes de esas cuentas dejan de producir permisos efectivos. El operador puede revocar las asignaciones conservadas. |
| Se intenta prolongar un acceso revocado, recuperar una cuenta con un token anterior o competir con una concesión concurrente. | El servidor resuelve permisos vigentes en cada operación. El cambio de correo o rol retira las sesiones anteriores y anula los tokens de recuperación. El cambio de contraseña anula el token de recuperación. Los cambios de identidad, roles, concesiones y delegaciones comparten el bloqueo de autoridad. |
| Se omite Payload y se intenta escribir como `illapa_app`. | Los triggers verifican las atestaciones e invariantes de cuenta, concesión y delegación. El runtime carece de privilegios para desactivar triggers o escribir directamente la auditoría. Los cambios autorizados guardan el actor cuando corresponde y registran el hecho de un cambio de credenciales sin guardar su secreto. |

## Cobertura histórica y límites de confianza

La separación conserva las filas de auditoría, las revisiones publicadas y las asignaciones de acceso. Para evaluar un cambio histórico se usa el rol que figura en el último evento de la cuenta del operador anterior a la operación. Para operadores anteriores a la auditoría se usa el rol anterior del primer evento posterior o su rol actual si carece de eventos de cuenta. Si existe un actor registrado y su rol no se puede establecer, el cambio se considera delegado. Las operaciones del propietario o servicio con actor vacío pertenecen a la raíz de confianza.

Una cuenta con evidencia de control delegado requiere una identidad nueva aprovisionada por un administrador global para volver a ejercer autoridad. Una rotación posterior de contraseña deja intacta la evidencia de control previo. Los administradores globales existentes conservan la autoridad de sistema. En instalaciones previas al registro de cambios pueden existir credenciales compartidas o conocidas por terceros sin evidencia disponible. Las publicaciones y aprobaciones anteriores requieren revisión de auditoría si se sospecha de ese periodo. La distinción entre dos identificadores de cuenta acredita separación de cuentas en el CMS. La separación entre personas depende de una verificación externa del titular y de que cada titular custodie sus credenciales y su correo.

El administrador global puede asignar autoridad y ejercer publicación directa con evidencia explícita. El propietario controla funciones, triggers y restauraciones. El proceso con la clave puede emitir atestaciones y los operadores con la credencial de lectura del runtime acceden a datos sensibles de autenticación. Estos accesos forman parte de la frontera operativa descrita en [Roles de PostgreSQL](DATABASE_ROLES.md).
