import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Las migraciones y el import map los genera Payload.
  globalIgnores([
    '.next/**',
    'next-env.d.ts',
    'src/migrations/**',
    'src/app/(payload)/admin/importMap.js',
    'src/payload-types.ts',
  ]),
])
