/** Quarantine legacy public/media files, including installations with the old Docker mount. */
export function proxy() {
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
}

export const config = { matcher: ['/media/:path*', '/api/media/file/:path*'] }
