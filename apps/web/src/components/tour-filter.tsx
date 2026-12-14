'use client'
import { useMemo, useState } from 'react'
import type { PageCard } from '../../../../packages/contracts/content.ts'
import type { Messages } from '../lib/messages'
import type { Market } from '../lib/sites'
import { Card } from './card'

const durations = { short: [1, 3], medium: [4, 7], long: [8, 365] } as const
const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Buscador y filtros de un listado de tours: por texto, duración, dificultad y precio máximo. */
export function TourFilter({ cards, market, text }: { cards: PageCard[]; market: Market; text: Messages }) {
  const [query, setQuery] = useState(''), [duration, setDuration] = useState(''), [difficulty, setDifficulty] = useState(''), [budget, setBudget] = useState('')
  const difficulties = useMemo(() => [...new Set(cards.flatMap(card => card.facts?.difficulty ?? []))].sort(), [cards])
  const budgets = useMemo(() => {
    const top = Math.max(0, ...cards.map(card => card.facts?.priceFrom ?? 0))
    return [500, 1000, 1500, 2500].filter(limit => limit < top)
  }, [cards])
  const shown = cards.filter(card => {
    const facts = card.facts
    if (query && !fold(`${card.title} ${facts?.route ?? ''} ${card.excerpt ?? ''}`).includes(fold(query))) return false
    if (duration) { const [from, to] = durations[duration as keyof typeof durations]; if (!facts?.days || facts.days < from || facts.days > to) return false }
    if (difficulty && facts?.difficulty !== difficulty) return false
    if (budget && (!facts?.priceFrom || facts.priceFrom > Number(budget))) return false
    return true
  })
  const active = Boolean(query || duration || difficulty || budget)
  return <>
    <form className="filters" role="search" onSubmit={event => event.preventDefault()}>
      <label>{text.search}<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={text.searchHint} /></label>
      <label>{text.duration}<select value={duration} onChange={event => setDuration(event.target.value)}>
        <option value="">{text.any}</option><option value="short">1–3 {text.days}</option><option value="medium">4–7 {text.days}</option><option value="long">8+ {text.days}</option>
      </select></label>
      {difficulties.length > 1 && <label>{text.difficulty}<select value={difficulty} onChange={event => setDifficulty(event.target.value)}>
        <option value="">{text.any}</option>{difficulties.map(value => <option key={value}>{value}</option>)}
      </select></label>}
      {budgets.length > 0 && <label>{text.maxPrice}<select value={budget} onChange={event => setBudget(event.target.value)}>
        <option value="">{text.any}</option>{budgets.map(value => <option key={value} value={value}>USD {value}</option>)}
      </select></label>}
      {active && <button type="button" className="button button--text" onClick={() => { setQuery(''); setDuration(''); setDifficulty(''); setBudget('') }}>{text.clear}</button>}
    </form>
    <p className="filters__count" role="status">{shown.length} {text.results}</p>
    {shown.length ? <ul className="cards">{shown.map(card => <Card key={card.path} card={card} style="tours" market={market} text={text} />)}</ul>
      : <p className="filters__empty">{text.noResults}</p>}
  </>
}
