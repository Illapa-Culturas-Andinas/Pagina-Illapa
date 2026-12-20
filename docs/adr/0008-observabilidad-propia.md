# 8. Métricas en un Prometheus propio y trazas por OTLP

Aceptada el 2026-12-20.

## Contexto

Había que saber qué le pasa a la API en marcha sin atarse a un proveedor ni a una cuota.

## Decisión

La API se instrumenta con OpenTelemetry: registros JSON con identificador de petición, métricas que lee un Prometheus desplegado en el mismo servidor y trazas por OTLP a cualquier colector. Las alertas están en `infrastructure/observability`.

## Consecuencias

Sin coste por volumen y sin datos fuera del servidor. A cambio, Prometheus es un servicio más que mantener y, mientras no se decida a dónde avisan las alertas, hay que mirarlas.
