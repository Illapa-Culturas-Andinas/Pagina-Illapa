# Asistente de contenidos

El chat del panel (**Asistente** y el botón «Revisar con el asistente») habla con un agente externo, el servicio [illapa-agent](https://github.com/Illapa-Culturas-Andinas/Illapa-agent), que corrige, crea y traduce páginas.

## Cómo funciona

1. El panel pide al CMS un token de minutos para el asistente (`GET /api/platform/token?scope=assistant`).
2. Con él llama a la API (`/v1/assistant/conversations`, contrato `packages/contracts/assistant-v1.openapi.json`, código en `apps/api/src/modules/assistant`).
3. La API anota la petición **antes** de enviarla (quién, qué acción, sobre qué conversación y página) y la reenvía al agente. Al terminar anota el resultado: estado, duración y si se guardó un borrador.
4. El agente lee y edita páginas en el CMS con un permiso delegado (`apps/cms/src/assistant/delegation.ts`), nunca con la sesión de la persona.

## Qué puede hacer el agente

El permiso dura diez minutos, deja de valer al cerrar sesión, actúa con los permisos de esa persona y solo abre estas rutas del CMS: leer la cuenta, listar y leer páginas, crear y guardar **borradores**, copiar una página a otro sitio (la copia nace como borrador), y leer la descripción de los campos y los sitios, plantillas y categorías donde esa persona puede crear. No puede publicar, ni siquiera con la cuenta de un administrador.

## Qué datos salen

Al agente llegan los mensajes del chat y el contenido de las páginas que la persona puede ver. La plataforma no guarda el texto de los mensajes; guarda la constancia de uso, que se borra junto con las consultas pasado `INQUIRY_RETENTION_DAYS`.

## Configuración

| Variable                  | Dónde | Qué hace                                                     |
| ------------------------- | ----- | ------------------------------------------------------------ |
| `ASSISTANT_URL`           | API   | Dirección del agente. Vacía: el chat aparece desactivado.    |
| `ASSISTANT_MESSAGE_LIMIT` | API   | Mensajes por persona y hora (60). Al superarlo responde 429. |

## Desplegarlo junto a la plataforma

`infrastructure/release/compose.asistente.yaml` añade el agente a la red interna (sin puerto publicado):
crea su rol y su base `illapa_agent` (`infrastructure/database/asistente.sql`), aplica su esquema y lo
arranca. En el `.env` del servidor:

```
COMPOSE_FILE=compose.yaml:infrastructure/release/compose.asistente.yaml
ASSISTANT_IMAGE=illapa-agent:<commit>     # docker build -t illapa-agent:<commit> . en Illapa-agent
ASSISTANT_URL=http://assistant:8100
DB_AGENT_PASSWORD=<openssl rand -hex 32>
ASSISTANT_MODEL=openai:gpt-6.2-sol
ASSISTANT_TEMPERATURE=none
OPENAI_API_KEY=<clave de platform.openai.com>
```

`ASSISTANT_MODEL` elige el modelo en formato `proveedor:modelo` (por defecto `anthropic:claude-sonnet-5-5`, con
`ANTHROPIC_API_KEY`). Los modelos de razonamiento de OpenAI no admiten temperatura: con ellos,
`ASSISTANT_TEMPERATURE=none`. Añada `compose.asistente.yaml` a `COMPOSE_FILE` solo con la clave ya definida: sin
ella el asistente no arranca (el cliente de OpenAI la exige al crearse) y, como el despliegue espera a que todos
los servicios estén sanos, cada despliegue fallaría y volvería a la versión anterior. Una suscripción de ChatGPT
Plus no sirve: hace falta una clave de API con su propia facturación. `ASSISTANT_MEMORY` es su tope de memoria
(768 MB). Sus conversaciones no entran en los respaldos de la plataforma.

### Actualizarlo

Cada cambio en `main` de Illapa-agent publica su imagen, y el resumen de esa ejecución (Actions → Imagen) da la línea `ASSISTANT_IMAGE=…@sha256:…`. Póngala en `infrastructure/release/asistente.env`, en un PR de este repositorio: el siguiente despliegue la escribe en el `.env` de cada instancia y cambia el asistente. Una instancia sin `compose.asistente.yaml` no la usa. Si la imagen no arranca sana, vuelve la anterior.

El paquete de esa imagen es privado. Una sola vez, en su página de GitHub: Package settings → Manage Actions access → añadir `Pagina-Illapa` con permiso de lectura. Sin él, el despliegue falla al bajarla y vuelve a la versión anterior.

## Si falla

Sin `ASSISTANT_URL`, o sin base donde dejar constancia, la API responde `assistant_off` y el chat se muestra desactivado. Si el agente no responde, el chat muestra el error y nada cambia en las páginas.
