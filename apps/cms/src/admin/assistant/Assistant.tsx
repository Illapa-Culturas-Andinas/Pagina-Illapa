import type { AdminViewServerProps } from 'payload'
import { apiPublicUrl, panelApi } from '../../shared/platform'
import { messagesFor } from '../shared/messages'
import { PanelLink, panelSession, PanelView } from '../shared/PanelView'
import { Chat } from './Chat'

/** Chat con el asistente de contenidos. Con `?page=<id>` trabaja sobre esa página. */
export async function AssistantView(props: AdminViewServerProps) {
  const { req, text } = panelSession(props)
  const pageId = Number(props.searchParams?.page) || null
  // Se lee con los permisos de quien abre el chat: una página ajena no se muestra.
  const page = pageId
    ? await req.payload
        .findByID({
          collection: 'pages',
          id: pageId,
          req,
          overrideAccess: false,
          draft: true,
          depth: 0,
          disableErrors: true,
          select: { title: true },
        })
        .catch(() => null)
    : null
  // La API dice si el asistente está disponible; el navegador habla con ella directamente.
  const apiUrl = apiPublicUrl()
  const enabled = await panelApi(req.user!)
    ?.GET('/v1/assistant/status', { signal: AbortSignal.timeout(6000) })
    .then(({ data }) => data?.enabled === true)
    .catch(() => false)
  return (
    <PanelView view={props} className="cms-assistant">
      <h1>{text.assistant}</h1>
      <p className="cms-assistant__lead">{text.assistantLead}</p>
      {apiUrl && enabled ? (
        <Chat
          apiUrl={apiUrl}
          page={page ? { id: page.id as number, title: String(page.title ?? '') } : null}
          text={{
            assistantNew: text.assistantNew,
            assistantHistory: text.assistantHistory,
            assistantEmpty: text.assistantEmpty,
            assistantPlaceholder: text.assistantPlaceholder,
            assistantSend: text.assistantSend,
            assistantThinking: text.assistantThinking,
            assistantError: text.assistantError,
            assistantTimeout: text.assistantTimeout,
            assistantLimit: text.assistantLimit,
            assistantYou: text.assistantYou,
            assistant: text.assistant,
            assistantPage: text.assistantPage,
            assistantOpenPage: text.assistantOpenPage,
            assistantSaved: text.assistantSaved,
          }}
        />
      ) : (
        <p>{text.assistantOff}</p>
      )}
    </PanelView>
  )
}

/** Enlace en la navegación, para toda cuenta con sesión. */
export function AssistantLink({ i18n }: { i18n?: { language?: string } }) {
  return <PanelLink href="/admin/asistente">{messagesFor(i18n?.language).assistant}</PanelLink>
}
