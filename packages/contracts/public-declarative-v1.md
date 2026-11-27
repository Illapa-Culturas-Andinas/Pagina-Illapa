# Registros declarativos públicos v1 (TER-42)

Contrato 1.1.0, aditivo a TER-13. Tipos y validadores en `public-declarative-v1.ts`; esquema en `public-v1.openapi.json`; cliente en `public-v1.client.ts` (`getRecords`, `getRecord`).

`GET /public/v1/records?siteId=ter42-b&type=trail&page=1&limit=10` y `GET /public/v1/record?siteId=ter42-b&type=trail&id=12`.

| Parámetro | Valores |
| --- | --- |
| `siteId` | Sitio `active` incluido en `PUBLIC_READ_SITE_IDS` |
| `type` | Clave estable del tipo: minúsculas, números y guiones, hasta 48 caracteres |
| `id` | Identificador del registro, entero positivo como texto |
| `page`, `limit` | 1–100 y 1–25 (10 por defecto) |

Un registro aparece solo si su revisión exacta fue aprobada y publicada, sin retirada ni archivo posteriores, y la versión del tipo de esa revisión está habilitada por una decisión de exposición vigente. Cada elemento trae `id`, `typeVersion` y `fields`: los atributos marcados como públicos que tienen valor, en el orden de la versión, como `{ key, label, type, value }`. `value` es texto (`text`, `textarea`, `select`, `date` en `AAAA-MM-DD`), entero o booleano según `type`. Etiquetas y valores son texto plano; no interpretarlos como HTML. Los atributos privados nunca se envían.

Mismas cabeceras y errores que el resto de v1: `private, no-store, max-age=0`, `noindex, nofollow`; 400 para parámetros desconocidos, repetidos o mal formados; 404 para sitio no permitido, tipo desconocido, privado o retirado, o registro no visible; 503 si la huella de la copia publicada no coincide o se agota el presupuesto de lectura. Este contrato no asigna URL públicas ni autoriza indexación.
