/** Los colores salen de aquí y no del visor, para que la documentación se parezca a la web. */
const css = `
  :root { --scalar-font: Inter, system-ui, sans-serif; --scalar-font-code: ui-monospace, Menlo, Consolas, monospace }
  .light-mode { --scalar-color-accent: #01642e; --scalar-background-accent: #01642e14; --scalar-button-1: #01642e; --scalar-button-1-hover: #01431f; --scalar-button-1-color: #fff }
  .dark-mode { --scalar-color-accent: #6fcf97; --scalar-background-accent: #6fcf971f; --scalar-button-1: #6fcf97; --scalar-button-1-hover: #8fdcb0; --scalar-button-1-color: #06210f }
  body { margin: 0 }
  td code { white-space: nowrap }`

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)

/** Política de la página: el visor solo habla con esta API, así que una clave escrita en él no puede salir hacia otro sitio. */
export const policy = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')

/** La página del visor. `documents` son los contratos que ofrece, en orden. */
export function page(nonce: string, viewer: string, documents: { name: string; title: string }[]): string {
  const configuration = {
    sources: documents.map(({ name, title }, index) => ({
      title,
      slug: name,
      url: `/docs/${name}.json`,
      default: index === 0,
      // Las internas exigen la sesión del panel o el origen de una web: aquí no se pueden probar.
      hideTestRequestButton: index > 0,
    })),
    localization: { locale: 'es' },
    withDefaultFonts: false,
    telemetry: false,
    persistAuth: false,
    showDeveloperTools: 'never',
    hideClientButton: true,
    agent: { disabled: true },
    mcp: { disabled: true },
    defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
    defaultOpenAllTags: true,
    customCss: css,
  }
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escaped(documents[0].title)}</title>
</head>
<body>
<div id="app"></div>
<noscript>Esta página necesita JavaScript. La especificación está en <a href="/docs/openapi.json">/docs/openapi.json</a>.</noscript>
<script nonce="${nonce}" src="${viewer}"></script>
<script nonce="${nonce}">Scalar.createApiReference('#app', ${JSON.stringify(configuration).replace(/</g, '\\u003c')})</script>
</body>
</html>
`
}
