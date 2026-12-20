import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // El núcleo no conoce a las aplicaciones: solo Node y su propio código.
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@platform/*', '**/apps/**'], message: 'El núcleo no importa de las aplicaciones.' }] },
      ],
    },
  },
)
