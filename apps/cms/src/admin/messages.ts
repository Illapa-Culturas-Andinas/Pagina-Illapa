import type { AdminLanguage } from '../i18n.ts'

/** Textos propios del panel (los de Payload ya vienen traducidos). */
const messages = {
  es: {
    activeSite: 'Sitio activo', allSites: 'Todos los sitios', activity: 'Actividad reciente', userActivity: 'Actividad de esta cuenta',
    noActivity: 'Aún no hay actividad registrada.', when: 'Fecha', who: 'Usuario', what: 'Acción', where: 'Sitio', deletedUser: 'cuenta eliminada',
    actions: { login: 'Inició sesión', create: 'Creó', update: 'Editó', publish: 'Publicó', delete: 'Eliminó' },
    collections: { users: 'usuario', sites: 'sitio', media: 'imagen', categories: 'categoría', templates: 'plantilla', pages: 'página' },
    welcome: 'Hola', dashboardLead: 'Está trabajando en', dashboardAll: 'Está viendo todos los sitios. Elija uno arriba para trabajar en su idioma.',
    templateNote: 'Los componentes y su orden vienen de la plantilla. Aquí completa el contenido de cada uno; puede ocultar los que esta página no necesite.', templateEdit: 'Reordenar en la plantilla (vale para todas sus páginas)',
    newPage: 'Nueva página', viewSite: 'Ver el sitio', pagesTotal: 'páginas', published: 'publicadas', drafts: 'borradores',
  },
  en: {
    activeSite: 'Active site', allSites: 'All sites', activity: 'Recent activity', userActivity: 'Activity of this account',
    noActivity: 'No activity recorded yet.', when: 'Date', who: 'User', what: 'Action', where: 'Site', deletedUser: 'deleted account',
    actions: { login: 'Signed in', create: 'Created', update: 'Edited', publish: 'Published', delete: 'Deleted' },
    collections: { users: 'user', sites: 'site', media: 'image', categories: 'category', templates: 'template', pages: 'page' },
    welcome: 'Hello', dashboardLead: 'You are working on', dashboardAll: 'You are viewing every site. Pick one above to work in its language.',
    templateNote: 'The components and their order come from the template. Here you fill in each one; you can hide those this page does not need.', templateEdit: 'Reorder in the template (applies to all its pages)',
    newPage: 'New page', viewSite: 'View site', pagesTotal: 'pages', published: 'published', drafts: 'drafts',
  },
  pt: {
    activeSite: 'Site ativo', allSites: 'Todos os sites', activity: 'Atividade recente', userActivity: 'Atividade desta conta',
    noActivity: 'Ainda não há atividade registrada.', when: 'Data', who: 'Usuário', what: 'Ação', where: 'Site', deletedUser: 'conta excluída',
    actions: { login: 'Entrou', create: 'Criou', update: 'Editou', publish: 'Publicou', delete: 'Excluiu' },
    collections: { users: 'usuário', sites: 'site', media: 'imagem', categories: 'categoria', templates: 'modelo', pages: 'página' },
    welcome: 'Olá', dashboardLead: 'Você está trabalhando em', dashboardAll: 'Você está vendo todos os sites. Escolha um acima para trabalhar no idioma dele.',
    templateNote: 'Os componentes e sua ordem vêm do modelo. Aqui você preenche cada um; pode ocultar os que esta página não precisa.', templateEdit: 'Reordenar no modelo (vale para todas as suas páginas)',
    newPage: 'Nova página', viewSite: 'Ver o site', pagesTotal: 'páginas', published: 'publicadas', drafts: 'rascunhos',
  },
} as const

export type Messages = typeof messages[AdminLanguage]
export const messagesFor = (language: string | undefined): Messages => messages[(language as AdminLanguage) in messages ? language as AdminLanguage : 'es']
