/** Texto sin tildes ni mayúsculas, para buscar «machu» y encontrar «Machu Picchu». */
export const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
