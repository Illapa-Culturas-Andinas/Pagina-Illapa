import type { Field, PayloadRequest, Tab } from 'payload'
import { adminField } from '../../../shared/access.ts'
import { errors } from '../../../shared/errors.ts'
import { l, say, type Label } from '../../../shared/i18n.ts'
import { measurementShapes } from '../../../shared/seo.ts'

const text = (name: keyof typeof measurementShapes, label: Label, example: string, description: Label): Field => ({
  name,
  label,
  type: 'text',
  access: { update: adminField },
  hooks: { beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim() : value)] },
  validate: (value: unknown, { req }: { req: PayloadRequest }) =>
    !value || measurementShapes[name].test(String(value)) || say(req, errors.measurementShape(example)),
  admin: { placeholder: example, description },
})

/** Herramientas de medición de un sitio: lo que carga su web y de dónde lee el panel los resultados. */
export const measurement: Tab = {
  name: 'measurement',
  label: l('Medición y SEO', 'Measurement and SEO', 'Medição e SEO'),
  fields: [
    {
      type: 'collapsible',
      label: l('De dónde salen los resultados', 'Where results come from', 'De onde vêm os resultados'),
      fields: [
        text(
          'searchConsole',
          l('Propiedad de Search Console', 'Search Console property', 'Propriedade do Search Console'),
          'sc-domain:ejemplo.com',
          l(
            'Como aparece en Search Console. Una propiedad de dominio se escribe sc-domain:ejemplo.com y sirve para todos sus subdominios.',
            'As shown in Search Console. A domain property is written sc-domain:example.com and covers all its subdomains.',
            'Como aparece no Search Console. Uma propriedade de domínio é escrita sc-domain:exemplo.com e vale para todos os subdomínios.',
          ),
        ),
        text(
          'analyticsProperty',
          l('Número de la propiedad de Analytics', 'Analytics property number', 'Número da propriedade do Analytics'),
          '123456789',
          l(
            'Solo el número. Está en Analytics › Administrar › Detalles de la propiedad.',
            'Number only. Find it in Analytics › Admin › Property details.',
            'Apenas o número. Está em Analytics › Administrador › Detalhes da propriedade.',
          ),
        ),
        text(
          'address',
          l('Medir otra dirección', 'Measure another address', 'Medir outro endereço'),
          'https://ejemplo.com/es/',
          l(
            'Déjelo vacío para ver los resultados de este sitio. Mientras la web nueva no se lance, ponga aquí la dirección de la anterior.',
            'Leave empty to see the results of this site. Until the new website launches, enter the address of the previous one.',
            'Deixe vazio para ver os resultados deste site. Enquanto o novo site não for lançado, coloque aqui o endereço do anterior.',
          ),
        ),
      ],
    },
    {
      type: 'collapsible',
      label: l('Qué carga la web', 'What the website loads', 'O que o site carrega'),
      admin: {
        description: l(
          'Con cualquiera de estas, la web pregunta al visitante si acepta la medición y no carga nada hasta que dice que sí. Si usa Tag Manager, ponga Analytics y Clarity dentro de él y deje vacías las otras dos: con ambas se contaría dos veces.',
          'With any of these, the website asks visitors to accept measurement and loads nothing until they do. If you use Tag Manager, set up Analytics and Clarity inside it and leave the other two empty: otherwise visits are counted twice.',
          'Com qualquer uma destas, o site pergunta ao visitante se aceita a medição e não carrega nada até que aceite. Se usar o Tag Manager, coloque o Analytics e o Clarity dentro dele e deixe os outros dois vazios: senão as visitas contam em dobro.',
        ),
      },
      fields: [
        text(
          'tagManager',
          l('Google Tag Manager', 'Google Tag Manager', 'Google Tag Manager'),
          'GTM-ABC1234',
          l('Identificador del contenedor.', 'Container ID.', 'Identificador do contêiner.'),
        ),
        text(
          'analyticsTag',
          l('Google Analytics', 'Google Analytics', 'Google Analytics'),
          'G-ABC1234567',
          l('Identificador de medición.', 'Measurement ID.', 'Identificador da métrica.'),
        ),
        text(
          'clarity',
          l('Microsoft Clarity', 'Microsoft Clarity', 'Microsoft Clarity'),
          'abcd1234ef',
          l(
            'Identificador del proyecto: está en la dirección de Clarity, después de /projects/view/.',
            'Project ID: it is in the Clarity address, after /projects/view/.',
            'Identificador do projeto: está no endereço do Clarity, depois de /projects/view/.',
          ),
        ),
      ],
    },
  ],
}
