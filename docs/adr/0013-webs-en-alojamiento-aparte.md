# 13. Las webs en un alojamiento aparte y el resto en el servidor

Aceptada el 2026-12-28. Sustituye en parte a la [10](0010-un-servidor-con-docker-compose.md): las webs salen del servidor.

## Contexto

La empresa ya paga un alojamiento con Node.js y quiere publicar allí las webs de cada mercado, y reservar el servidor para el CMS, la API y la base.

## Decisión

Las tres webs corren en el alojamiento, una aplicación de Node.js por mercado. El CMS, la API, PostgreSQL y los respaldos siguen en el servidor con Docker Compose. Se instala la misma web de la imagen firmada ([12](0012-versiones-firmadas.md)), no una construida allí.

## Consecuencias

Una caída de las webs no afecta al panel, y el servidor queda más libre. A cambio, cada lectura del contenido cruza Internet en lugar de la red interna: si el servidor o el CMS caen, las webs solo sirven lo que tengan en caché. Hay dos sitios que vigilar, y el alojamiento compartido limita memoria, procesos y número de archivos.
