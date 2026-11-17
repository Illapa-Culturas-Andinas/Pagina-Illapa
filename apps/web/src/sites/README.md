# Identidad de mercado y configuración

Un sitio no equivale a una carpeta de artículos ni a una copia del frontend.

- `en/`: piloto inglés. `andeancultures.com` es candidato, no destino aprobado.
- `es/`: español, actualmente publicado en `illapa.com/es/`.
- `pt/`: portugués, actualmente publicado en `illapa.com/pt/`.
- `registry.ts`: catálogo tipado de sitios y variantes de portada.

El código actual sigue ofreciendo tres rutas locales en una única instancia Next.js. La separación real por dominios, el aislamiento por Host y los despliegues independientes NO están implementados aún.
No utilizar dominios candidatos para canonical, sitemap o redirecciones.
El contenido de cada mercado residirá en Payload; `src/i18n` contiene únicamente cadenas de interfaz.
