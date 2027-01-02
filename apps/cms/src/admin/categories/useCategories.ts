'use client'
import { useFormFields } from '@payloadcms/ui'
import { useEffect, useMemo, useState } from 'react'
import { idOf } from '../../shared/access'
import { categoryTree, type Category } from './tree'

const reading = new Map<number, Promise<Category[]>>()

/** Varios campos de una misma página piden la lista a la vez: se lee una sola. */
function read(site: number) {
  const pending = reading.get(site)
  if (pending) return pending
  const request = fetch(
    `/api/categories?depth=0&limit=0&where[site][equals]=${site}&select[title]=true&select[path]=true&select[parent]=true`,
    { credentials: 'include' },
  )
    .then(async response => {
      if (!response.ok) throw new Error('categories')
      return ((await response.json()) as { docs: Category[] }).docs
    })
    .finally(() => reading.delete(site))
  reading.set(site, request)
  return request
}

/** Categorías del sitio del documento abierto. Se releen al volver a la ventana, por si se creó una en otra pestaña. */
export function useCategories() {
  const site = Number(useFormFields(([fields]) => idOf(fields.site?.value))) || null
  const [state, setState] = useState<{ site: number | null; list: Category[]; failed?: boolean }>({
    site: null,
    list: [],
  })
  useEffect(() => {
    if (!site) return
    let current = true
    const load = () =>
      void read(site).then(
        list => current && setState({ site, list }),
        () => current && setState(before => (before.site === site ? before : { site, list: [], failed: true })),
      )
    load()
    window.addEventListener('focus', load)
    return () => {
      current = false
      window.removeEventListener('focus', load)
    }
  }, [site])
  const ready = state.site === site
  const tree = useMemo(() => categoryTree(ready ? state.list : []), [ready, state.list])
  return { site, tree, ready: ready && !state.failed, failed: ready && Boolean(state.failed) }
}
