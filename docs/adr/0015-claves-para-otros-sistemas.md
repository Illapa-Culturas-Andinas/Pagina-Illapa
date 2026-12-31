# 15. Otros sistemas entran con una clave propia, no con la del panel

Aceptada el 2026-12-30.

## Contexto

El CRM leía los leads con una clave escrita en la configuración del servidor. Ahora otras empresas necesitan leer los tours y enviar leads. Con una sola clave no se sabe quién llama, no se puede quitar el acceso a una sin cortar a las demás y todas pueden hacer lo mismo. Además, hacía falta una documentación donde sus desarrolladores probaran la API.

## Decisión

Cada sistema tiene su clave, creada en el panel, con permisos, mercados, caducidad y límite propios. Es una cadena al azar de 256 bits de la que se guarda la huella SHA-256: no hace falta un cifrado lento como el de las contraseñas, porque no hay nada que adivinar.

Todo pasa por la API, también el contenido: lo pide al CMS por su contrato público y lo entrega con una forma estable. Así el CMS no conoce a otras empresas y puede cambiar por dentro sin romperlas.

El contrato OpenAPI es la única fuente: de él salen los tipos, la validación y la página `/docs`. El visor es Scalar (licencia MIT), servido desde la propia API.

Se descartaron:

- **OAuth 2.0:** aporta cuando un sistema actúa en nombre de una persona. Aquí hablan dos servidores.
- **Abrir la API REST de Payload:** expone la estructura interna de las colecciones y ata a las demás empresas a ella.
- **Swagger UI:** no tiene interfaz en español.

## Consecuencias

Dar o quitar acceso ya no requiere tocar el servidor. A cambio, cada petición consulta la clave en la base, y sin base no se atiende a otros sistemas. Una clave perdida no se recupera: se crea otra. `CRM_API_KEY` sigue valiendo para leer leads, hasta que el CRM use una clave del panel.
