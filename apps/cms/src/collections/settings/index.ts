import type { GlobalConfig } from 'payload'
import { adminOnly, signedIn } from '../../shared/access.ts'
import { l } from '../../shared/i18n.ts'

/** Políticas de toda la plataforma. Las de publicación de cada sitio están en el propio sitio. */
export const Settings: GlobalConfig = {
  slug: 'settings',
  label: l('Políticas', 'Policies', 'Políticas'),
  admin: {
    hideAPIURL: true,
    group: l('Administración', 'Administration', 'Administração'),
    hidden: ({ user }) => (user as { role?: string } | null)?.role !== 'admin',
  },
  access: { read: signedIn, update: adminOnly },
  fields: [
    {
      name: 'editorsCanEditTemplates',
      type: 'checkbox',
      defaultValue: true,
      label: l(
        'Los editores pueden reordenar las plantillas',
        'Editors can reorder templates',
        'Os editores podem reordenar os modelos',
      ),
      admin: {
        description: l(
          'Las plantillas son comunes a todos los sitios: un cambio de orden afecta a todos los mercados. Desmárquelo para que solo los administradores las modifiquen.',
          'Templates are shared by every site: reordering affects every market. Untick it so only administrators can change them.',
          'Os modelos são comuns a todos os sites: reordenar afeta todos os mercados. Desmarque para que apenas administradores os alterem.',
        ),
      },
    },
  ],
}
