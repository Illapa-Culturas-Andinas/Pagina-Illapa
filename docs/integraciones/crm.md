# CRM

El CRM lee de la API los leads de la web: quién escribió, qué escribió, desde qué mercado y desde qué tour. No depende de ningún CRM concreto. Es una parte de la [API para otros sistemas](api.md): la referencia completa, con botón de prueba, está en `/docs`.

## Cómo se usa

```http
GET /v1/leads?limit=50
Authorization: Bearer <clave>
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
      "partner": null,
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

`siteId` filtra por mercado. Un lead aparece alrededor de un minuto después de recibirse. `source` es `null` en las consultas anteriores a este campo. `partner` es la empresa que envió el lead por la API, o `null` si llegó desde la web.

## Qué no incluye

- Quien pulsa WhatsApp o escribe directamente por correo no pasa por el formulario y no aparece aquí.
- `source` lo declara el navegador del visitante: es una referencia comercial, no un dato verificado.
- El libro de reclamaciones no se entrega al CRM.

## Datos personales

El CRM guarda su propia copia: borrar una consulta en el panel, o que venza su plazo, no la borra allí. Vea [RETENCION.md](../RETENCION.md).

## Configuración

Cree la clave en el panel, en **Claves de API**, con el permiso **Leer los leads**. `CRM_API_KEY`, la clave en la configuración del servidor, sigue valiendo para leer leads: cuando el CRM use la del panel, vacíela.

## Si falla

Con una clave incorrecta, anulada o caducada, la API responde `401 invalid_key`; sin base de datos, `503 capture_disabled`. Si el CRM deja de llamar, no se pierde nada mientras las consultas sigan guardadas: continúa desde su último `next`.
