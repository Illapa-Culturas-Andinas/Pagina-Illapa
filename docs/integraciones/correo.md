# Correo saliente

Un servidor SMTP cualquiera, el mismo para el CMS y la API, leído de una sola forma (`packages/kernel/src/smtp.ts`).

## Qué se envía

| Correo                                         | Quién lo envía | A quién                                               |
| ---------------------------------------------- | -------------- | ----------------------------------------------------- |
| Enlace de «¿Olvidó su contraseña?»             | CMS            | La cuenta del panel que lo pide                       |
| Aviso de cada consulta de la web               | API            | `INQUIRY_NOTIFY_TO`                                   |
| Copia de la hoja de reclamación y su respuesta | API            | El consumidor, con copia oculta a `INQUIRY_NOTIFY_TO` |

## Qué datos salen

Por el servidor de correo pasan los datos de contacto y el texto de las consultas y de las reclamaciones. Elija un proveedor con el que pueda firmar un encargo de tratamiento de datos.

## Configuración

`SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM`. `INQUIRY_NOTIFY_TO` admite varios correos separados por comas. `CLAIM_PROVIDER` pone en la copia de la reclamación la razón social, el RUC y el domicilio.

## Si falla

Sin `SMTP_HOST` no se envía nada y todo lo demás funciona: las consultas y las reclamaciones se guardan igual y se ven en el panel. El aviso de una consulta sale de una cola aparte (`apps/api/src/modules/inquiry/inquiry.job.ts`), después de guardarla: un envío fallido no hace fallar el formulario del visitante.
