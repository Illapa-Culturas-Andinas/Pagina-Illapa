'use client'
import { useField, useTranslation } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { focusOf } from '@platform/kernel/images'
import { fitIn, idealSize, imageSlots, type ImageSlot, type Shape, type Slot } from '../../shared/imageSlots'
import type { Media } from '../../payload-types'
import { messagesFor } from '../shared/messages'

const pixels = ({ width, height }: { width: number; height?: number }) =>
  height ? `${width} × ${height} px` : `${width} px`

const idOf = (value: unknown) => (value && typeof value === 'object' ? (value as { id?: unknown }).id : value)

/** Las fotos elegidas en el campo, leídas de la biblioteca. */
export function usePhotos(value: unknown) {
  const ids = (Array.isArray(value) ? value : [value]).map(idOf).filter(Boolean).join(',')
  const [read, setRead] = useState<{ ids: string; photos: Media[] }>({ ids: '', photos: [] })
  useEffect(() => {
    if (!ids) return
    const controller = new AbortController()
    fetch(`/api/media?depth=0&limit=30&where[id][in]=${ids}`, { credentials: 'include', signal: controller.signal })
      .then(response => (response.ok ? response.json() : { docs: [] }))
      .then(({ docs }: { docs: Media[] }) => setRead({ ids, photos: docs }))
      // Es solo una ayuda: sin respuesta, el campo funciona igual.
      .catch(() => {})
    return () => controller.abort()
  }, [ids])
  return read.ids === ids ? read.photos : []
}

/**
 * Bajo un campo de imagen: la medida ideal de su hueco en la plantilla, cómo queda la foto elegida en cada pantalla
 * y un aviso si es demasiado pequeña.
 */
export function ImageFit({ path, slot, shows }: { path: string; slot: ImageSlot; shows: 'wide' | 'small' }) {
  const text = messagesFor(useTranslation().i18n.language)
  const { value } = useField<unknown>({ path })
  // La foto propia del móvil manda: con ella, la principal solo se ve en pantallas grandes.
  const { value: own } = useField<unknown>({ path: path.replace(/[^.]+$/, 'smallImage') })
  const photos = usePhotos(value)
  const { wide, small }: Slot = imageSlots[slot]
  const views: { label: string; shape: Shape }[] =
    shows === 'small' && small
      ? [{ label: text.imageSmall, shape: small }]
      : [
          { label: small ? text.imageWide : text.imageEvery, shape: wide },
          ...(small && !own ? [{ label: text.imageSmall, shape: small }] : []),
        ]
  return (
    <div className="cms-fit">
      <p>
        {text.imageIdeal}:{' '}
        {views.map(({ label, shape }) => `${pixels(idealSize(shape))} (${label.toLowerCase()})`).join(' · ')}.{' '}
        {wide.frame ? text.imageCut : text.imageWhole}
      </p>
      {photos.map(photo => {
        const source = photo.sourceUrl || photo.sizes?.card?.url || photo.url
        const focus = focusOf(photo.focalX, photo.focalY)
        return (
          <div className="cms-fit__photo" key={photo.id}>
            {views.map(({ label, shape }) => {
              const cut = fitIn(photo, shape)
              if (!source || !cut) return null
              return (
                <figure key={label}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura del panel, ya reducida */}
                  <img
                    src={source}
                    alt=""
                    style={{
                      aspectRatio: `${cut.width} / ${cut.height}`,
                      objectPosition: `${focus.x}% ${focus.y}%`,
                    }}
                  />
                  <figcaption>
                    {label}
                    {cut.small && <strong> {text.imageTooSmall(pixels(cut))}</strong>}
                  </figcaption>
                </figure>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
