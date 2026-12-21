# Cómo contribuir

## Preparar el entorno

Node 26.15.1 (`.node-version`) y pnpm 11, instalado aparte (Node 26 no trae corepack). La puesta en marcha completa está en el
[README](README.md).

```bash
pnpm install --frozen-lockfile
```

TypeScript 7 compila y comprueba los tipos: `tsc` sale de `@typescript/native`, un alias de `typescript@7`.
El paquete `typescript` es a propósito la API de TypeScript 6 (`@typescript/typescript6`), porque TypeScript 7 no
la trae y la siguen necesitando typescript-eslint y openapi-typescript. Es la configuración que documentan Next.js y
Microsoft; no cambies ese alias por `typescript@7`.

## Flujo de trabajo

1. Cree una rama desde `main`. Nadie trabaja directamente sobre `main`.
2. Haga commits pequeños, en español, con el formato `tipo(ámbito): qué cambia`
   (`feat`, `fix`, `docs`, `test`, `chore`, `refactor`). Ejemplo: `fix(web): el pie no desborda en móvil`.
3. Antes de abrir el PR, ejecute lo mismo que el CI:

   ```bash
   pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm openapi:validate && pnpm build
   ```

   Si cambió campos o componentes del CMS, regenere y confirme los archivos generados:

   ```bash
   pnpm --filter @platform/cms generate:types
   pnpm --filter @platform/cms generate:importmap
   pnpm --filter @platform/cms migrate:create nombre_del_cambio
   ```

4. Abra el PR hacia `main` con la plantilla. Se fusiona con el CI en verde y la revisión de un
   dueño del código (`.github/CODEOWNERS`), con commit de merge.
5. Anote el cambio en [CHANGELOG.md](CHANGELOG.md) si lo nota quien usa la web, el panel o la API.

## Reglas del código

- Lo que sirve a más de un lugar vive en un solo sitio y se importa; antes de escribir algo, busque si ya existe.
- La web no llama a terceros, el CMS solo gestiona contenido y las integraciones viven en la API.
- Los secretos van en variables de entorno. Vea [SECURITY.md](SECURITY.md).
- La arquitectura y la guía para añadir un componente están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).
