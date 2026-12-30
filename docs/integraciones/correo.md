# Correo saliente

Un servidor SMTP cualquiera, el mismo para el CMS y la API, leído de una sola forma (`packages/kernel/src/smtp.ts`).

## Qué se envía

| Correo                                         | Quién lo envía | A quién                                               |
| ---------------------------------------------- | -------------- | ----------------------------------------------------- |
| Enlace de «¿Olvidó su contraseña?»             | CMS            | La cuenta del panel que lo pide                       |
| Código de verificación en dos pasos            | CMS            | La cuenta que entra o que la activa                   |
| Invitación: enlace para crear la contraseña    | CMS            | Cada cuenta nueva, también la del principal           |
| Cambio de correo: enlace para confirmarlo      | CMS            | El correo nuevo de la cuenta                          |
| Cambio de correo: avisos                       | CMS            | El correo anterior, al pedirlo y al completarse       |
| Aviso de cada consulta de la web               | API            | `INQUIRY_NOTIFY_TO`                                   |
| Copia de la hoja de reclamación y su respuesta | API            | El consumidor, con copia oculta a `INQUIRY_NOTIFY_TO` |

## Qué datos salen

Por el servidor de correo pasan los datos de contacto y el texto de las consultas y de las reclamaciones. Elija un proveedor con el que pueda firmar un encargo de tratamiento de datos.

## Configuración

`SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM`. `INQUIRY_NOTIFY_TO` admite varios correos separados por comas. `CLAIM_PROVIDER` pone en la copia de la reclamación la razón social, el RUC y el domicilio.

### Con el proveedor de correo del dominio

Envíe desde el proveedor que ya recibe el correo del dominio (el que dice su registro MX): su SPF ya lo autoriza y no hay que tocar el DNS. Con **Titan** (`mx1.titan.email`):

1. Cree un buzón solo para la plataforma y active en su configuración el acceso de aplicaciones de terceros. Si el buzón tiene verificación en dos pasos, genere una contraseña de aplicación.
2. Configúrelo desde el despliegue (abajo) o a mano en el `.env` del servidor: `SMTP_HOST=smtp.titan.email`, `SMTP_PORT=587`, y el buzón y su contraseña como en el paso 3 de abajo. Las cuentas de Titan alojadas en la Unión Europea usan otro servidor: mírelo en su webmail.

### Desde el despliegue

El `.env` de verdad vive solo en el servidor y no se sube al repositorio. Para no editarlo a mano, el despliegue lo completa con dos piezas:

- `infrastructure/release/correo.<instancia>.env`, con el nombre de la carpeta de la instancia (`correo.illapa.env` para `/srv/illapa`): servidor, puerto, buzón y remitente, con su historial en el repositorio. Nunca la contraseña.
- El secreto `PRODUCTION_SMTP_PASSWORD` del repositorio, en GitHub: Settings → Secrets and variables → Actions → «New repository secret». Sin comillas simples ni barras invertidas. Igual, y opcional, `PRODUCTION_PRINCIPAL_ADMIN_EMAIL`: el correo del administrador principal, que no se escribe en un repositorio público.
- El secreto `PRODUCTION_INQUIRY_NOTIFY_TO`, opcional: los correos que reciben los avisos de los formularios, separados por comas. Para cambiarlos, edite el secreto y vuelva a desplegar.

Con el secreto creado, cada despliegue escribe las cinco variables `SMTP_*` en el `.env` de las instancias que tienen archivo y sustituye las que hubiera; lo demás no cambia. Cada instancia es una marca: la que no tiene archivo no se toca, y la que lo tiene con `SMTP_HOST` vacío queda sin correo. Sin el secreto no se toca el correo del servidor. Si la versión no arranca sana, vuelve también el correo anterior. La primera vez guarda en el servidor, en `.env.correo-anterior`, la configuración que había; bórrelo cuando no lo necesite, porque contiene secretos. Para aplicar una contraseña nueva sin esperar a un cambio en `main`: Actions → Publicación → «Run workflow» con la versión en marcha. El segundo servidor usa `STAGING_SMTP_PASSWORD`, si existe.

### Con un buzón del hosting (cPanel)

Solo si el correo del dominio está en ese hosting; si no, el SPF no lo autoriza.

1. En cPanel, **Cuentas de correo**, cree un buzón solo para la plataforma (por ejemplo `no-reply@` su dominio) con una contraseña larga.
2. En «Conectar dispositivos» de ese buzón está el servidor de salida. Use el puerto **587**: muchos servidores en la nube tienen cerrada la salida por los puertos 25 y 465.
3. En el `.env` del servidor de la plataforma, sin subirlo al repositorio:

   ```
   SMTP_HOST=<servidor de salida que muestra cPanel>
   SMTP_PORT=587
   SMTP_USER=<el buzón completo>
   SMTP_PASSWORD=<su contraseña>
   SMTP_FROM=<el mismo buzón>
   ```

4. `docker compose up -d cms api` aplica el cambio.
5. Compruebe el envío: en el panel, **Mi cuenta**, «Activar por correo». Si el código llega, el correo funciona. En cPanel, «Email Deliverability» dice si SPF y DKIM del dominio son correctos; sin ellos los mensajes pueden acabar en no deseados.

### Exigir los dos pasos a todas las cuentas

Con el envío ya comprobado, `TWO_FACTOR_REQUIRED=true` exige un código a todas las cuentas: a quien no use una aplicación le llega por correo. Tenga al menos un administrador con aplicación de autenticación: si el correo cae, es quien puede entrar. Sin `SMTP_HOST` y con esa variable el CMS no arranca, para no dejar a todos fuera sin aviso.

## Si falla

Sin `SMTP_HOST` no se envía nada y todo lo demás funciona: las consultas y las reclamaciones se guardan igual y se ven en el panel. El aviso de una consulta sale de una cola aparte (`apps/api/src/modules/inquiry/inquiry.job.ts`), después de guardarla: un envío fallido no hace fallar el formulario del visitante. Una cuenta con la verificación por correo activa no puede entrar mientras el correo no salga: un administrador la restablece desde la ficha del usuario o, si nadie puede entrar, se quita `TWO_FACTOR_REQUIRED` y se reinicia el CMS.
