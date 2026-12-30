# OTM

El panel del CMS busca itinerarios en el OTM, el sistema de operaciones, y los copia como días de una página. Es de **solo lectura**: nada de lo que se hace aquí cambia el OTM. Contrato en `packages/contracts/otm-v1.openapi.json`; código en `apps/api/src/modules/otm` y `apps/cms/src/admin/otm`.

## Quién hace qué

1. El editor busca desde el componente «Itinerario» de una página. Su navegador llama a la API con su token del panel.
2. La API (NestJS y Fastify) consulta el GraphQL del OTM con su propio acceso, limpia el texto y lo entrega con una forma estable.
3. El día elegido se guarda en Payload como contenido de la página, en borrador. La web lo muestra cuando se publica.

La web nunca llama al OTM: si el OTM se cae, las páginas publicadas siguen igual.

## Qué se lee

`GET /v1/otm/itineraries` entrega los itinerarios activos, en español, inglés o portugués, de la lista general del OTM: título, resumen, descripción y fecha de cambio. Quedan fuera los de reservas, los que alguien guardó solo para sí y los derivados de otro. No se piden reservas, pasajeros, proveedores ni costos.

En el OTM un itinerario es **un día o una actividad**, no un tour completo; los tours se componen en el CMS añadiendo varios. «Incluye» y «No incluye» están escritos dentro de la descripción del OTM: la API los separa cuando aparecen como encabezado, y el panel los enseña sin copiarlos.

Las fotos no se traen: falta confirmar con el equipo del OTM que sus direcciones son permanentes y que se pueden publicar.

## Configuración

Solo en la API:

| Variable                       | Qué es                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `OTM_URL`                      | Dirección del GraphQL (`https://otm.illapa.com/api/graphql`). Exige HTTPS       |
| `OTM_TOKEN`                    | Token fijo de solo lectura. Es lo preferible                                    |
| `OTM_USERNAME`, `OTM_PASSWORD` | Alternativa: una cuenta de servicio creada para la web, nunca la de una persona |
| `OTM_AUTH_SCHEME`              | Palabra que precede al token en `Authorization`. `JWT` si se deja vacía         |

El acceso debe poder leer itinerarios y nada más: que la API solo lea no limita lo que podría hacer quien robara la credencial.

## Comprobar al conectar

El módulo está probado contra un OTM simulado. En la aplicación real del OTM se comprobó, el 30 de diciembre de 2026, que su lista general usa esos mismos filtros, que busca por una parte del nombre sin distinguir mayúsculas y que las reglas que separan «Incluye» funcionan sobre 300 descripciones reales. Con el acceso propio hay que confirmar:

- que `OTM_AUTH_SCHEME` es `JWT` y no `Bearer`;
- que el total de itinerarios en español activos se parece al que muestra el OTM (ese día: 1283 en español, 165 en portugués y 109 en inglés).

## Si falla

- `503 otm_off`: falta `OTM_URL` o el acceso.
- `502 otm_denied`: el OTM no acepta el acceso. Con cuenta de servicio, la API no vuelve a intentarlo hasta pasados cinco minutos, para no bloquearla.
- `502 otm_failed`: el OTM no responde, o cambió su GraphQL. Hay dos intentos de diez segundos y un cortacircuitos (`apps/api/src/core/upstream.ts`).

El panel explica cada caso y el resto de la página se edita con normalidad.
