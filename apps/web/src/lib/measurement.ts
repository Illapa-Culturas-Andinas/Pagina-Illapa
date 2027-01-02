import type { PublicSite } from '@platform/contracts/content'

export type Measurement = NonNullable<PublicSite['measurement']>
export type Answer = 'yes' | 'no'

const key = 'measurement'
/** Lo que dejan Google Analytics y Clarity en el navegador. */
const theirCookies = /^(_ga|_gid|_gat|_clck|_clsk)/

type Queue = { (...args: unknown[]): void; q?: unknown[] }
type Page = Window & { dataLayer?: unknown[]; gtag?: Queue; clarity?: Queue }

/** Lo que el visitante respondió al aviso de medición, o `null` si aún no lo ha hecho. */
export function savedAnswer(page: Pick<Window, 'localStorage'>): Answer | null {
  try {
    const answer = page.localStorage.getItem(key)
    return answer === 'yes' || answer === 'no' ? answer : null
  } catch {
    return 'no' // sin dónde recordar la respuesta no se puede preguntar en cada página: no se mide
  }
}

/** Guarda la respuesta. Con `null` se olvida, y con ella lo que dejaron las herramientas. */
export function saveAnswer(page: Window, answer: Answer | null) {
  try {
    if (answer) page.localStorage.setItem(key, answer)
    else page.localStorage.removeItem(key)
  } catch {
    // Navegación privada o almacenamiento lleno: se pregunta otra vez en la próxima visita.
  }
  if (answer !== 'yes') forget(page)
}

function forget(page: Window) {
  const labels = page.location.hostname.split('.')
  const domains = labels.slice(0, -1).map((_, index) => `; domain=.${labels.slice(index).join('.')}`)
  for (const cookie of page.document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim()
    if (!theirCookies.test(name)) continue
    for (const domain of ['', ...domains]) page.document.cookie = `${name}=; path=/; max-age=0${domain}`
  }
}

/**
 * Carga las herramientas de medición del sitio. Solo se llama cuando el visitante ha aceptado. El permiso
 * es para medir visitas, no para publicidad: eso se le dice a Google y a Clarity antes que nada.
 */
export function startMeasurement(page: Page, { tagManager, analytics, clarity }: Measurement) {
  const load = (src: string) => {
    const script = page.document.createElement('script')
    script.async = true
    script.src = src
    page.document.head.append(script)
  }
  if (tagManager || analytics) {
    const layer = (page.dataLayer ??= [])
    // Google solo reconoce la orden si recibe el objeto `arguments`, no una lista.
    const gtag: Queue = (page.gtag ??= function () {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments)
    })
    gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    if (tagManager) {
      layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tagManager)}`)
    }
    if (analytics) {
      gtag('js', new Date())
      gtag('config', analytics)
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(analytics)}`)
    }
  }
  if (clarity) {
    const queue: Queue = (page.clarity ??= (...args) => void (queue.q ??= []).push(args))
    queue('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' })
    load(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`)
  }
}
