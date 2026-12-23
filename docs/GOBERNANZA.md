# Gobernanza del repositorio

Quién revisa qué, qué protege `main` y dónde corre el CI.

## Dueños del código

`.github/CODEOWNERS` asigna revisor a cada ruta; GitHub lo añade solo a cada PR.

## Protección de `main`

El repositorio es público. GitHub exige en `main`:

- todo cambio entra por PR, con la aprobación de un dueño del código;
- los jobs `verify` y `platform` del CI en verde;
- sin push forzado ni borrado de la rama.

Los administradores pueden fusionar sin esperar la aprobación (por ejemplo, las actualizaciones de
Dependabot), pero no sin el CI en verde.

Además están activos el escaneo de secretos de GitHub y el bloqueo de los push que contienen uno,
junto con gitleaks y Trivy en el CI. Los PR de quien contribuye por primera vez desde un fork no
ejecutan el CI hasta que un administrador lo aprueba.

## Runner del CI

El CI, la publicación y el despliegue corren en los runners de GitHub (`ubuntu-latest`), gratuitos
y sin límite de minutos en un repositorio público: no dependen de ningún equipo encendido.

Para volver a un runner propio: registrarlo en Settings → Actions → Runners y crear la variable de
repositorio `CI_LINUX_RUNNER` con una de sus etiquetas. En un repositorio público, un runner propio
ejecutaría código de PR ajenos: solo con los PR de forks bloqueados. La tarea `platform` publica los
puertos 3000 a 3004: en ese equipo no puede haber otra plataforma en marcha mientras corre el CI.
