/** Etiquetas del panel en los tres idiomas de los sitios. El idioma del panel sigue al sitio activo. */
export type Label = { es: string; en: string; pt: string }
export const l = (es: string, en: string, pt: string): Label => ({ es, en, pt })
export const adminLanguages = ['es', 'en', 'pt'] as const
export type AdminLanguage = typeof adminLanguages[number]
