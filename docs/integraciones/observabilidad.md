# Observabilidad

Dos salidas de la API, ambas opcionales. Cómo leerlas: [Operación](../OPERACION.md).

| Qué      | Hacia dónde                                                               | Configuración                                                |
| -------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Métricas | Un Prometheus propio, en el mismo servidor, que las lee de `GET /metrics` | `METRICS_TOKEN`; sin él, la ruta responde 404                |
| Trazas   | Cualquier colector que hable OTLP por HTTP                                | `OTEL_EXPORTER_OTLP_ENDPOINT` y `OTEL_EXPORTER_OTLP_HEADERS` |

## Qué datos salen

Las métricas no salen del servidor. Las trazas llevan rutas, tiempos y códigos de respuesta; no llevan cuerpos de peticiones ni datos de visitantes. Si el colector es de un tercero, es lo único que recibe.

## Si falla

Si el colector no responde, la API sigue atendiendo y descarta esas trazas. Sin Prometheus no hay alertas: las reglas están en `infrastructure/observability/alerts.yml`.
