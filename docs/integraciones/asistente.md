# Asistente de contenidos

El chat del panel (barra derecha, botón **Asistente**) y las propuestas en los campos hablan con un agente externo, el servicio [illapa-agent](https://github.com/Illapa-Culturas-Andinas/Illapa-agent), que corrige y crea páginas y escribe el SEO de cada mercado en su idioma, sin traducir el de otro.

## Cómo funciona

1. El panel pide al CMS un token de minutos para el asistente (`GET /api/platform/token?scope=assistant`).
2. Con él llama a la API (`/v1/assistant/conversations` para el chat y `/v1/assistant/suggestions` para los campos y `/v1/assistant/seo` para el SEO de una página entera; contrato `packages/contracts/assistant-v1.openapi.json`, código en `apps/api/src/modules/assistant`).
3. La API anota la petición **antes** de enviarla (quién, qué acción, sobre qué conversación y página) y la reenvía al agente. Al terminar anota el resultado: estado, duración y si se guardó un borrador.
4. El agente lee y edita páginas en el CMS con un permiso delegado (`apps/cms/src/assistant/delegation.ts`), nunca con la sesión de la persona.

Una sugerencia para un campo no pasa por el paso 4: el panel envía el texto del campo y los demás textos y datos de la página, y el agente devuelve una propuesta que solo se escribe si la persona la acepta. El SEO de una página funciona igual, con el modelo del chat: se envían sus textos (40 000 caracteres como mucho), la búsqueda principal y las notas internas del equipo, y cuenta como una sugerencia en el tope y en la constancia.

## Qué puede hacer el agente

El permiso dura diez minutos, deja de valer al cerrar sesión, actúa con los permisos de esa persona y solo abre estas rutas del CMS: leer la cuenta, listar y leer páginas, crear y guardar **borradores**, y leer la descripción de los campos y los sitios, plantillas y categorías donde esa persona puede crear. No puede publicar ni copiar páginas a otro sitio, ni siquiera con la cuenta de un administrador.

## Qué datos salen

Al agente llegan los mensajes del chat y el contenido de las páginas que la persona puede ver. La plataforma no guarda el texto de los mensajes; guarda la constancia de uso, que se borra junto con las consultas pasado `INQUIRY_RETENTION_DAYS`.

## Configuración

| Variable                     | Dónde | Qué hace                                                     |
| ---------------------------- | ----- | ------------------------------------------------------------ |
| `ASSISTANT_URL`              | API   | Dirección del agente. Vacía: el chat aparece desactivado.    |
| `ASSISTANT_MESSAGE_LIMIT`    | API   | Mensajes por persona y hora (60). Al superarlo responde 429. |
| `ASSISTANT_SUGGESTION_LIMIT` | API   | Sugerencias para campos, por persona y hora (300).           |

## Desplegarlo junto a la plataforma

`infrastructure/release/compose.asistente.yaml` añade el agente a la red interna (sin puerto publicado):
crea su rol y su base `illapa_agent` (`infrastructure/database/asistente.sql`), aplica su esquema y lo
arranca. En el `.env` del servidor:

```
COMPOSE_FILE=compose.yaml:infrastructure/release/compose.asistente.yaml
ASSISTANT_URL=http://assistant:8100
DB_AGENT_PASSWORD=<openssl rand -hex 32>
ASSISTANT_MODEL=openai:gpt-6.2-sol
OPENAI_API_KEY=<clave de platform.openai.com>
```

`ASSISTANT_MODEL` elige el modelo en formato `proveedor:modelo` (por defecto `anthropic:claude-sonnet-5-5`, con
`ANTHROPIC_API_KEY`). `ASSISTANT_TEMPERATURE` fija la temperatura; sin definir (o `none`) no se envía, como exigen
los modelos actuales de Anthropic y los de razonamiento de OpenAI. Las sugerencias usan el modelo pequeño del mismo proveedor, mucho más barato
(`openai:gpt-6-luna` o `anthropic:claude-haiku-5-5`); `ASSISTANT_SUGGESTION_MODEL` elige otro. Añada `compose.asistente.yaml` a `COMPOSE_FILE` solo con la clave ya definida: sin
ella el asistente no arranca (el cliente de OpenAI la exige al crearse) y, como el despliegue espera a que todos
los servicios estén sanos, cada despliegue fallaría y volvería a la versión anterior. Una suscripción de ChatGPT
Plus no sirve: hace falta una clave de API con su propia facturación. `ASSISTANT_MEMORY` es su tope de memoria
(768 MB). Sus conversaciones no entran en los respaldos de la plataforma.

### Actualizarlo

La imagen del asistente se publica con las demás, en este mismo repositorio: `publish.sh` la construye desde el commit de Illapa-agent fijado en `infrastructure/release/asistente.env`, la escanea y la firma, y `deploy.sh` la escribe en `ASSISTANT_IMAGE`. Para cambiar de versión, ponga ahí el commit completo de Illapa-agent en un PR. Una instancia sin `compose.asistente.yaml` no la usa. Si no arranca sana, vuelve la anterior.

Illapa-agent tiene que seguir siendo público: la publicación lo lee sin credenciales.

## Si falla

Sin `ASSISTANT_URL`, o sin base donde dejar constancia, la API responde `assistant_off` y el chat se muestra desactivado. Si el agente no responde, el chat muestra el error y nada cambia en las páginas. Cuando el fallo es del proveedor del modelo, dice cuál: cuenta de la API sin saldo (`assistant_credit`), clave rechazada (`assistant_key`) o proveedor saturado (`assistant_overloaded`).
