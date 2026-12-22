# Gobernanza del repositorio

Quién revisa qué, qué protege el CI y qué no se puede activar todavía.

## Dueños del código

`.github/CODEOWNERS` asigna revisor a cada ruta; GitHub lo añade solo a cada PR. Quien fusiona
comprueba que el dueño aprobó: hoy GitHub no lo exige por sí mismo (vea «Bloqueos»).

## Bloqueos por el plan de GitHub

El repositorio es privado y la organización usa el plan gratuito. Con esa combinación GitHub no
permite:

| Función                                                   | Qué se hace mientras tanto                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Proteger `main` (PR obligatorio, revisiones, CI en verde) | Se cumple por acuerdo: nadie hace push a `main`; se fusiona con el CI en verde y la aprobación de un dueño. |
| Exigir la aprobación de CODEOWNERS                        | Igual: lo comprueba quien fusiona.                                                                          |
| CodeQL y escaneo de secretos de GitHub                    | gitleaks y Trivy corren en el CI; Dependabot abre los PR de actualización.                                  |

Para quitar el bloqueo: pasar la organización a GitHub Team (la protección de ramas y CODEOWNERS
obligatorio vienen incluidos; CodeQL y el escaneo de secretos en privado necesitan además GitHub
Advanced Security) o hacer público el repositorio. Al activarlo, exigir en `main`: PR, una
aprobación de un dueño, los jobs `verify` y `platform` en verde y prohibir el push forzado.

## Runner del CI

El CI, la publicación y el despliegue corren en los runners de GitHub (`ubuntu-latest`): no dependen
de ningún equipo encendido. Cada PR y cada cambio en `main` gastan minutos de GitHub Actions (las dos tareas del
CI y, en `main`, la publicación); el plan gratuito incluye 2000 minutos al mes en repositorios privados, y el
consumo se ve en Settings → Billing.

Para volver a un runner propio: registrarlo en Settings → Actions → Runners y crear la variable de
repositorio `CI_LINUX_RUNNER` con una de sus etiquetas. La tarea `platform` publica los puertos 3000
a 3004: en ese equipo no puede haber otra plataforma en marcha mientras corre el CI.
