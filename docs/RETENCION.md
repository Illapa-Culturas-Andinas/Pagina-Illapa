# Retención de datos personales

Qué datos personales guarda la plataforma, dónde, cuánto tiempo y cómo se borran. Describe lo que hace el código hoy y los plazos decididos el 2026-12-20.

Este documento no es asesoría legal. Las referencias a la Ley N.º 29733 (Ley de Protección de Datos Personales del Perú), a su reglamento y a las normas del Libro de Reclamaciones deben confirmarse con un asesor legal antes de publicarse en una política de privacidad.

## Principio

La ley pide conservar los datos solo el tiempo necesario para la finalidad con que se recogieron, y borrarlos después. La plataforma lo aplica así: guarda lo mínimo, borra sola lo que tiene plazo y deja en manos del administrador lo que exige una decisión.

## Qué se guarda y cuánto

| Dato                            | Qué contiene                                                                                       | Dónde                          | Plazo                                         | Cómo se borra                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------- | ------------------------------------------------------------ |
| Consultas de la web             | Nombre, correo, mensaje y página de origen                                                         | Base de la API (`inquiry`)     | 365 días (`INQUIRY_RETENTION_DAYS`)           | Sola, cada hora, pasado el plazo; o a mano desde «Consultas» |
| Constancia de uso del asistente | Quién, cuándo, qué acción y sobre qué página; nunca el texto                                       | Base de la API (`assistant`)   | El mismo que las consultas                    | Sola, cada hora                                              |
| Claves de API                   | Empresa, permisos y último uso; de quién es, quién la creó y la anuló. De la clave, solo su huella | Base de la API (`access`)      | Sin plazo                                     | No hay borrado: se anulan                                    |
| Uso de la API                   | Qué hizo cada clave, cuántas veces y con qué resultado; una huella de la IP, nunca la IP           | Base de la API (`access`)      | 90 días                                       | Sola, cada hora                                              |
| Libro de reclamaciones          | Datos de identificación y contacto del consumidor, la reclamación y la respuesta                   | Base de la API (`claim`)       | Indefinido: no se borra                       | No hay borrado; ver abajo                                    |
| Cuentas del panel               | Nombre, correo, contraseña cifrada y clave de verificación en dos pasos                            | Base del CMS                   | Mientras la cuenta exista                     | El administrador elimina la cuenta                           |
| Registro de actividad           | Qué cuenta inició sesión, creó, editó, publicó o borró, y cuándo                                   | Base del CMS                   | Sin plazo                                     | No hay borrado                                               |
| Versiones de páginas            | Quién guardó cada versión                                                                          | Base del CMS                   | Las 25 últimas por página                     | Solas, al superar ese número                                 |
| Límites de peticiones           | Una huella de la IP del visitante, nunca la IP                                                     | Base de la API y del CMS       | Minutos u horas (lo que dura la ventana)      | Solas, cada minuto                                           |
| Direcciones que dan 404         | La ruta pedida, cuántas veces y cuándo; nada del visitante                                         | Base del CMS                   | 90 días sin pedirse; 14 si se pidió una vez   | Solas                                                        |
| Registros de los servicios      | Rutas, tiempos y códigos; sin IP ni cuerpos de peticiones                                          | Disco del servidor             | Hasta 50 MB por servicio                      | Rotación automática                                          |
| Respaldos locales               | Copia de todo lo anterior                                                                          | Volumen `backups` del servidor | Los 7 últimos (`BACKUP_KEEP`); de imágenes, 2 | Solos                                                        |
| Respaldos externos              | Copia cifrada de todo lo anterior                                                                  | Almacén S3                     | 90 días (regla de ciclo de vida del depósito) | La regla del depósito                                        |

Las reseñas de Google y de Tripadvisor no se guardan en ningún sitio.

## Lo que hay que saber de estos plazos

- **Las consultas solo se borran solas si ya se entregaron.** El borrado automático alcanza a las consultas cuyo aviso por correo salió bien. Sin servidor de correo configurado, o si un aviso falló, la consulta se queda hasta que un administrador la borre en el panel: la plataforma nunca borra en silencio algo que ventas quizá no ha visto.
- **Un dato borrado sigue en los respaldos** hasta que caduca el último que lo contiene. El plazo real de borrado es el de la tabla más el de los respaldos. Con 7 respaldos diarios locales, una semana más; con los externos, lo que diga la regla del depósito.
- **El libro de reclamaciones no se puede borrar** desde la plataforma. El reglamento del Libro de Reclamaciones obliga al proveedor a conservar las hojas durante un plazo mínimo; mientras ese plazo no se confirme y no exista un borrado posterior, se conservan indefinidamente.
- **El registro de actividad no tiene plazo.** Guarda datos de personal propio, no de clientes. Si se decide uno, hay que añadir su borrado.

## Derechos de las personas

Para atender una solicitud de acceso, rectificación o supresión:

- **Consulta de la web:** el administrador la busca y la borra en «Consultas». Desaparece de la base en el momento y de los respaldos al caducar.
- **Cuenta del panel:** el administrador la edita o la elimina en «Usuarios». Sus entradas en el registro de actividad se conservan sin vínculo a la cuenta; las que tratan de la propia cuenta (su alta, sus cambios) pueden conservar su nombre en el título.
- **Consulta que ya leyó otro sistema:** bórrela también allí. **Claves de API** muestra cuáles pueden leer leads.
- **Reclamación:** no se suprime mientras dure la obligación de conservarla; sí se puede entregar copia a su titular.

## Plazos decididos y por qué

- **Copia en el CRM y en otras empresas.** Quien tiene una clave con permiso para leer leads guarda su propia copia: borrar una consulta aquí no la borra allí, así que ese sistema necesita su propio plazo.
- **Uso de la API: 90 días.** Bastan para investigar un uso raro que se descubre tarde. No contiene lo que se buscó ni lo que se envió. El nombre del programador se guarda con su clave, que no se borra.
- **Consultas: 365 días.** Cubre una temporada completa de viajes: quien consulta puede reservar meses después y ventas necesita el hilo. Pasado un año, la consulta ya no sirve a la finalidad con que se recogió.
- **Respaldos externos: 90 días.** Bastante para descubrir un daño tardío en los datos y volver atrás, sin alargar más de tres meses la vida de un dato ya borrado.
- **Libro de reclamaciones: indefinido.** Conservar siempre cumple cualquier plazo mínimo que fije la norma. Antes de introducir un borrado hay que confirmar ese plazo con un asesor legal.
- **Registro de actividad: indefinido.** Son datos de personal propio y sirven para auditar quién publicó qué.

## Pendiente de asesoría legal

1. El plazo mínimo exacto de conservación del libro de reclamaciones y si conviene borrar al vencer.
2. Si corresponde inscribir los bancos de datos personales ante la autoridad de protección de datos.
3. El texto de la política de privacidad pública, que debe decir estos mismos plazos.
