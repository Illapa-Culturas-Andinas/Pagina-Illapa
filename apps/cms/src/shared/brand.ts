/** Nombre de la organización que usa la plataforma (variable CMS_BRAND_NAME). El código no nombra a ninguna. */
export const brandName = () => process.env.CMS_BRAND_NAME?.trim() || 'CMS'
