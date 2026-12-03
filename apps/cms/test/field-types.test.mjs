import assert from 'node:assert/strict'
import test from 'node:test'
import { validateContent } from '../src/editorial/content.ts'

const decimal = { name: 'measurement', type: 'number', required: true, custom: { illapaDecimal: true }, min: -2, max: 3 }
const flag = { name: 'checked', type: 'checkbox', required: true }
const schema = [{ name: 'details', type: 'group', fields: [{ name: 'samples', type: 'array', fields: [
  { name: 'sections', type: 'blocks', blocks: [{ slug: 'reading', fields: [flag, decimal] }] },
] }] }]
const data = reading => ({ details: { samples: [{ sections: [{ blockType: 'reading', ...reading }] }] } })

for (const complete of [false, true]) {
  test('nested checkbox and decimal values in ' + (complete ? 'complete versions' : 'drafts'), () => {
    for (const checked of [false, true]) for (const measurement of [-2, -1.75, 0, 3]) {
      assert.deepEqual(validateContent(schema, data({ checked, measurement }), complete), [])
    }
    for (const checked of [0, 1, '', 'false', [], {}, () => true]) {
      assert.throws(() => validateContent(schema, data({ checked, measurement: 0 }), complete), /sections.checked/)
    }
    for (const measurement of ['1.2', false, [], {}, NaN, Infinity, -Infinity, -2.01, 3.01]) {
      assert.throws(() => validateContent(schema, data({ checked: true, measurement }), complete), /sections.measurement/)
    }
    for (const key of ['durationDays', 'sortOrder']) {
      assert.throws(() => validateContent([{ name: key, type: 'number' }], { [key]: 1.5 }, complete))
    }
  })
}

test('historical and incomplete drafts tolerate absent values until completeness is required', () => {
  for (const value of [null, undefined]) {
    for (const reading of [{ checked: value, measurement: 0 }, { checked: false, measurement: value }]) {
      assert.deepEqual(validateContent(schema, data(reading), false), [])
      assert.throws(() => validateContent(schema, data(reading), true), /obligatorio/)
    }
  }
})
