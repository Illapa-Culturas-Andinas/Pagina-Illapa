import type { AdminLanguage } from '../i18n.ts'

/** Textos propios del panel (los de Payload ya vienen traducidos). */
const messages = {
  es: {
    activeSite: 'Sitio activo', allSites: 'Todos los sitios', activity: 'Actividad reciente', userActivity: 'Actividad de esta cuenta',
    noActivity: 'Aún no hay actividad registrada.', when: 'Fecha', who: 'Usuario', what: 'Acción', where: 'Sitio', deletedUser: 'cuenta eliminada',
    actions: { login: 'Inició sesión', create: 'Creó', update: 'Editó', publish: 'Publicó', delete: 'Eliminó' },
    collections: { users: 'usuario', sites: 'sitio', media: 'imagen', categories: 'categoría', templates: 'plantilla', pages: 'página', redirects: 'redirección' },
    welcome: 'Hola', dashboardLead: 'Está trabajando en', dashboardAll: 'Está viendo todos los sitios. Elija uno arriba para trabajar en su idioma.',
    templateNote: 'Los componentes y su orden vienen de la plantilla. Aquí completa el contenido de cada uno; puede ocultar los que esta página no necesite.', templateEdit: 'Reordenar en la plantilla (vale para todas sus páginas)',
    pendingReview: 'Listas para revisar', recentPages: 'Últimas páginas editadas', pendingDrafts: 'Borradores pendientes', byTemplate: 'Páginas por plantilla', nothingYet: 'Aún no hay páginas.', noDrafts: 'No hay borradores pendientes.',
    copyTitle: 'Copiar a otro sitio', copyHelp: 'Crea un borrador con el mismo contenido en otro sitio, listo para traducir.', copyChoose: 'Elija el sitio…', copyAction: 'Copiar', copyFailed: 'No se pudo copiar la página.',
    templatePreview: 'Probar este orden con una página', templatePreviewHelp: 'Arrastre los componentes y vea aquí el resultado antes de guardar.', templatePreviewPage: 'Elija una página de ejemplo…', templatePreviewEmpty: 'Aún no hay páginas que usen esta plantilla.',
    inquiries: 'Consultas', remove: 'Eliminar', removeConfirm: '¿Eliminar esta consulta?', yes: 'Sí, eliminar', no: 'Cancelar', removeFailed: 'No se pudo eliminar.', inquiriesOf: 'Consultas recibidas en', inquiriesAll: 'Consultas recibidas en todos los sitios. Elija un sitio arriba para filtrar.', inquiriesEmpty: 'Aún no ha llegado ninguna consulta.', inquiriesOff: 'La recepción de consultas no está configurada en este entorno.', inquiriesError: 'No se pudo consultar el servicio de consultas. Vuelva a intentarlo.', inquiriesDenied: 'Solo los administradores pueden ver las consultas.',
    newPage: 'Nueva página', viewSite: 'Ver el sitio', pagesTotal: 'páginas', pageOne: 'página', published: 'publicadas', drafts: 'borradores',
  },
  en: {
    activeSite: 'Active site', allSites: 'All sites', activity: 'Recent activity', userActivity: 'Activity of this account',
    noActivity: 'No activity recorded yet.', when: 'Date', who: 'User', what: 'Action', where: 'Site', deletedUser: 'deleted account',
    actions: { login: 'Signed in', create: 'Created', update: 'Edited', publish: 'Published', delete: 'Deleted' },
    collections: { users: 'user', sites: 'site', media: 'image', categories: 'category', templates: 'template', pages: 'page', redirects: 'redirect' },
    welcome: 'Hello', dashboardLead: 'You are working on', dashboardAll: 'You are viewing every site. Pick one above to work in its language.',
    templateNote: 'The components and their order come from the template. Here you fill in each one; you can hide those this page does not need.', templateEdit: 'Reorder in the template (applies to all its pages)',
    pendingReview: 'Ready for review', recentPages: 'Recently edited pages', pendingDrafts: 'Pending drafts', byTemplate: 'Pages by template', nothingYet: 'No pages yet.', noDrafts: 'No pending drafts.',
    copyTitle: 'Copy to another site', copyHelp: 'Creates a draft with the same content on another site, ready to translate.', copyChoose: 'Choose the site…', copyAction: 'Copy', copyFailed: 'The page could not be copied.',
    templatePreview: 'Try this order with a page', templatePreviewHelp: 'Drag the components and see the result here before saving.', templatePreviewPage: 'Choose a sample page…', templatePreviewEmpty: 'No pages use this template yet.',
    inquiries: 'Inquiries', remove: 'Delete', removeConfirm: 'Delete this inquiry?', yes: 'Yes, delete', no: 'Cancel', removeFailed: 'It could not be deleted.', inquiriesOf: 'Inquiries received on', inquiriesAll: 'Inquiries received on every site. Pick a site above to filter.', inquiriesEmpty: 'No inquiries have arrived yet.', inquiriesOff: 'Inquiry reception is not configured in this environment.', inquiriesError: 'The inquiry service could not be reached. Try again.', inquiriesDenied: 'Only administrators can see inquiries.',
    newPage: 'New page', viewSite: 'View site', pagesTotal: 'pages', pageOne: 'page', published: 'published', drafts: 'drafts',
  },
  pt: {
    activeSite: 'Site ativo', allSites: 'Todos os sites', activity: 'Atividade recente', userActivity: 'Atividade desta conta',
    noActivity: 'Ainda não há atividade registrada.', when: 'Data', who: 'Usuário', what: 'Ação', where: 'Site', deletedUser: 'conta excluída',
    actions: { login: 'Entrou', create: 'Criou', update: 'Editou', publish: 'Publicou', delete: 'Excluiu' },
    collections: { users: 'usuário', sites: 'site', media: 'imagem', categories: 'categoria', templates: 'modelo', pages: 'página', redirects: 'redirecionamento' },
    welcome: 'Olá', dashboardLead: 'Você está trabalhando em', dashboardAll: 'Você está vendo todos os sites. Escolha um acima para trabalhar no idioma dele.',
    templateNote: 'Os componentes e sua ordem vêm do modelo. Aqui você preenche cada um; pode ocultar os que esta página não precisa.', templateEdit: 'Reordenar no modelo (vale para todas as suas páginas)',
    pendingReview: 'Prontas para revisão', recentPages: 'Últimas páginas editadas', pendingDrafts: 'Rascunhos pendentes', byTemplate: 'Páginas por modelo', nothingYet: 'Ainda não há páginas.', noDrafts: 'Não há rascunhos pendentes.',
    copyTitle: 'Copiar para outro site', copyHelp: 'Cria um rascunho com o mesmo conteúdo em outro site, pronto para traduzir.', copyChoose: 'Escolha o site…', copyAction: 'Copiar', copyFailed: 'Não foi possível copiar a página.',
    templatePreview: 'Testar esta ordem com uma página', templatePreviewHelp: 'Arraste os componentes e veja aqui o resultado antes de salvar.', templatePreviewPage: 'Escolha uma página de exemplo…', templatePreviewEmpty: 'Ainda não há páginas que usem este modelo.',
    inquiries: 'Consultas', remove: 'Excluir', removeConfirm: 'Excluir esta consulta?', yes: 'Sim, excluir', no: 'Cancelar', removeFailed: 'Não foi possível excluir.', inquiriesOf: 'Consultas recebidas em', inquiriesAll: 'Consultas recebidas em todos os sites. Escolha um site acima para filtrar.', inquiriesEmpty: 'Ainda não chegou nenhuma consulta.', inquiriesOff: 'O recebimento de consultas não está configurado neste ambiente.', inquiriesError: 'Não foi possível consultar o serviço de consultas. Tente novamente.', inquiriesDenied: 'Somente administradores podem ver as consultas.',
    newPage: 'Nova página', viewSite: 'Ver o site', pagesTotal: 'páginas', pageOne: 'página', published: 'publicadas', drafts: 'rascunhos',
  },
} as const

export type Messages = typeof messages[AdminLanguage]
export const messagesFor = (language: string | undefined): Messages => messages[(language as AdminLanguage) in messages ? language as AdminLanguage : 'es']
