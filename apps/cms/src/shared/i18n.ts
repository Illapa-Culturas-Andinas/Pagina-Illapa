/** Etiquetas del panel en los tres idiomas de los sitios. El idioma del panel sigue al sitio activo. */
export type Label = { es: string; en: string; pt: string }
export const l = (es: string, en: string, pt: string): Label => ({ es, en, pt })
export const adminLanguages = ['es', 'en', 'pt'] as const
export type AdminLanguage = (typeof adminLanguages)[number]

/** Mensaje en el idioma del panel de quien hace la petición (los errores también se traducen). */
export const say = (req: { i18n?: { language?: string } } | null | undefined, label: Label): string =>
  label[req?.i18n?.language as AdminLanguage] ?? label.es
