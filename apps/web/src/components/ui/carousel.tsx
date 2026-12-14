'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icon'

/**
 * Carrusel accesible: una lista que se desplaza de forma nativa (teclado, rueda, dedo) con
 * ajuste a cada elemento. Los botones solo aparecen cuando hay más elementos de los que caben.
 */
export function Carousel({
  children,
  labels,
  className = '',
}: {
  children: ReactNode
  labels: { previous: string; next: string }
  className?: string
}) {
  const track = useRef<HTMLUListElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })

  useEffect(() => {
    const list = track.current
    if (!list) return
    const update = () =>
      setEdges({
        start: list.scrollLeft <= 4,
        end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 4,
      })
    update()
    list.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(list)
    return () => {
      list.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [])

  const move = (direction: 1 | -1) => {
    const list = track.current
    if (list) list.scrollBy({ left: direction * list.clientWidth * 0.9, behavior: 'smooth' })
  }
  const scrollable = !(edges.start && edges.end)

  return (
    <div className={`carousel ${className}`.trim()}>
      {scrollable && (
        <button
          type="button"
          className="carousel__button carousel__button--previous"
          onClick={() => move(-1)}
          disabled={edges.start}
          aria-label={labels.previous}
        >
          <Icon name="chevron-left" />
        </button>
      )}
      <ul ref={track} className="carousel__track" tabIndex={scrollable ? 0 : undefined}>
        {children}
      </ul>
      {scrollable && (
        <button
          type="button"
          className="carousel__button carousel__button--next"
          onClick={() => move(1)}
          disabled={edges.end}
          aria-label={labels.next}
        >
          <Icon name="chevron-right" />
        </button>
      )}
    </div>
  )
}
