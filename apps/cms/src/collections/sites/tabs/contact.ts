import type { Tab } from 'payload'
import { l } from '../../../shared/i18n.ts'

/** Contacto y redes sociales. */
export const contact: Tab = {
  label: l('Contacto y redes', 'Contact and social', 'Contato e redes'),
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'email', label: l('Correo', 'Email', 'E-mail'), type: 'email' },
        { name: 'phone', label: l('Teléfono', 'Phone', 'Telefone'), type: 'text' },
        {
          name: 'whatsapp',
          label: 'WhatsApp',
          type: 'text',
          admin: {
            description: l(
              'Solo dígitos con código de país: 51944714563',
              'Digits only with country code: 51944714563',
              'Apenas dígitos com código do país: 51944714563',
            ),
          },
        },
      ],
    },
    { name: 'address', label: l('Dirección', 'Address', 'Endereço'), type: 'text' },
    {
      name: 'social',
      label: l('Redes sociales', 'Social networks', 'Redes sociais'),
      type: 'array',
      maxRows: 8,
      admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
      labels: { singular: l('Red', 'Network', 'Rede'), plural: l('Redes', 'Networks', 'Redes') },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'network',
              label: l('Red', 'Network', 'Rede'),
              type: 'select',
              required: true,
              options: ['facebook', 'instagram', 'youtube', 'tiktok', 'tripadvisor', 'linkedin'],
            },
            { name: 'url', label: l('Dirección', 'Address', 'Endereço'), type: 'text', required: true },
          ],
        },
      ],
    },
  ],
}
