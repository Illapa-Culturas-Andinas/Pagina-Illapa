# 12. Se despliegan imágenes publicadas y firmadas, nunca construidas en el servidor

Aceptada el 2026-12-20.

## Contexto

Construir en el servidor hace que cada entorno ejecute algo distinto y que no se sepa qué código corre.

## Decisión

Una etiqueta `vX.Y.Z` publica las imágenes en el registro de GitHub con su inventario de componentes y firmadas con una clave propia. El servidor solo despliega imágenes con firma válida, fijadas por digest (`infrastructure/release`). Producción se despliega lanzando el flujo a mano.

## Consecuencias

Preproducción y producción ejecutan exactamente lo mismo y se puede volver a una versión anterior. A cambio, hay una clave de firma que custodiar. Se descartó la firma sin claves de Sigstore porque anota el nombre de un repositorio privado en un registro público, y los revisores obligatorios por entorno porque el plan gratuito de GitHub no los ofrece en repositorios privados.
