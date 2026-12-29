# Cloudflare Turnstile

Comprueba que quien envía un formulario público es una persona. Protege la solicitud de cotización (`POST /v1/inquiries`) y la hoja de reclamación (`POST /v1/claims`), y se suma a lo que ya había: orígenes permitidos, límite de envíos por visitante y campo trampa.

**Cómo funciona.** El navegador obtiene de Cloudflare una prueba de un solo uso y la web la envía en la cabecera `Turnstile-Token`. La API (`apps/api/src/core/human.policy.ts`) la confirma con Cloudflare y exige que sea de ese formulario y del dominio de la web que lo envía. Casi nadie ve nada: solo aparece una casilla cuando Cloudflare duda.

**Qué datos salen.** El navegador del visitante carga el guion de `challenges.cloudflare.com` cuando llega al segundo paso de la cotización o abre el libro de reclamaciones. La API solo manda la prueba: ni la IP ni lo escrito.

**Configuración.** En el `.env`, las dos claves del widget (Cloudflare → Turnstile):

| Variable               | Qué es                         | Quién la usa |
| ---------------------- | ------------------------------ | ------------ |
| `TURNSTILE_SITE_KEY`   | Clave del sitio, pública       | Las webs     |
| `TURNSTILE_SECRET_KEY` | Clave secreta, nunca en la web | La API       |

Sin ellas la comprobación está apagada. **Van siempre juntas**: con solo la secreta, la API rechaza todos los envíos. El widget debe incluir el dominio de cada web (y ninguno local en producción).

**Si falla.** Sin respuesta de Cloudflare la API contesta 503 y no registra nada; con una prueba que no vale, 403 `verification_failed`. En los dos casos el formulario conserva lo escrito y la cotización ofrece WhatsApp. Una clave secreta equivocada deja `turnstile secret rejected` en el registro de la API.
