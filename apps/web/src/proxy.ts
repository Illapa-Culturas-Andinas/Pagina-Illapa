import { NextResponse } from 'next/server'
import { previewHeaders } from './preview/headers'

/** HU-04 (RF-13): la vista previa del borrador nunca se indexa ni se cachea, y
 * solo el CMS puede enmarcarla. Se fija aquí, en tiempo de ejecución: las
 * cabeceras de `next.config.ts` quedan resueltas al compilar. */
export function proxy() {
  const response = NextResponse.next()
  for (const [name, value] of Object.entries(previewHeaders(process.env))) response.headers.set(name, value)
  return response
}

export const config = { matcher: ['/preview', '/preview/:path*'] }
