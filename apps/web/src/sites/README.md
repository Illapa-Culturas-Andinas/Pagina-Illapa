# Identidad de mercado y configuración

Un sitio no equivale a un idioma ni a una copia del frontend. El registro tipado vive en `registry.ts`; las carpetas técnicas son `english/`, `spanish/` y `portuguese/`. Los códigos de idioma son `en`, `es` y `pt`.

El frontend ofrece tres rutas locales de demostración en una única instancia Next.js. El primer sitio nuevo será inglés. La separación por dominios, el aislamiento por Host y los despliegues independientes no están implementados. `andeancultures.com` e `illapaandeancultures.com` son candidatos sin aprobación; no se usan en canonical, sitemap o redirecciones. El contenido editorial futuro residirá en Payload; `src/i18n` contiene cadenas de interfaz.
