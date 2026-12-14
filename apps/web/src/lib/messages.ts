import type { SiteLocale } from '../../../../packages/contracts/content.ts'

/** Textos fijos de la interfaz. El contenido editorial viene del CMS. */
const messages = {
  en: { search: 'Search', searchHint: 'Machu Picchu, trekking…', any: 'Any', maxPrice: 'Max price', clear: 'Clear filters', results: 'tours', noResults: 'No tours match these filters. Try removing one.',
    yourName: 'Your name', yourEmail: 'Your email', sendInquiry: 'Send inquiry', sending: 'Sending…', inquirySent: 'We received your inquiry. We will reply by email within one business day.', inquiryError: 'We could not send your inquiry. Try again or write to us:',
    priceFor: 'Price per person', map: 'Open in map', watch: 'Watch video', rating: 'out of 5',
    menu: 'Menu', skip: 'Skip to content', close: 'Close', home: 'Home', breadcrumb: 'Breadcrumb', whatsapp: 'Chat on WhatsApp', from: 'From', perPerson: 'per person', days: 'days', day: 'day', nights: 'nights', group: 'Group', altitude: 'Max altitude',
    difficulty: 'Difficulty', route: 'Route', duration: 'Duration', price: 'Price', included: 'Included', excluded: 'Not included', meals: 'Meals', stay: 'Stay',
    details: 'View details', read: 'Read article', contact: 'Contact', follow: 'Follow us', language: 'Language', message: 'Your message',
    messageHint: 'Dates, number of travelers and anything we should know.', send: 'Send by WhatsApp', writeEmail: 'Write by email',
    notFound: 'This page does not exist', notFoundText: 'It may have been moved or unpublished.', backHome: 'Go to the home page',
    unavailable: 'The site is temporarily unavailable', unavailableText: 'Please try again in a moment.',
    preview: 'Preview', previewDraft: 'You are viewing an unpublished draft.', previewExpired: 'This preview link has expired. Open it again from the CMS.', empty: 'This page has no content yet.' },
  es: { search: 'Buscar', searchHint: 'Machu Picchu, trekking…', any: 'Cualquiera', maxPrice: 'Precio máximo', clear: 'Quitar filtros', results: 'tours', noResults: 'Ningún tour coincide con estos filtros. Pruebe a quitar alguno.',
    yourName: 'Su nombre', yourEmail: 'Su correo', sendInquiry: 'Enviar consulta', sending: 'Enviando…', inquirySent: 'Recibimos su consulta. Le responderemos por correo en un día hábil.', inquiryError: 'No pudimos enviar su consulta. Inténtelo de nuevo o escríbanos:',
    priceFor: 'Precio por persona', map: 'Abrir en el mapa', watch: 'Ver vídeo', rating: 'de 5',
    menu: 'Menú', skip: 'Ir al contenido', close: 'Cerrar', home: 'Inicio', breadcrumb: 'Ruta de navegación', whatsapp: 'Escribir por WhatsApp', from: 'Desde', perPerson: 'por persona', days: 'días', day: 'día', nights: 'noches', group: 'Grupo', altitude: 'Altitud máxima',
    difficulty: 'Dificultad', route: 'Recorrido', duration: 'Duración', price: 'Precio', included: 'Incluye', excluded: 'No incluye', meals: 'Comidas', stay: 'Alojamiento',
    details: 'Ver detalles', read: 'Leer artículo', contact: 'Contacto', follow: 'Síganos', language: 'Idioma', message: 'Su mensaje',
    messageHint: 'Fechas, número de viajeros y lo que debamos saber.', send: 'Enviar por WhatsApp', writeEmail: 'Escribir por correo',
    notFound: 'Esta página no existe', notFoundText: 'Puede que se haya movido o que ya no esté publicada.', backHome: 'Ir a la portada',
    unavailable: 'El sitio no está disponible por el momento', unavailableText: 'Vuelva a intentarlo en unos instantes.',
    preview: 'Vista previa', previewDraft: 'Está viendo un borrador sin publicar.', previewExpired: 'Este enlace de vista previa caducó. Ábralo de nuevo desde el CMS.', empty: 'Esta página aún no tiene contenido.' },
  pt: { search: 'Buscar', searchHint: 'Machu Picchu, trekking…', any: 'Qualquer', maxPrice: 'Preço máximo', clear: 'Limpar filtros', results: 'passeios', noResults: 'Nenhum passeio corresponde a estes filtros. Tente remover algum.',
    yourName: 'Seu nome', yourEmail: 'Seu e-mail', sendInquiry: 'Enviar consulta', sending: 'Enviando…', inquirySent: 'Recebemos sua consulta. Responderemos por e-mail em um dia útil.', inquiryError: 'Não foi possível enviar sua consulta. Tente novamente ou escreva para nós:',
    priceFor: 'Preço por pessoa', map: 'Abrir no mapa', watch: 'Ver vídeo', rating: 'de 5',
    menu: 'Menu', skip: 'Ir para o conteúdo', close: 'Fechar', home: 'Início', breadcrumb: 'Trilha de navegação', whatsapp: 'Falar pelo WhatsApp', from: 'A partir de', perPerson: 'por pessoa', days: 'dias', day: 'dia', nights: 'noites', group: 'Grupo', altitude: 'Altitude máxima',
    difficulty: 'Dificuldade', route: 'Roteiro', duration: 'Duração', price: 'Preço', included: 'Inclui', excluded: 'Não inclui', meals: 'Refeições', stay: 'Hospedagem',
    details: 'Ver detalhes', read: 'Ler artigo', contact: 'Contato', follow: 'Siga-nos', language: 'Idioma', message: 'Sua mensagem',
    messageHint: 'Datas, número de viajantes e o que devemos saber.', send: 'Enviar pelo WhatsApp', writeEmail: 'Escrever por e-mail',
    notFound: 'Esta página não existe', notFoundText: 'Ela pode ter sido movida ou despublicada.', backHome: 'Ir para a página inicial',
    unavailable: 'O site está temporariamente indisponível', unavailableText: 'Tente novamente em instantes.',
    preview: 'Pré-visualização', previewDraft: 'Você está vendo um rascunho não publicado.', previewExpired: 'Este link de pré-visualização expirou. Abra-o novamente no CMS.', empty: 'Esta página ainda não tem conteúdo.' },
} as const satisfies Record<SiteLocale, Record<string, string>>

export type Messages = Record<keyof typeof messages['en'], string>
export const messagesFor = (locale: SiteLocale): Messages => messages[locale] ?? messages.en

export function price(value: number, currency: string, locale: SiteLocale): string {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value) } catch { return `${currency} ${value}` }
}
export function longDate(value: string, locale: SiteLocale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))
}
