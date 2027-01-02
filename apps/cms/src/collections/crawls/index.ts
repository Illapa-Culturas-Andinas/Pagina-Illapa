import type { CollectionConfig, PayloadRequest } from 'payload'
import { isCrawlIssues } from '../../admin/seo/crawl.ts'
import { inMySites, signedIn } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { requireOwnSite, siteField } from '../../shared/siteScope.ts'

/**
 * Revisiones técnicas de un sitio hechas con Screaming Frog, resumidas al cargarlas
 * (admin/seo/crawl.ts). No cambian: cada una se compara con la siguiente.
 */
export const Crawls: CollectionConfig = {
  slug: 'crawls',
  labels: {
    singular: l('Revisión técnica', 'Technical review', 'Revisão técnica'),
    plural: l('Revisiones técnicas', 'Technical reviews', 'Revisões técnicas'),
  },
  // Se cargan y se leen en «Resultados y SEO».
  admin: { hidden: true },
  access: { read: inMySites, create: signedIn, update: () => false, delete: inMySites },
  hooks: { beforeValidate: [requireOwnSite] },
  fields: [
    siteField,
    { name: 'pages', type: 'number', required: true, min: 1 },
    {
      name: 'issues',
      type: 'json',
      required: true,
      validate: (value: unknown, { req }: { req: PayloadRequest }) =>
        isCrawlIssues(value) || say(req, errors.crawlShape),
    },
  ],
}
