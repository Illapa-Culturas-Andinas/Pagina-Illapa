/**
 * Límites entre servicios, comprobados por ESLint en el CI: ninguna aplicación importa código de
 * otra. Lo común vive en `packages/` y se importa por su nombre (`@platform/kernel`, `@platform/contracts`).
 */
const apps = ['web', 'cms', 'api', 'images']

/** Regla para la aplicación `app`: prohíbe importar de las demás y entrar en `packages/` por ruta. */
export const boundaries = app => {
  const others = apps.filter(other => other !== app).join('|')
  return {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Por nombre de paquete o subiendo hasta la carpeta de otra aplicación (`../cms/…`, `apps/cms/…`).
              regex: `^@platform/(${others})(/|$)|(^|/)(\\.\\.|apps)/(${others})/`,
              message: 'Una aplicación no importa de otra: lo común va en packages/ y lo demás, por su API.',
            },
            {
              regex: '(^|/)packages/',
              message: 'Importe los paquetes compartidos por su nombre (@platform/kernel, @platform/contracts).',
            },
          ],
        },
      ],
    },
  }
}
