import type { Block, Field } from 'payload'
import { componentTypes, type ComponentType } from '../../../../packages/contracts/content.ts'
import { l, type Label } from '../i18n.ts'

/**
 * Catálogo global de componentes (Code First): cada tipo se declara una vez aquí y la
 * web lo renderiza con el componente del mismo nombre. Es el mismo catálogo para todos
 * los sitios; cada página guarda sus propios datos (un FAQ puede tener 5 preguntas en
 * un tour y 7 en otro).
 */

const text = (name: string, label: Label, extra: Partial<Field> = {}): Field => ({ name, label, type: 'text', ...extra } as Field)
const longText = (name: string, label: Label): Field => ({ name, label, type: 'textarea' })
const image = (name = 'image', label: Label = l('Imagen', 'Image', 'Imagem')): Field => ({ name, label, type: 'upload', relationTo: 'media' })
const heading = text('heading', l('Título', 'Heading', 'Título'))
const button = (name: string, label: Label): Field => ({
  name, label, type: 'group', fields: [{ type: 'row', fields: [
    text('label', l('Texto del botón', 'Button label', 'Texto do botão')),
    text('url', l('Enlace', 'Link', 'Link'), { admin: { description: l('Ruta del sitio (/tours/) o dirección https://', 'Site path (/tours/) or https:// address', 'Caminho do site (/tours/) ou endereço https://') } }),
  ] }],
})
const rows = (name: string, label: Label, row: Label, fields: Field[], maxRows = 60): Field => ({
  name, label, type: 'array', maxRows, labels: { singular: row, plural: label }, fields,
  // Las filas se muestran abiertas: una fila recién añadida debe enseñar sus campos (el bloque entero ya se pliega).
  admin: { components: { RowLabel: '/admin/ItemLabel#ItemLabel' } },
})
const lines = (name: string, label: Label): Field => rows(name, label, l('Elemento', 'Item', 'Item'), [text('text', l('Texto', 'Text', 'Texto'), { required: true })])

const definitions: Record<ComponentType, { label: Label; fields: Field[] }> = {
  hero: { label: l('Portada', 'Hero', 'Capa'), fields: [
    heading, longText('text', l('Texto', 'Text', 'Texto')), image(),
    rows('buttons', l('Botones', 'Buttons', 'Botões'), l('Botón', 'Button', 'Botão'), [{ type: 'row', fields: [
      text('label', l('Texto', 'Label', 'Texto'), { required: true }), text('url', l('Enlace', 'Link', 'Link'), { required: true }),
    ] }], 3),
  ] },
  'rich-text': { label: l('Texto', 'Text', 'Texto'), fields: [
    heading, { name: 'body', label: l('Contenido', 'Content', 'Conteúdo'), type: 'richText' },
  ] },
  stats: { label: l('Cifras', 'Stats', 'Números'), fields: [
    heading, rows('items', l('Cifras', 'Stats', 'Números'), l('Cifra', 'Stat', 'Número'), [
      { type: 'row', fields: [text('value', l('Valor', 'Value', 'Valor'), { required: true }), text('label', l('Etiqueta', 'Label', 'Rótulo'), { required: true })] },
      text('text', l('Descripción', 'Description', 'Descrição')),
    ], 8),
  ] },
  logos: { label: l('Logotipos', 'Logos', 'Logotipos'), fields: [
    heading, rows('items', l('Logotipos', 'Logos', 'Logotipos'), l('Logotipo', 'Logo', 'Logotipo'), [
      text('name', l('Nombre', 'Name', 'Nome'), { required: true }), image(),
    ], 24),
  ] },
  features: { label: l('Destacados', 'Features', 'Destaques'), fields: [
    heading, longText('text', l('Introducción', 'Intro', 'Introdução')),
    rows('items', l('Destacados', 'Features', 'Destaques'), l('Destacado', 'Feature', 'Destaque'), [
      text('title', l('Título', 'Title', 'Título'), { required: true }), longText('text', l('Texto', 'Text', 'Texto')), image(),
      button('link', l('Enlace (opcional)', 'Link (optional)', 'Link (opcional)')),
    ], 12),
  ] },
  'page-cards': { label: l('Tarjetas de páginas', 'Page cards', 'Cartões de páginas'), fields: [
    heading, longText('text', l('Introducción', 'Intro', 'Introdução')),
    { name: 'style', label: l('Estilo', 'Style', 'Estilo'), type: 'select', defaultValue: 'tours', required: true, options: [
      { value: 'tours', label: l('Tours (precio y duración)', 'Tours (price and duration)', 'Passeios (preço e duração)') },
      { value: 'posts', label: l('Artículos (fecha y resumen)', 'Posts (date and excerpt)', 'Artigos (data e resumo)') },
    ] },
    { name: 'pages', label: l('Páginas', 'Pages', 'Páginas'), type: 'relationship', relationTo: 'pages', hasMany: true, maxRows: 24,
      // Solo páginas del mismo sitio: cada mercado enlaza su propio contenido.
      filterOptions: ({ data }) => data?.site ? { site: { equals: typeof data.site === 'object' ? data.site.id : data.site } } : true,
      admin: { description: l('Se muestran en este orden. Solo páginas publicadas de este sitio.', 'Shown in this order. Only published pages of this site.', 'Exibidas nesta ordem. Apenas páginas publicadas deste site.') } },
    button('more', l('Enlace «ver todos» (opcional)', '"View all" link (optional)', 'Link «ver todos» (opcional)')),
  ] },
  cta: { label: l('Llamada a la acción', 'Call to action', 'Chamada para ação'), fields: [
    heading, longText('text', l('Texto', 'Text', 'Texto')), button('button', l('Botón', 'Button', 'Botão')), image('image', l('Imagen de fondo', 'Background image', 'Imagem de fundo')),
  ] },
  'tour-facts': { label: l('Datos del tour', 'Tour facts', 'Dados do passeio'), fields: [
    { type: 'row', fields: [
      { name: 'days', label: l('Días', 'Days', 'Dias'), type: 'number', min: 1, max: 365 },
      { name: 'nights', label: l('Noches', 'Nights', 'Noites'), type: 'number', min: 0, max: 365 },
      { name: 'priceFrom', label: l('Precio desde', 'Price from', 'Preço a partir de'), type: 'number', min: 0 },
      text('currency', l('Moneda', 'Currency', 'Moeda'), { defaultValue: 'USD', maxLength: 3 }),
    ] },
    { type: 'row', fields: [
      text('groupSize', l('Tamaño del grupo', 'Group size', 'Tamanho do grupo')),
      text('maxAltitude', l('Altitud máxima', 'Max altitude', 'Altitude máxima')),
      text('difficulty', l('Dificultad', 'Difficulty', 'Dificuldade')),
    ] },
    text('route', l('Recorrido', 'Route', 'Roteiro')),
  ] },
  list: { label: l('Lista', 'List', 'Lista'), fields: [heading, lines('items', l('Elementos', 'Items', 'Itens'))] },
  itinerary: { label: l('Itinerario', 'Itinerary', 'Itinerário'), fields: [
    heading, rows('days', l('Días', 'Days', 'Dias'), l('Día', 'Day', 'Dia'), [
      text('title', l('Título del día', 'Day title', 'Título do dia'), { required: true }),
      longText('description', l('Descripción', 'Description', 'Descrição')),
      { type: 'row', fields: [
        text('meals', l('Comidas', 'Meals', 'Refeições')), text('accommodation', l('Alojamiento', 'Accommodation', 'Hospedagem')), text('altitude', l('Altitud', 'Altitude', 'Altitude')),
      ] },
      { name: 'images', label: l('Imágenes', 'Images', 'Imagens'), type: 'upload', relationTo: 'media', hasMany: true, maxRows: 6 },
    ]),
  ] },
  includes: { label: l('Incluye / no incluye', 'Included / not included', 'Inclui / não inclui'), fields: [
    heading, lines('included', l('Incluye', 'Included', 'Inclui')), lines('excluded', l('No incluye', 'Not included', 'Não inclui')),
  ] },
  gallery: { label: l('Galería', 'Gallery', 'Galeria'), fields: [
    heading, { name: 'images', label: l('Imágenes', 'Images', 'Imagens'), type: 'upload', relationTo: 'media', hasMany: true, maxRows: 24 },
  ] },
  faq: { label: l('Preguntas frecuentes', 'FAQ', 'Perguntas frequentes'), fields: [
    heading, rows('items', l('Preguntas', 'Questions', 'Perguntas'), l('Pregunta', 'Question', 'Pergunta'), [
      text('question', l('Pregunta', 'Question', 'Pergunta'), { required: true }), { ...longText('answer', l('Respuesta', 'Answer', 'Resposta')), required: true } as Field,
    ], 30),
  ] },
  image: { label: l('Imagen', 'Image', 'Imagem'), fields: [image(), text('caption', l('Pie de imagen', 'Caption', 'Legenda'))] },
  contact: { label: l('Contacto', 'Contact', 'Contato'), fields: [
    heading, longText('text', l('Texto', 'Text', 'Texto')),
    { type: 'row', fields: [text('advisorName', l('Asesor', 'Advisor', 'Consultor')), text('advisorRole', l('Cargo', 'Role', 'Cargo'))] },
    image('advisorImage', l('Foto del asesor', 'Advisor photo', 'Foto do consultor')),
  ] },
  testimonials: { label: l('Testimonios', 'Testimonials', 'Depoimentos'), fields: [
    heading, rows('items', l('Testimonios', 'Testimonials', 'Depoimentos'), l('Testimonio', 'Testimonial', 'Depoimento'), [
      { ...longText('quote', l('Testimonio', 'Quote', 'Depoimento')), required: true } as Field,
      { type: 'row', fields: [
        text('author', l('Autor', 'Author', 'Autor'), { required: true }), text('origin', l('País o ciudad', 'Country or city', 'País ou cidade')),
        { name: 'rating', label: l('Valoración (1 a 5)', 'Rating (1 to 5)', 'Avaliação (1 a 5)'), type: 'number', min: 1, max: 5 },
      ] },
      image('image', l('Foto', 'Photo', 'Foto')),
    ], 12),
  ] },
  pricing: { label: l('Precios', 'Pricing', 'Preços'), fields: [
    heading, longText('text', l('Texto', 'Text', 'Texto')), text('currency', l('Moneda', 'Currency', 'Moeda'), { defaultValue: 'USD', maxLength: 3 }),
    rows('rows', l('Precios', 'Prices', 'Preços'), l('Precio', 'Price', 'Preço'), [{ type: 'row', fields: [
      text('label', l('Concepto', 'Item', 'Item'), { required: true, admin: { description: l('Por ejemplo: 2 personas, 3 a 5 personas…', 'For example: 2 people, 3 to 5 people…', 'Por exemplo: 2 pessoas, 3 a 5 pessoas…') } }),
      { name: 'price', label: l('Precio por persona', 'Price per person', 'Preço por pessoa'), type: 'number', min: 0, required: true },
      text('note', l('Nota', 'Note', 'Nota')),
    ] }], 12),
    button('button', l('Botón de reserva', 'Booking button', 'Botão de reserva')),
  ] },
  map: { label: l('Mapa', 'Map', 'Mapa'), fields: [
    heading, longText('text', l('Texto', 'Text', 'Texto')),
    { type: 'row', fields: [
      { name: 'latitude', label: l('Latitud', 'Latitude', 'Latitude'), type: 'number', min: -90, max: 90, admin: { step: 0.0001 } },
      { name: 'longitude', label: l('Longitud', 'Longitude', 'Longitude'), type: 'number', min: -180, max: 180, admin: { step: 0.0001 } },
      { name: 'zoom', label: 'Zoom', type: 'number', min: 3, max: 17, defaultValue: 11 },
    ] },
    text('label', l('Nombre del lugar', 'Place name', 'Nome do lugar')),
  ] },
  video: { label: l('Vídeo', 'Video', 'Vídeo'), fields: [
    heading,
    text('url', l('Dirección del vídeo', 'Video address', 'Endereço do vídeo'), { admin: { description: l('Enlace de YouTube o Vimeo.', 'YouTube or Vimeo link.', 'Link do YouTube ou Vimeo.') } }),
    text('title', l('Título descriptivo', 'Descriptive title', 'Título descritivo')),
  ] },
  table: { label: l('Tabla', 'Table', 'Tabela'), fields: [
    heading, text('caption', l('Descripción de la tabla', 'Table caption', 'Descrição da tabela')),
    lines('columns', l('Columnas', 'Columns', 'Colunas')),
    rows('rows', l('Filas', 'Rows', 'Linhas'), l('Fila', 'Row', 'Linha'), [
      { name: 'cells', label: l('Celdas', 'Cells', 'Células'), type: 'textarea', required: true,
        admin: { description: l('Una celda por línea, en el orden de las columnas.', 'One cell per line, in column order.', 'Uma célula por linha, na ordem das colunas.') } },
    ], 40),
  ] },
  // Campos libres definidos desde el panel: cada fila es un dato con su etiqueta, sin tocar el código.
  'data-list': { label: l('Datos personalizados', 'Custom data', 'Dados personalizados'), fields: [
    heading, rows('items', l('Datos', 'Data', 'Dados'), l('Dato', 'Item', 'Dado'), [{ type: 'row', fields: [
      text('label', l('Etiqueta', 'Label', 'Rótulo'), { required: true }), text('value', l('Valor', 'Value', 'Valor'), { required: true }),
    ] }], 30),
  ] },
}

/** Campos comunes a toda instancia: la ranura de plantilla que ocupa y su visibilidad en esta página. */
const instanceFields: Field[] = [
  { name: 'slotId', type: 'text', admin: { hidden: true } },
  { name: 'hidden', label: l('Ocultar en esta página', 'Hide on this page', 'Ocultar nesta página'), type: 'checkbox', defaultValue: false },
]

export const componentLabels = Object.fromEntries(componentTypes.map(type => [type, definitions[type].label])) as Record<ComponentType, Label>

export const componentBlocks: Block[] = componentTypes.map(type => ({
  slug: type,
  labels: { singular: definitions[type].label, plural: definitions[type].label },
  admin: { disableBlockName: true, components: { Label: '/admin/BlockLabel#BlockLabel' } },
  fields: [...definitions[type].fields, ...instanceFields],
}))
