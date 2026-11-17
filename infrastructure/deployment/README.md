# Arquitectura de despliegue de mercados — pendiente

`markets/english`, `markets/spanish` y `markets/portuguese` documentan despliegues previstos del MISMO código Next.js.
Objetivo: versionado, configuración de dominio, secretos, monitoreo, liberación y rollback independientes por sitio.
El CMS Payload y PostgreSQL serán dependencias comunes de Illapa, por lo que el frontend debe probar tolerancia a fallos y caché.

**Estado:** solo directorios y documentación. Ningún workflow despliega a illapa.com ni a dominios candidatos.
