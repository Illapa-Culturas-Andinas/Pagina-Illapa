'use client'
import { useMemo, useState } from 'react'
import type { PageCard } from '../../../../../../packages/contracts/content.ts'
import type { Messages } from '../../../lib/messages'
import type { Market } from '../../../lib/site'
import { TourCard } from './card'

const durations = { short: [1, 3], medium: [4, 7], long: [8, 365] } as const
type Duration = keyof typeof durations
const budgetSteps = [500, 1000, 1500, 2500]

/** Texto sin tildes ni mayúsculas, para buscar «machu» y encontrar «Machu Picchu». */
const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Filters = { query: string; duration: Duration | ''; difficulty: string; budget: string }
const noFilters: Filters = { query: '', duration: '', difficulty: '', budget: '' }

function matches(card: PageCard, filters: Filters): boolean {
  const facts = card.facts
  if (
    filters.query &&
    !fold(`${card.title} ${facts?.route ?? ''} ${card.excerpt ?? ''}`).includes(fold(filters.query))
  ) {
    return false
  }
  if (filters.duration) {
    const [from, to] = durations[filters.duration]
    if (!facts?.days || facts.days < from || facts.days > to) return false
  }
  if (filters.difficulty && facts?.difficulty !== filters.difficulty) return false
  if (filters.budget && (!facts?.priceFrom || facts.priceFrom > Number(filters.budget))) return false
  return true
}

/** Buscador y filtros de un listado de tours: por texto, duración, dificultad y precio máximo. */
export function TourFilter({ cards, market, text }: { cards: PageCard[]; market: Market; text: Messages }) {
  const [filters, setFilters] = useState<Filters>(noFilters)
  const set = (change: Partial<Filters>) => setFilters(current => ({ ...current, ...change }))

  const difficulties = useMemo(() => [...new Set(cards.flatMap(card => card.facts?.difficulty ?? []))].sort(), [cards])
  const budgets = useMemo(() => {
    const top = Math.max(0, ...cards.map(card => card.facts?.priceFrom ?? 0))
    return budgetSteps.filter(limit => limit < top)
  }, [cards])
  const shown = cards.filter(card => matches(card, filters))
  const active = Object.values(filters).some(Boolean)

  return (
    <>
      <form className="filters" role="search" onSubmit={event => event.preventDefault()}>
        <label className="field">
          {text.search}
          <input
            type="search"
            value={filters.query}
            onChange={event => set({ query: event.target.value })}
            placeholder={text.searchHint}
          />
        </label>
        <label className="field">
          {text.duration}
          <select value={filters.duration} onChange={event => set({ duration: event.target.value as Duration | '' })}>
            <option value="">{text.any}</option>
            <option value="short">1–3 {text.days}</option>
            <option value="medium">4–7 {text.days}</option>
            <option value="long">8+ {text.days}</option>
          </select>
        </label>
        {difficulties.length > 1 && (
          <label className="field">
            {text.difficulty}
            <select value={filters.difficulty} onChange={event => set({ difficulty: event.target.value })}>
              <option value="">{text.any}</option>
              {difficulties.map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
        {budgets.length > 0 && (
          <label className="field">
            {text.maxPrice}
            <select value={filters.budget} onChange={event => set({ budget: event.target.value })}>
              <option value="">{text.any}</option>
              {budgets.map(value => (
                <option key={value} value={value}>
                  USD {value}
                </option>
              ))}
            </select>
          </label>
        )}
        {active && (
          <button type="button" className="button button--outline" onClick={() => setFilters(noFilters)}>
            {text.clear}
          </button>
        )}
      </form>
      <p className="filters__count" role="status">
        {shown.length} {text.results}
      </p>
      {shown.length ? (
        <ul className="cards cards--tours">
          {shown.map(card => (
            <TourCard key={card.path} card={card} market={market} text={text} />
          ))}
        </ul>
      ) : (
        <p className="filters__empty">{text.noResults}</p>
      )}
    </>
  )
}
