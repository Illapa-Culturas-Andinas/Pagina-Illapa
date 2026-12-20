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

El CI corre en un runner propio porque las tareas usan Docker y el plan gratuito limita los
minutos de los runners de GitHub en repositorios privados. La variable de repositorio
`CI_LINUX_RUNNER` (valor `Linux`) lo selecciona; sin ella, el CI usa `ubuntu-latest`.

| Runner                | Dónde está                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `illapa-ci-linux-wsl` | Equipo `DESKTOP-ELSGNH4`, WSL Ubuntu, carpeta `~/actions-runner-illapa` |

- Arrancar, detener y ver el estado, dentro de WSL: `~/actions-runner-illapa/illapa-runner.sh start|stop|status`.
- No arranca solo: tras reiniciar el equipo o WSL hay que lanzarlo.
- La tarea `platform` publica los puertos 3000 a 3004 y reconstruye las imágenes `platform-*:local`:
  la plataforma local de ese equipo debe estar detenida (`docker compose stop`) mientras corre el CI.

Para eliminarlo: Settings → Actions → Runners → `illapa-ci-linux-wsl` → Remove, y borrar la
carpeta `~/actions-runner-illapa`. Si no queda ningún runner propio, borrar también la variable
`CI_LINUX_RUNNER` para que el CI use los runners de GitHub.
