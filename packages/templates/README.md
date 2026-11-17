# Paquete de plantillas (reservado)

Hoy existe una única aplicación `apps/web`, reutilizada por todos los despliegues previstos. Sus plantillas viven en `apps/web/src/templates` para evitar un paquete compartido innecesario.
Si una segunda aplicación independiente necesita importar esas plantillas, se evaluará extraerlas aquí como paquete con contratos y pruebas.
Reservar una carpeta no significa instalar una dependencia.
