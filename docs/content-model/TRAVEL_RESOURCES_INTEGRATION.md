# Travel resources integration base

> Registro historico de una base temporal anterior. En el candidato de consolidacion, los PR Draft #10-25 son ancestros de HEAD y el workspace descubre `travel-resources` desde la configuracion confiable del servidor. La extension continua siendo fixture, no una coleccion comercial productiva.

This temporary branch combines the reviewed CMS slices for a disposable extension proof. It is not a merge to `main`.

| Layer | Source | Base | Integration |
| --- | --- | --- | --- |
| Core | PR #13, `35d50cf` | `main` `b18cca5` | branch starting point |
| Private taxonomies | PR #14, `dfbe353` | `35d50cf` | merge commit preceding `dfff9fa` |
| Reusable fields and blocks | PR #15, `402aebe` | `35d50cf` | merge commit `dfff9fa` |

The first merge had no conflicts. The second had conflicts in `apps/cms/src/collections/content/fields.ts` and `apps/cms/src/admin/EditorialWorkspace.tsx`. The resolution retains taxonomies and the destination-specific parent label, uses the reusable field and block factories, and retains read-only block controls. The other shared files merged automatically. CMS lint, typecheck, and 27 unit tests passed on this integration base.

PR #10 (`269f8f4`) remains a separate draft based on `main`. Its media work overlaps the editorial fields, workflow, workspace, configuration, migration registry, and integration tests. Governed-media coverage for `travel-resources` requires a separately reviewed integration and is not part of this base. External media references in the current core do not grant media access.
