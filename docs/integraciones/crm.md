# CRM

El CRM lee de la API los leads de la web: quién escribió, qué escribió, desde qué mercado y desde qué tour. Es de solo lectura y no depende de ningún CRM concreto. Contrato en `packages/contracts/leads-v1.openapi.json`; código en `apps/api/src/modules/leads`.

## Cómo se usa

```http
GET /v1/leads?limit=50
Authorization: Bearer <CRM_API_KEY>
```

```json
{
  "version": "1",
  "items": [
    {
      "id": "7c0e…",
      "siteId": "illapa-es",
      "name": "Persona de ejemplo",
      "email": "persona@example.test",
      "message": "¿Hay salida en mayo?",
      "source": { "path": "/tours/culturales/cusco-7-dias/", "title": "Cusco 7 días", "tour": true },
      "createdAt": "2026-12-28T17:00:00.000Z"
    }
  ],
  "next": "1798477200000000_7c0e…",
  "more": false
}
```

1. La primera llamada va sin `after`.
2. Se guarda `next` y se envía como `after` en la siguiente. Si `more` es `true`, se vuelve a llamar enseguida.
3. `id` no cambia: sirve para no duplicar el lead.

`siteId` filtra por mercado. Un lead aparece alrededor de un minuto después de recibirse. `source` es `null` en las consultas anteriores a este campo.

## Qué no incluye

- Quien pulsa WhatsApp o escribe directamente por correo no pasa por el formulario y no aparece aquí.
- `source` lo declara el navegador del visitante: es una referencia comercial, no un dato verificado.
- El libro de reclamaciones no se entrega al CRM.

## Datos personales

El CRM guarda su propia copia: borrar una consulta en el panel, o que venza su plazo, no la borra allí. Vea [RETENCION.md](../RETENCION.md).

## Configuración

`CRM_API_KEY`, solo en la API y en el servidor del CRM: 32 caracteres o más (`openssl rand -hex 32`). Para cambiarla, ponga una nueva y reinicie la API; la anterior deja de valer.

## Si falla

Sin la clave, la API responde `503 leads_off`. Con una clave incorrecta, `403 forbidden`. Si el CRM deja de llamar, no se pierde nada mientras las consultas sigan guardadas: continúa desde su último `next`.
