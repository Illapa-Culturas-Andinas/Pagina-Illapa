# Registros declarativos públicos v1 (TER-42)

Añadidos en el contrato 1.1.0, aditivo a TER-13; versión vigente 1.1.1. Tipos y validadores en `public-declarative-v1.ts`; esquema en `public-v1.openapi.json`; cliente en `public-v1.client.ts` (`getRecords`, `getRecord`).

`GET /public/v1/records?siteId=ter42-b&type=trail&page=1&limit=10` y `GET /public/v1/record?siteId=ter42-b&type=trail&id=12`.

| Parámetro | Valores |
| --- | --- |
| `siteId` | Sitio `active` incluido en `PUBLIC_READ_SITE_IDS` |
| `type` | Clave estable del tipo: minúsculas, números y guiones, hasta 48 caracteres |
| `id` | Identificador del registro: entero positivo de 32 bits como texto. Es la clave interna secuencial y revela el orden de creación; no es un token opaco ni un slug |
| `page`, `limit` | 1–100 y 1–25 (10 por defecto) |

Un registro aparece solo si su revisión exacta fue aprobada y publicada, sin retirada ni archivo posteriores, y la versión del tipo de esa revisión está habilitada por una decisión de exposición vigente. Cada elemento trae `id`, `typeVersion` y `fields`: los atributos marcados como públicos que tienen valor, en el orden de la versión, como `{ key, label, type, value }`. `value` es texto (`text`, `textarea`, `select`), fecha real `AAAA-MM-DD` (`date`, años 0001–9999), entero entre -2147483647 y 2147483647 (`integer`) o booleano (`boolean`); el cliente generado lo tipa como unión discriminada por `type`. El esquema JSON comprueba la forma de la fecha y el validador de ejecución rechaza además fechas imposibles. Etiquetas y valores son texto plano; no interpretarlos como HTML. Los atributos privados nunca se envían. Los tipos definen datos, no rutas, componentes ni composición.

Ejemplo sintético de un registro (validado por una prueba):

<!-- contract-example: PublicRecordV1 -->
```json
{
  "schemaVersion": 1,
  "siteId": "ter42-b",
  "type": "trail",
  "id": "12",
  "typeVersion": 1,
  "fields": [
    { "key": "title", "label": "Title", "type": "text", "value": "Development fixture trail" },
    { "key": "days", "label": "Days", "type": "integer", "value": 4 },
    { "key": "guided", "label": "Guided", "type": "boolean", "value": false },
    { "key": "checked", "label": "Checked", "type": "date", "value": "2026-02-28" }
  ]
}
```

Mismas cabeceras y errores que el resto de v1: `private, no-store, max-age=0`, `noindex, nofollow`; 400 para parámetros desconocidos, repetidos o mal formados; 404 para sitio no permitido, tipo desconocido, privado o retirado, o registro no visible; 503 si la huella de la copia publicada no coincide o se agota el presupuesto de lectura. Este contrato no asigna URL públicas ni autoriza indexación.
