# Retención de datos personales

Qué datos personales guarda la plataforma, dónde, cuánto tiempo y cómo se borran. Describe lo que hace el código hoy; los plazos marcados como **por decidir** los fija el responsable del tratamiento.

Este documento no es asesoría legal. Las referencias a la Ley N.º 29733 (Ley de Protección de Datos Personales del Perú), a su reglamento y a las normas del Libro de Reclamaciones deben confirmarse con un asesor legal antes de publicarse en una política de privacidad.

## Principio

La ley pide conservar los datos solo el tiempo necesario para la finalidad con que se recogieron, y borrarlos después. La plataforma lo aplica así: guarda lo mínimo, borra sola lo que tiene plazo y deja en manos del administrador lo que exige una decisión.

## Qué se guarda y cuánto

| Dato                            | Qué contiene                                                                     | Dónde                          | Plazo                                                 | Cómo se borra                                                |
| ------------------------------- | -------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------ |
| Consultas de la web             | Nombre, correo y mensaje                                                         | Base de la API (`inquiry`)     | **Por decidir** (`INQUIRY_RETENTION_DAYS`)            | Sola, cada hora, pasado el plazo; o a mano desde «Consultas» |
| Constancia de uso del asistente | Quién, cuándo, qué acción y sobre qué página; nunca el texto                     | Base de la API (`assistant`)   | El mismo que las consultas                            | Sola, cada hora                                              |
| Libro de reclamaciones          | Datos de identificación y contacto del consumidor, la reclamación y la respuesta | Base de la API (`claim`)       | Sin plazo: no se borra                                | No hay borrado; ver abajo                                    |
| Cuentas del panel               | Nombre, correo, contraseña cifrada y clave de verificación en dos pasos          | Base del CMS                   | Mientras la cuenta exista                             | El administrador elimina la cuenta                           |
| Registro de actividad           | Qué cuenta inició sesión, creó, editó, publicó o borró, y cuándo                 | Base del CMS                   | Sin plazo                                             | No hay borrado                                               |
| Versiones de páginas            | Quién guardó cada versión                                                        | Base del CMS                   | Las 25 últimas por página                             | Solas, al superar ese número                                 |
| Límites de peticiones           | Una huella de la IP del visitante, nunca la IP                                   | Base de la API y del CMS       | Minutos u horas (lo que dura la ventana)              | Solas, cada minuto                                           |
| Registros de los servicios      | Rutas, tiempos y códigos; sin IP ni cuerpos de peticiones                        | Disco del servidor             | Hasta 50 MB por servicio                              | Rotación automática                                          |
| Respaldos locales               | Copia de todo lo anterior                                                        | Volumen `backups` del servidor | Los 7 últimos (`BACKUP_KEEP`)                         | Solos                                                        |
| Respaldos externos              | Copia cifrada de todo lo anterior                                                | Almacén S3                     | **Por decidir** (regla de ciclo de vida del depósito) | La regla del depósito                                        |

Las reseñas de Google y de Tripadvisor no se guardan en ningún sitio.

## Lo que hay que saber antes de fijar los plazos

- **Las consultas solo se borran solas si ya se entregaron.** El borrado automático alcanza a las consultas cuyo aviso por correo salió bien. Sin servidor de correo configurado, o si un aviso falló, la consulta se queda hasta que un administrador la borre en el panel: la plataforma nunca borra en silencio algo que ventas quizá no ha visto.
- **Un dato borrado sigue en los respaldos** hasta que caduca el último que lo contiene. El plazo real de borrado es el de la tabla más el de los respaldos. Con 7 respaldos diarios locales, una semana más; con los externos, lo que diga la regla del depósito.
- **El libro de reclamaciones no se puede borrar** desde la plataforma. El reglamento del Libro de Reclamaciones obliga al proveedor a conservar las hojas durante un plazo mínimo; mientras ese plazo no se confirme y no exista un borrado posterior, se conservan indefinidamente.
- **El registro de actividad no tiene plazo.** Guarda datos de personal propio, no de clientes. Si se decide uno, hay que añadir su borrado.

## Derechos de las personas

Para atender una solicitud de acceso, rectificación o supresión:

- **Consulta de la web:** el administrador la busca y la borra en «Consultas». Desaparece de la base en el momento y de los respaldos al caducar.
- **Cuenta del panel:** el administrador la edita o la elimina en «Usuarios». Sus entradas en el registro de actividad se conservan sin vínculo a la cuenta; las que tratan de la propia cuenta (su alta, sus cambios) pueden conservar su nombre en el título.
- **Reclamación:** no se suprime mientras dure la obligación de conservarla; sí se puede entregar copia a su titular.

## Por decidir

1. Días que se conservan las consultas (`INQUIRY_RETENTION_DAYS`). Mientras esté vacío, no se borra ninguna.
2. Días que se conservan los respaldos externos (regla del depósito).
3. Plazo legal exacto de conservación del libro de reclamaciones y qué se hace al vencer.
4. Si el registro de actividad debe tener plazo.
5. Si corresponde inscribir los bancos de datos personales ante la autoridad de protección de datos.
