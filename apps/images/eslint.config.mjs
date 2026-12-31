import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'
import { boundaries } from '../../eslint.boundaries.mjs'

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  boundaries('images'),
)
