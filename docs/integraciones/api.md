# API para otros sistemas

Con esta API, un CRM, una agencia u otra plataforma lee los tours y el contenido publicado, recibe los leads de la web y envía los suyos. La guía para sus desarrolladores está en la propia API, en `/docs` (`https://<dominio de la API>/docs`): explica cada endpoint, deja probarlo con una clave y da la especificación OpenAPI en `/docs/openapi.json`, para importarla en Postman o generar un cliente. Esta página es para quien administra la plataforma.

Contrato en `packages/contracts/integrations-v1.openapi.json`; código en `apps/api/src/modules/keys`, `apps/api/src/modules/content`, `apps/api/src/modules/leads` y `apps/api/src/modules/docs`. La documentación sale del contrato, y las peticiones se validan contra él: no se pueden contradecir.

## Endpoints

| Endpoint                               | Qué hace                                       | Permiso         |
| -------------------------------------- | ---------------------------------------------- | --------------- |
| `GET /v1/key`                          | Qué permite la clave                           | Cualquier clave |
| `GET /v1/sites`                        | Mercados, con su idioma y contacto             | `content:read`  |
| `GET /v1/categories`                   | Destinos, temas y tipos de tour                | `content:read`  |
| `GET /v1/tours` y `GET /v1/tours/{id}` | Tours: precio, itinerario, incluidos, imágenes | `content:read`  |
| `GET /v1/pages` y `GET /v1/pages/{id}` | Cualquier página publicada, con su contenido   | `content:read`  |
| `GET /v1/leads`                        | Leer los leads                                 | `leads:read`    |
| `POST /v1/leads`                       | Enviar un lead                                 | `leads:write`   |

Los borradores y las páginas ocultas a los buscadores no salen. Un cambio publicado tarda como mucho un minuto en verse.

## Dar acceso a una empresa

1. En el panel, **Claves de API → Crear una clave** (solo administradores). Marque solo los permisos y los mercados que necesite.
2. Copie la clave: se muestra una vez. Entréguela por un canal seguro.
3. Envíele la dirección de `/docs`.

Empiece con una clave **de prueba**: lee el contenido real, pero los leads que lee son inventados y los que envía no se guardan. Cuando su integración funcione, cree la real.

Para cambiar una clave, cree otra, espere a que la empresa la use y anule la anterior. Anular corta el acceso en la petición siguiente.

## Programadores del equipo

Quien pertenece a un área que usa la API crea sus claves en **Claves de API** y elige qué pueden hacer. Hay dos diferencias con un administrador: sus claves siempre caducan, y una clave real con `leads:read` recibe `403 needs_admin`, porque entrega datos de clientes. Para eso, un administrador la crea. Si la persona deja el área o se elimina su cuenta, sus claves se anulan.

## Vigilar el uso

**Uso de la API** muestra qué hizo cada clave en los últimos 90 días y avisa de lo que se sale de lo normal: claves probadas al azar, claves anuladas que se siguen usando, peticiones sin permiso, límites superados, descargas grandes de leads y claves usadas desde muchos orígenes. La tabla de avisos está en el [manual](../MANUAL.md). Las claves no se anulan solas por un aviso: decide el administrador.

## Seguridad

- De cada clave se guarda su huella SHA-256, nunca su valor. El prefijo (`api_live_`, `api_test_`) la hace reconocible si se filtra.
- Cada clave tiene su límite de peticiones por minuto. Una dirección que prueba claves equivocadas queda frenada a los 30 intentos por minuto.
- La API no admite estas claves desde el navegador de otra web (sin CORS): van en el servidor de cada empresa.
- El registro de la API anota qué clave hizo cada petición (`key`), quién la creó y quién la anuló; nunca su valor.
- La página de documentación no carga nada de terceros y solo puede hablar con esta API, así que una clave escrita en ella no puede salir hacia otro sitio. Tampoco se guarda al cerrar la página.

## Datos personales

`leads:read` entrega datos personales: déselo solo a sistemas propios o con contrato de tratamiento de datos. Vea [RETENCION.md](../RETENCION.md). Un lead que envía otra empresa se guarda como una consulta más, con el nombre de su clave («Enviada por»).

## Configuración

Las claves no necesitan variables: viven en la base de la API. Estas son las del resto:

| Variable            | Para qué                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `CMS_READER_SECRET` | Identifica a la API ante el CMS. Sin ella el CMS le aplica el límite de un visitante, y se queda corto con tráfico real |
| `API_PUBLIC_URL`    | Dirección que aparece en los ejemplos de `/docs`                                                                        |
| `API_DOCS_INTERNAL` | `true` añade a `/docs` los contratos internos (web y panel), sin botón de prueba. En producción, vacía                  |

## Si falla

| Respuesta                     | Qué revisar                                                                 |
| ----------------------------- | --------------------------------------------------------------------------- |
| `401 invalid_key`             | Clave mal copiada, anulada o caducada                                       |
| `403 insufficient_scope`      | A la clave le falta ese permiso: cree otra                                  |
| `403 needs_admin`             | Un programador pidió una clave real que lee leads: la crea un administrador |
| `403 site_denied`             | La clave no abarca ese mercado                                              |
| `429 rate_limited`            | Espere lo que diga `Retry-After`, o cree una clave con un límite mayor      |
| `503 content_off`             | Falta `CMS_BASE_URL` en la API                                              |
| `503 temporarily_unavailable` | El CMS o la base no responden; el registro de la API dice cuál              |
