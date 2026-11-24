import { buildConfig } from 'payload'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCMSConfig } from '../src/payload.config'
import { editorialCollection } from '../src/editorial/collection'

import { text, relation } from '../src/collections/content/fieldGroups'
import { proseBlock, governedImageBlock } from '../src/collections/content/blocks'

// This config is never imported by production. Both the test runner and the
// separately built test server must explicitly select PAYLOAD_CONFIG_PATH.
if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_editorial_test') {
  throw new Error('Editorial fixture requires the dedicated integration database')
}
const config = createCMSConfig()
export default buildConfig({
  ...config,
  collections: [...(config.collections ?? []),
    editorialCollection({ slug: 'travel-resources', fields: [
      text('title', true), relation('category', 'categories', false), relation('tag', 'tags', false),
      { name: 'sections', type: 'blocks', blocks: [proseBlock(), governedImageBlock()] },
    ] })],
  typescript: { outputFile: path.join(path.dirname(fileURLToPath(import.meta.url)), 'editorial-types.ts') },
})
