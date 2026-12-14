import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { lines, longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

const cellsOf = (value: unknown) =>
  String(value ?? '')
    .split(/\r?\n/)
    .map(cell => cell.trim())

/** Tabla de datos: columnas fijas y una fila por línea de celdas. */
export const table = define<'table'>({
  label: l('Tabla', 'Table', 'Tabela'),
  fields: [
    title,
    text('caption', l('Descripción de la tabla', 'Table caption', 'Descrição da tabela')),
    lines('columns', l('Columnas', 'Columns', 'Colunas')),
    rows(
      'rows',
      l('Filas', 'Rows', 'Linhas'),
      l('Fila', 'Row', 'Linha'),
      [
        longText('cells', l('Celdas', 'Cells', 'Células'), {
          required: true,
          admin: {
            description: l(
              'Una celda por línea, en el orden de las columnas.',
              'One cell per line, in column order.',
              'Uma célula por linha, na ordem das colunas.',
            ),
          },
        }),
      ],
      40,
    ),
  ],
  project: block => {
    const columns = read.lines(block.columns)
    // Cada fila tiene exactamente una celda por columna: lo que sobra se descarta y lo que falta queda vacío.
    const body = read
      .list(block.rows)
      .map(row => cellsOf(row.cells))
      .filter(cells => cells.some(Boolean))
      .map(cells => columns.map((_, index) => cells[index] ?? ''))
    if (!columns.length || !body.length) return null
    return { ...read.titled(block), caption: read.str(block.caption), columns, rows: body }
  },
})
