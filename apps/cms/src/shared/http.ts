/** Respuesta JSON que ni el navegador ni un proxy deben guardar. */
export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
