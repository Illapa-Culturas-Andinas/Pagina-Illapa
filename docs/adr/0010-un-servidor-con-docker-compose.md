# 10. Toda la plataforma en un solo servidor con Docker Compose

Aceptada el 2026-12-20.

## Contexto

Se valoró repartir las webs en un alojamiento compartido y dejar el resto en un servidor propio.

## Decisión

La base, el CMS, la API, las tres webs, los respaldos y el proxy con TLS corren en un único servidor (VPS de 16 GB) con `compose.yaml` y `compose.edge.yaml`.

## Consecuencias

Un solo sitio que desplegar, vigilar y respaldar, y las webs hablan con el CMS por la red interna. A cambio, el servidor es un punto único de fallo: por eso cada servicio tiene tope de memoria y los respaldos salen cifrados fuera de él.
