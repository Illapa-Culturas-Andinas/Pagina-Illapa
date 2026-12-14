import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './table.css'

/** Tabla de datos. En pantallas estrechas se desplaza dentro de su marco, sin romper la página. */
export const Table: Block<'table'> = ({ data, context }) => (
  <Section name="table" title={data} align={alignOf(context)}>
    <div className="table" role="region" tabIndex={0} aria-label={data.caption ?? data.heading}>
      <table>
        {data.caption && <caption>{data.caption}</caption>}
        <thead>
          <tr>
            {data.columns.map((column, index) => (
              <th key={index} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, position) =>
                position === 0 ? (
                  <th key={position} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={position}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Section>
)
