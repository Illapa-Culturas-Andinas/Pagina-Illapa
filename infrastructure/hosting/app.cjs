// Arranque de una web en un alojamiento con «Setup Node.js App» (cPanel). El alojamiento ejecuta este
// archivo, que se instala como `app.js` en la carpeta de cada mercado: lee su configuración (`web.env`)
// y arranca la versión activa (`current`). Lo coloca infrastructure/hosting/install.sh.
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

process.loadEnvFile(path.join(__dirname, 'web.env'))
// En un alojamiento, HOSTNAME es el nombre de la máquina: Next intentaría escuchar en él.
process.env.HOSTNAME = '0.0.0.0'
import(pathToFileURL(path.join(fs.realpathSync(path.join(__dirname, 'current')), 'apps/web/server.js')).href).catch(
  error => {
    console.error(error)
    process.exit(1)
  },
)
