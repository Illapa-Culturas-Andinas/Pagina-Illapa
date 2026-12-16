import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './team.css'

/** Inicial de una persona, sin el tratamiento («Mag. Carmen» → «C»). */
const initialOf = (name: string) => name.replace(/^\p{L}{2,4}\.\s*/u, '').charAt(0)

/** Equipo: una rejilla de personas con foto redonda, nombre y cargo. */
export const Team: Block<'team'> = ({ data, context }) => (
  <Section name="team" title={data} align={alignOf(context)}>
    <ul className="team">
      {data.items.map((person, index) => (
        <li key={index} className="team__person">
          {person.image ? (
            <Picture image={{ ...person.image, alt: person.name }} />
          ) : (
            <span className="team__initial" aria-hidden="true">
              {initialOf(person.name)}
            </span>
          )}
          <strong>{person.name}</strong>
          {person.role && <span className="team__role">{person.role}</span>}
        </li>
      ))}
    </ul>
  </Section>
)
