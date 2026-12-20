# 11. Los respaldos salen del servidor cifrados con una clave que él no puede abrir

Aceptada el 2026-12-20.

## Contexto

Un respaldo en el mismo servidor no sobrevive a su pérdida, y uno legible en un almacén ajeno expone datos personales.

## Decisión

Cada respaldo se cifra con una clave pública (`age`) y se sube a un almacén S3 (Backblaze B2). La clave privada se guarda fuera del servidor y solo se usa para restaurar (`infrastructure/backup`).

## Consecuencias

Quien entre en el servidor o en el almacén no puede leer los respaldos. A cambio, perder la clave privada es perder los respaldos externos, y restaurar exige traerla a mano.
