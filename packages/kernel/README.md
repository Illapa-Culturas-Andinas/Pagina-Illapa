# @platform/kernel

Utilidades puras que usan más de una aplicación (web, CMS, API y servicio de imágenes). Sin dependencias: solo Node.
Si algo sirve a más de un lugar, vive aquí y se importa; las aplicaciones nunca importan unas de otras.

| Módulo                        | Qué ofrece                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `@platform/kernel/secret`     | Comparación en tiempo constante y comprobación del token `Bearer`.                                                       |
| `@platform/kernel/token`      | Tokens de servicio de vida corta (JWT HS256) entre CMS y API.                                                            |
| `@platform/kernel/rate-limit` | Límite de peticiones por ventana fija: en memoria y compartido en una base, y la IP de origen tras proxies de confianza. |
| `@platform/kernel/csp`        | Política de contenido: nonce por respuesta y guiones solo con nonce.                                                     |
| `@platform/kernel/env`        | Lectura de listas y direcciones desde variables de entorno.                                                              |
| `@platform/kernel/smtp`       | Servidor de correo saliente (`SMTP_*`) en una sola forma para CMS y API.                                                 |
| `@platform/kernel/images`     | Acuerdo entre el CMS y el servicio de imágenes: dirección pública de cada imagen y lo que se firma.                      |

Se compila a `dist/` al instalar (`prepare`). Tras cambiar su código: `pnpm --filter @platform/kernel build`.
