import { whatsappUrl } from './company.ts'
import { t, type Localize, type SeedBlock } from './types.ts'

/** Textos y bloques que comparten varias páginas de la siembra. */
export function shared(p: Localize) {
  const day = p(t('Day', 'Día', 'Dia'))
  const meals = {
    b: p(t('Breakfast', 'Desayuno', 'Café da manhã')),
    bl: p(t('Breakfast, lunch', 'Desayuno, almuerzo', 'Café da manhã, almoço')),
  }
  const hotel = 'Hotel'
  const moderate = p(t('Moderate', 'Moderada', 'Moderada'))
  const talk = p(t('Talk to an advisor', 'Hablar con un asesor', 'Falar com um consultor'))
  const contactBlock: SeedBlock = {
    blockType: 'contact',
    heading: p(t('Shall we talk?', '¿Conversamos?', 'Vamos conversar?')),
    text: p(
      t(
        'Tell us your dates and group size. We answer within one business day.',
        'Cuéntenos sus fechas y el tamaño del grupo. Respondemos en un día hábil.',
        'Conte-nos suas datas e o tamanho do grupo. Respondemos em um dia útil.',
      ),
    ),
    advisorName: 'Jhosep',
    advisorRole: p(t('Sales Specialist', 'Especialista en ventas', 'Especialista em vendas')),
    advisorImage: 'advisor',
  }
  return { day, meals, hotel, moderate, talk, contactBlock, whatsapp: whatsappUrl }
}
export type Shared = ReturnType<typeof shared>
