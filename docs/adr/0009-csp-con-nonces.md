# 9. Política de contenido con nonces y páginas renderizadas por petición

Aceptada el 2026-12-20.

## Contexto

Una política de contenido que permite guiones en línea sin más no protege de la inyección de guiones.

## Decisión

Cada respuesta lleva un nonce irrepetible y solo se ejecutan los guiones que lo llevan (`packages/kernel/src/csp.ts`). Las tipografías se sirven desde la propia web.

## Consecuencias

Un guion inyectado no se ejecuta y la web no pide nada a terceros para pintarse. A cambio, las páginas se renderizan en cada petición (no hay HTML estático); la caché de lo leído del CMS lo compensa.
