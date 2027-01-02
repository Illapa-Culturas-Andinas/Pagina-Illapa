import type { ComponentType } from '@platform/contracts/content'
import { l, type Label } from '../../shared/i18n.ts'

/** Qué es cada bloque, en pocas palabras: se lee en su cabecera mientras no tiene título propio. */
export const blockHints: Record<ComponentType, Label> = {
  hero: l(
    'la foto grande y el título de arriba',
    'the large photo and title at the top',
    'a foto grande e o título do topo',
  ),
  'rich-text': l(
    'párrafos, subtítulos y listas',
    'paragraphs, subheadings and lists',
    'parágrafos, subtítulos e listas',
  ),
  stats: l('números destacados, con icono', 'highlighted numbers, with an icon', 'números em destaque, com ícone'),
  logos: l('certificaciones y aliados', 'certifications and partners', 'certificações e parceiros'),
  features: l('ventajas o temas, con foto', 'benefits or topics, with a photo', 'vantagens ou temas, com foto'),
  'page-cards': l(
    'enlaces a otros tours o artículos',
    'links to other tours or articles',
    'links para outros passeios ou artigos',
  ),
  cta: l('una frase y un botón', 'a sentence and a button', 'uma frase e um botão'),
  'tour-facts': l(
    'días, precio, dificultad y altitud',
    'days, price, difficulty and altitude',
    'dias, preço, dificuldade e altitude',
  ),
  list: l('puntos cortos, uno por línea', 'short points, one per line', 'pontos curtos, um por linha'),
  itinerary: l('qué se hace cada día', 'what happens each day', 'o que se faz a cada dia'),
  includes: l(
    'qué cubre el precio y qué no',
    'what the price covers and what it does not',
    'o que o preço cobre e o que não',
  ),
  gallery: l('varias fotos', 'several photos', 'várias fotos'),
  faq: l('preguntas con su respuesta', 'questions with their answers', 'perguntas com suas respostas'),
  image: l('una foto con su pie', 'a photo with its caption', 'uma foto com sua legenda'),
  contact: l('formulario para pedir información', 'form to ask for information', 'formulário para pedir informações'),
  testimonials: l('opiniones que escribe usted', 'reviews you write yourself', 'opiniões que você escreve'),
  pricing: l('precios por persona u opción', 'prices per person or option', 'preços por pessoa ou opção'),
  map: l('dónde está el lugar', 'where the place is', 'onde fica o lugar'),
  video: l('un video de YouTube o Vimeo', 'a YouTube or Vimeo video', 'um vídeo do YouTube ou Vimeo'),
  table: l('datos en filas y columnas', 'data in rows and columns', 'dados em linhas e colunas'),
  'data-list': l(
    'datos con su nombre: clima, horario…',
    'named facts: weather, hours…',
    'dados com nome: clima, horário…',
  ),
  team: l('personas de la empresa', 'people in the company', 'pessoas da empresa'),
  campaigns: l('ofertas con fecha de salida', 'offers with a departure date', 'ofertas com data de saída'),
  reviews: l(
    'opiniones de Google o Tripadvisor',
    'Google or Tripadvisor reviews',
    'avaliações do Google ou Tripadvisor',
  ),
}
