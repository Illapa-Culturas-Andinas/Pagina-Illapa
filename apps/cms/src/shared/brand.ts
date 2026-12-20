import { withoutTrailingSlash } from '@platform/kernel/env'

/** Nombre de la organización que usa la plataforma (variable CMS_BRAND_NAME). El código no nombra a ninguna. */
export const brandName = () => process.env.CMS_BRAND_NAME?.trim() || 'CMS'

/** Dirección pública del CMS, sin barra final: enlaces de los correos y origen aceptado de la sesión. */
export const cmsPublicUrl = () => withoutTrailingSlash(process.env.CMS_PUBLIC_URL || 'http://localhost:3001')
