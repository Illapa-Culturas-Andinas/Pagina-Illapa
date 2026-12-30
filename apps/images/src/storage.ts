import { randomBytes } from 'node:crypto'
import { mkdir, open, rename, rm, writeFile, type FileHandle } from 'node:fs/promises'
import path from 'node:path'

/**
 * Los archivos en disco: una carpeta por imagen, con el original tal como llegó (no se publica; sirve
 * para volver a generar las versiones) y cada versión con su ancho por nombre.
 */
export class Storage {
  constructor(private readonly root: string) {}

  private folder(id: string) {
    return path.join(this.root, id.slice(0, 2), id)
  }

  /** Guarda la imagen entera o nada: se escribe aparte y aparece de una vez. Devuelve su identificador. */
  async save(original: Buffer, variants: { width: number; data: Buffer }[]): Promise<string> {
    const id = randomBytes(8).toString('hex')
    const incoming = path.join(this.root, '.incoming', id)
    await mkdir(incoming, { recursive: true })
    try {
      await writeFile(path.join(incoming, 'original'), original)
      for (const { width, data } of variants) await writeFile(path.join(incoming, `${width}.webp`), data)
      await mkdir(path.dirname(this.folder(id)), { recursive: true })
      await rename(incoming, this.folder(id))
    } catch (error) {
      await rm(incoming, { recursive: true, force: true })
      throw error
    }
    return id
  }

  /** El archivo de una versión, abierto, o `null` si no existe. */
  open(id: string, width: number): Promise<FileHandle | null> {
    return open(path.join(this.folder(id), `${width}.webp`)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
  }

  /** Borrar lo que ya no está no es un error: la orden se puede repetir. */
  async remove(id: string): Promise<void> {
    await rm(this.folder(id), { recursive: true, force: true })
  }

  /** Falla si no se puede escribir (permisos, disco lleno). Retira lo que dejó a medias un corte. */
  async prepare(): Promise<void> {
    const incoming = path.join(this.root, '.incoming')
    await rm(incoming, { recursive: true, force: true })
    await mkdir(incoming, { recursive: true })
  }
}
