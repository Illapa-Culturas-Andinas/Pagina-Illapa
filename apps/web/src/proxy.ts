import { NextResponse } from 'next/server'

/** La vista previa nunca se indexa ni se cachea, y solo el CMS puede enmarcarla. */
export function proxy() {
  const response = NextResponse.next()
  const origins = [process.env.CMS_BASE_URL, ...(process.env.CMS_ADMIN_ORIGINS ?? '').split(/[\s,]+/)]
    .flatMap(value => { try { return value ? [new URL(value).origin] : [] } catch { return [] } })
  response.headers.set('Content-Security-Policy', `frame-ancestors ${origins.length ? [...new Set(origins)].join(' ') : "'none'"}`)
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export const config = { matcher: ['/preview/:path*'] }
