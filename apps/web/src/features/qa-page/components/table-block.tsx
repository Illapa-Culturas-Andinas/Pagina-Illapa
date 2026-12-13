import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'table' }>
}

export function TableBlock({ component }: Props) {
  return (
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <caption>{component.caption}</caption>
        <thead>
          <tr>
            {component.columns.map((column, index) => (
              <th key={index} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {component.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {component.columns.map((_, colIndex) => (
                <td key={colIndex}>{row[colIndex] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
