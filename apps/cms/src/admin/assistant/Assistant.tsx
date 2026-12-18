import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { assistantUrl } from '../../assistant/index'
import { messagesFor } from '../shared/messages'
import { Chat } from './Chat'

/** Chat con el asistente de contenidos. Con `?page=<id>` trabaja sobre esa página. */
export async function AssistantView(props: AdminViewServerProps) {
  const { initPageResult, params, searchParams } = props
  const { req, permissions, visibleEntities, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const text = messagesFor(req.i18n.language)
  const pageId = Number(searchParams?.page) || null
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
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      <div className="cms-assistant gutter--left gutter--right">
        <h1>{text.assistant}</h1>
        <p className="cms-assistant__lead">{text.assistantLead}</p>
        {assistantUrl() ? (
          <Chat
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
      </div>
    </DefaultTemplate>
  )
}

/** Enlace en la navegación, para toda cuenta con sesión. */
export function AssistantLink({ i18n }: { i18n?: { language?: string } }) {
  return (
    <Link className="nav__link cms-nav-link" href="/admin/asistente">
      {messagesFor(i18n?.language).assistant}
    </Link>
  )
}
