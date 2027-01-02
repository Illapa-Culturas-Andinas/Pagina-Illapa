import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, longText, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Formulario de consulta, con el asesor que atiende. Sin datos propios, se muestra igualmente. */
export const contact = define<'contact'>({
  label: l('Contacto', 'Contact', 'Contato'),
  fields: [
    title,
    longText('text', l('Texto', 'Text', 'Texto')),
    {
      type: 'row',
      fields: [
        text('advisorName', l('Asesor', 'Advisor', 'Consultor')),
        text('advisorRole', l('Cargo', 'Role', 'Cargo')),
      ],
    },
    image('portrait', 'advisorImage', l('Foto del asesor', 'Advisor photo', 'Foto do consultor')),
  ],
  project: (block, context) => ({
    ...read.titled(block),
    text: read.str(block.text),
    advisorName: read.str(block.advisorName),
    advisorRole: read.str(block.advisorRole),
    advisorImage: read.image(block.advisorImage, context, 'portrait'),
  }),
})
