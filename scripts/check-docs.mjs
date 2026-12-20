// Falla si la documentación cita algo que no existe: una ruta del repositorio, un enlace relativo
// (con su ancla) o un comando `pnpm`. Lo ejecuta el CI (`pnpm docs:check`): un documento que se
// desvía del código deja de pasar inadvertido.
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'

const documents = execSync('git ls-files "*.md"', { encoding: 'utf8' })
  .split('\n')
  .filter(file => file && !/^\.(claude|agents)\//.test(file))
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const packages = new Map(
  execSync('git ls-files "apps/*/package.json" "packages/*/package.json"', { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map(file => [json(file).name, { directory: dirname(file), scripts: json(file).scripts ?? {} }]),
)
const rootScripts = json('package.json').scripts
// Órdenes propias de pnpm, que no son scripts de ningún package.json.
const builtin = new Set([
  'install',
  'add',
  'remove',
  'update',
  'audit',
  'exec',
  'dlx',
  'run',
  'why',
  'outdated',
  'store',
])
// Carpetas de primer nivel: lo que empieza por una de ellas es una ruta del repositorio.
const roots = /^(apps|packages|docs|infrastructure|scripts|\.github)\//
// Dentro del README de un paquete, estas carpetas se leen desde ese paquete.
const local = /^(src|tests?|scripts|migrations|generated)\//
// Marcadores de «ponga aquí su valor»: no son rutas literales.
const placeholder = /[<>*{}…$]|\.\.\./

/** Ancla que GitHub da a un título. */
const anchor = heading =>
  heading
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/ /g, '-')
const anchors = file =>
  new Set([...readFileSync(file, 'utf8').matchAll(/^#{1,6} +(.+?) *$/gm)].map(([, heading]) => anchor(heading)))

const problems = []
for (const document of documents) {
  const text = readFileSync(document, 'utf8')
  const here = dirname(document)
  const report = message => problems.push(`${document}: ${message}`)
  const owner = [...packages.values()].find(({ directory }) => here === directory || here.startsWith(`${directory}/`))

  for (const [, code] of text.matchAll(/`([^`\n]+)`/g)) {
    const path = code.replace(/[:#]\d+$/, '').replace(/\/$/, '')
    if (placeholder.test(path) || /\s/.test(path)) continue
    if (roots.test(path) && !existsSync(path)) report(`la ruta \`${code}\` no existe`)
    else if (local.test(path) && owner && !existsSync(join(owner.directory, path)))
      report(`la ruta \`${code}\` no existe en ${owner.directory}`)
  }

  for (const [, target, fragment] of text.matchAll(/\]\(([^)#\s]*)(?:#([^)\s]*))?\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
    const file = target ? posix.normalize(posix.join(here, decodeURI(target))) : document
    if (!existsSync(file)) report(`el enlace a \`${target}\` no lleva a ningún archivo`)
    else if (fragment && file.endsWith('.md') && !anchors(file).has(decodeURIComponent(fragment)))
      report(`el enlace \`${target}#${fragment}\` apunta a un título que no existe`)
  }

  // Una orden partida en varias líneas con «\» es una sola.
  for (const [line, command] of text
    .replace(/\\\n\s*/g, ' ')
    .matchAll(/^.*?(?:^|[`\s])pnpm +((?:--filter +\S+ +)?[a-z][\w:-]*).*$/gm)) {
    const [, filter, script] = command.match(/^(?:--filter +(\S+) +)?(\S+)$/)
    if (builtin.has(script) || placeholder.test(filter ?? '')) continue
    // Dentro de un contenedor (`docker compose run cms pnpm seed`) el comando es del paquete de ese servicio.
    const inContainer = line.includes('docker compose')
      ? Object.assign({}, ...[...packages.values()].map(p => p.scripts))
      : {}
    const scripts = filter ? packages.get(filter)?.scripts : { ...rootScripts, ...owner?.scripts, ...inContainer }
    if (!scripts) report(`\`pnpm --filter ${filter}\` nombra un paquete que no existe`)
    else if (!(script in scripts)) report(`el comando \`pnpm ${command}\` no existe`)
  }
}

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} referencias rotas en la documentación`)
  process.exit(1)
}
console.log(`${documents.length} documentos sin referencias rotas`)
