import { spawnSync } from 'node:child_process'

export function databaseConfig(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) throw new Error('DATABASE_URL is required')
  let url
  try {
    url = new URL(databaseUrl)
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL')
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must use postgres or postgresql')
  }
  if (!url.hostname || !url.pathname || url.pathname === '/') {
    throw new Error('DATABASE_URL must include host and database')
  }
  return {
    host: url.hostname,
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: url.password ? decodeURIComponent(url.password) : '',
  }
}

export function runPg(program, args, config, options = {}) {
  const env = { ...process.env }
  if (config.password) env.PGPASSWORD = config.password
  const base = [
    '--host', config.host,
    '--port', config.port,
    '--username', config.user,
  ]
  const container = process.env.ILLAPA_POSTGRES_CONTAINER
  // Inside a container the URL host is not used, so only a local URL may opt in.
  if (container && !['127.0.0.1', 'localhost', '[::1]'].includes(config.host)) {
    throw new Error('ILLAPA_POSTGRES_CONTAINER requires a loopback database URL')
  }
  let result = container ? {} : spawnSync(program, [...base, ...args], {
    env,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
    ...options,
  })
  if (container) {
    if (program === 'pg_dump') {
      const fileIndex = args.indexOf('--file')
      const hostFile = fileIndex >= 0 ? args[fileIndex + 1] : undefined
      const containerFile = `/tmp/illapa-${process.pid}-${Date.now()}.dump`
      const adapted = [...args]
      if (fileIndex >= 0) adapted[fileIndex + 1] = containerFile
      adapted.splice(adapted.indexOf('--dbname'), 2)
      result = spawnSync('docker', ['exec', container, 'pg_dump', '-U', config.user, '-d', config.database, '--format=custom', '--file', containerFile], { env, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
      if (result.status === 0 && hostFile) {
        const copy = spawnSync('docker', ['cp', `${container}:${containerFile}`, hostFile], { env, encoding: 'utf8' })
        if (copy.status !== 0) throw new Error('docker cp failed while copying pg_dump')
        spawnSync('docker', ['exec', container, 'rm', '-f', containerFile], { env })
      }
    } else if (program === 'pg_restore') {
      const hostFile = args[args.length - 1]
      const containerFile = `/tmp/illapa-${process.pid}-${Date.now()}.dump`
      const copy = spawnSync('docker', ['cp', hostFile, `${container}:${containerFile}`], { env, encoding: 'utf8' })
      if (copy.status !== 0) throw new Error('docker cp failed while copying pg_restore dump')
      const dbIndex = args.indexOf('--dbname')
      const database = dbIndex >= 0 ? args[dbIndex + 1] : config.database
      const other = args.filter((_, i) => i < dbIndex || i > dbIndex + 1).filter(item => item !== hostFile)
      result = spawnSync('docker', ['exec', container, 'pg_restore', '-U', config.user, '-d', database, ...other, containerFile], { env, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
      spawnSync('docker', ['exec', container, 'rm', '-f', containerFile], { env })
    } else {
      const dbIndex = args.indexOf('--dbname')
      const database = dbIndex >= 0 ? args[dbIndex + 1] : config.database
      const other = args.filter((_, i) => i < dbIndex || i > dbIndex + 1)
      result = spawnSync('docker', ['exec', container, 'psql', '-U', config.user, '-d', database, ...other], { env, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
    }
  }
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${program} failed with exit code ${result.status}${options.quiet ? '' : ''}`)
  }
  return result.stdout || ''
}
