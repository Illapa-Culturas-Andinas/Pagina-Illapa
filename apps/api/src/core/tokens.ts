/** Lo que el núcleo ofrece a todos los módulos. */
export const API_CONFIG = Symbol('api config')
/** Conexiones a PostgreSQL; `null` si el registro de formularios está desactivado. */
export const DATABASE = Symbol('database')
/** Huellas con clave; `null` si el registro de formularios está desactivado. */
export const HASHER = Symbol('hasher')
/** Configuración del correo saliente; `undefined` si no hay servidor o destinatarios. */
export const MAIL = Symbol('mail')
/** Límites de peticiones compartidos entre réplicas. */
export const LIMITS = Symbol('limits')
/** Comprobación de que un envío público lo hace una persona. */
export const HUMAN = Symbol('human')
/** Métricas y trazas del proceso. */
export const TELEMETRY = Symbol('telemetry')
