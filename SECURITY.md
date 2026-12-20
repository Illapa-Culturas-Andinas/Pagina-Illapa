# Seguridad

## Reportar una vulnerabilidad

No abra una incidencia ni un PR con los detalles. Escriba en privado a un administrador del
repositorio (hoy, @leonardo007-code) con:

- qué servicio afecta (web, CMS o API) y en qué versión o commit;
- los pasos para reproducirla y el impacto que le ve;
- si ya se usó o se hizo pública.

Respondemos en un máximo de 3 días hábiles. Si hay un secreto expuesto, se rota primero y se
investiga después.

## Qué versiones se corrigen

Solo la rama `main`, que es la que se despliega.

## Qué comprueba el CI en cada PR

| Comprobación                                              | Herramienta                 |
| --------------------------------------------------------- | --------------------------- |
| Dependencias de producción con avisos de seguridad        | `pnpm audit --prod`         |
| Secretos en el código y en todo el historial              | gitleaks (`.gitleaks.toml`) |
| Vulnerabilidades altas y críticas con arreglo en imágenes | Trivy                       |
| Dependencias y acciones al día                            | Dependabot (PR semanales)   |

Las acciones de GitHub y las imágenes base van fijadas por hash, no por etiqueta.

## Secretos

Solo en variables de entorno (`.env`, que Git ignora) o en los secretos del entorno de despliegue;
nunca en el repositorio, en las pruebas ni en el código que llega al navegador. `.env.example`
lista cada variable sin valor.

Si gitleaks marca un falso positivo, se revisa y se añade su huella a `.gitleaksignore` en el
mismo PR, con una línea que explique por qué no es un secreto.

## Límites conocidos

Están en [docs/GOBERNANZA.md](docs/GOBERNANZA.md): lo que el plan actual de GitHub no permite
activar y qué hacer mientras tanto.
