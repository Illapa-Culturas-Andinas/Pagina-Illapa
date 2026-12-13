# Navegación del panel administrativo (TER-43)

Estado: **implementado** en la rama candidata `agent/illapa-cms-functional-fix` (unidad 0 de la corrección funcional del 07-12-2026). **Verificado** localmente con pruebas unitarias y Playwright sobre bases desechables y el rol `illapa_app`; la verificación en CI remoto y la revisión independiente quedan **pendientes**. La aceptación humana no se acredita en este documento.

## 1. Principio

Una única fuente tipada, `apps/cms/src/admin/navigation/tree.ts`, declara cada módulo, submódulo, destino, regla de coincidencia y predicado de visibilidad. De ella derivan el sidebar, los breadcrumbs, la flecha de regreso, las portadas de **Inicio**, **Usuarios** y **Configuración**, la vista de **Componentes** y el destino tras cambiar de sitio activo.

La visibilidad se evalúa sobre un objeto de autoridad calculado en servidor (`navigation/authority.ts`): administrador global vigente, capacidades globales y unión de capacidades de los sitios accesibles no archivados. **La visibilidad nunca sustituye la autorización**: cada vista, colección y endpoint autoriza por sí mismo en servidor (REST, Local API y PostgreSQL). Las vistas propias redirigen al inicio de sesión cuando no existe una sesión válida (`navigation/requireSession.ts`).

No existe un segundo router: las direcciones son rutas de Payload y Next.js; el estado de los espacios de trabajo se escribe en la URL con entradas nativas del historial, que Next.js sincroniza con `useSearchParams`.

## 2. Árbol y contrato de URL

| Módulo | Submódulo | Dirección | Visible con |
|---|---|---|---|
| Usuarios (portada `/admin/personas`) | Todos los usuarios | `/admin/collections/users` | `users.manage`, `memberships.manage` o `audit.read` |
| | Roles y permisos | `/admin/collections/authorization-roles` | `roles.manage`, `memberships.manage` o `audit.read` |
| | Accesos por sitio | `/admin/collections/site-memberships` | `memberships.manage` |
| | Permisos globales | `/admin/collections/global-grants` | `memberships.manage` |
| | Consultar permisos | `/admin/personas/consulta` | `audit.read` |
| | Auditoría de accesos | `/admin/personas/auditoria` | `audit.read` |
| Categorías | Todas las categorías | `/admin/editorial?modulo=categorias` | administración, `pages.read` o `categories.manage` |
| | Crear categoría | `…&vista=nuevo` | administración, `categories.manage` o `pages.create` |
| | Etiquetas | `…&coleccion=tags` | como Todas |
| Páginas | Todas las páginas | `/admin/editorial?modulo=paginas` | administración o `pages.read` |
| | Crear página | `…&vista=nuevo` | administración o `pages.create` |
| | Borradores / En revisión / Publicadas | `…&estado=draft` / `in-review` / `published` | como Todas |
| Plantillas | Todas las plantillas | `/admin/plantillas` | `templates.manage`, `templates.review` o `templates.publish` |
| | Crear plantilla / Crear desde página | `?vista=nuevo` / `?vista=desde-pagina` | `templates.manage` |
| | Revisión y publicación | `?vista=revision` | `templates.review` o `templates.publish` |
| Componentes | Catálogo global | `/admin/componentes` | administración, `pages.read` o autoridad de plantillas |
| | Versiones y compatibilidad | `?vista=versiones` | como Catálogo |
| | Uso y dependencias | `?vista=uso` | administración o autoridad de plantillas |
| Configuración (portada `/admin/configuracion`) | Sitios y mercados | `/admin/collections/sites` | `sites.manage` |
| | Identidad del sitio | `/admin/editorial?modulo=ajustes&seccion=identidad` | administración, `settings.manage` o `pages.read` |
| | Menús y navegación / Encabezado y pie / Contacto y redes / SEO | `…&seccion=menus` / `encabezado-pie` / `contacto` / `seo` | como Identidad |
| | Biblioteca de medios | `/admin/medios` | administración o `media.read` |
| | Políticas editoriales (subordinada: Delegaciones de políticas) | `/admin/collections/editorial-policies` (`/admin/collections/policy-delegations`) | administración o `policies.manage` (delegaciones: administración) |
| | Tipos y campos personalizados (subordinadas: Registros declarativos, Exposición de registros) | `/admin/collections/declarative-definitions` (`declarative-entries`, `declarative-exposures`) | `declarative.manage`, administración, `pages.read` o `declarative.exposure` |
| | Contenido heredado (acceso técnico) | `/admin/editorial?modulo=heredado` | administración o `pages.read` |

Los predicados conservan las condiciones vigentes antes de TER-43; las entradas nuevas siguen la capacidad de la operación que exponen. Una capacidad de sitio nunca hace visible un módulo de autoridad global (Usuarios, Plantillas).

Un registro se reconoce por el segmento de la colección de Payload (`/admin/collections/<slug>/<id>`, `create` para el alta) o por el parámetro `id` en las vistas propias. La coincidencia elige la regla más específica (ruta y número de parámetros exigidos).

### 2.1 Estado del espacio editorial en la URL

`navigation/editorialUrl.ts` define y sanea los parámetros de `/admin/editorial`. `modulo`, `coleccion`, `vista=nuevo` e `id` seleccionan la vista. `pagina`, `estado`, `q`, `categoria` y `modalidad` conservan la búsqueda y los filtros al volver de una página. `padre` propone la categoría padre al crear desde el árbol. `seccion` identifica un destino de Ajustes. Recargar, abrir una dirección directa o usar atrás y adelante recupera el registro. Al guardar un borrador nuevo, `replaceState` actualiza su dirección. El sitio activo es una preferencia de servidor que estrecha el alcance. Un registro ajeno al sitio activo o inaccesible se muestra como no disponible.

Categorías abre un árbol de términos del sitio activo, con búsqueda por nombre o slug. Etiquetas usa el acceso del mismo módulo. Páginas abre un listado paginado por el servidor y distingue el estado de trabajo de la publicación vigente. El editor abre por separado la información general, la composición, los datos especializados cuando corresponden, SEO y relaciones, publicación e historial. Ajustes usa cinco secciones persistidas en `seccion`: identidad, menús, encabezado y pie, contacto y redes, y SEO. Cada vista edita parte del mismo borrador completo; publicación e historial conservan el flujo editorial del sitio.

Componentes expone el catálogo registrado en `packages/contracts/components-v1.ts`, sus campos editoriales y versiones admitidas. El selector común (`ComponentInsertion`) recibe los tipos compatibles que suministra el registro para cada contexto —páginas libres, componentes locales y slots de plantillas— y, desde cinco tipos (`filterThreshold`), ofrece un filtro de texto accesible («Buscar componente»): compara etiqueta, identificador y descripción sin distinguir mayúsculas ni acentos, anuncia el número de coincidencias y, sin coincidencias, deshabilita la acción de añadir. El filtro no crea un catálogo propio ni cambia el orden del registro, la posición elegida ni las restricciones; si excluye el tipo seleccionado, la acción usa el primer resultado visible y vaciar el filtro restituye la selección. Seleccionar un tipo no concede autoridad para modificar definiciones globales. La vista de uso exige autoridad global sobre plantillas (administración o roles de plantillas) y no proyecta contenido de las páginas. Cuenta **páginas**, no instancias: una página con varias instancias del componente, ocultas o no, cuenta una vez. «Revisión de trabajo» es la revisión vigente de cada página (borrador, en revisión o aprobada, o la publicada si no hay otra); «versión publicada vigente» es la que el sitio sirve hoy; una página puede figurar en ambas columnas o solo en una (por ejemplo, tras retirar el componente en un borrador posterior a su publicación). Para plantillas muestra los espacios del componente en la revisión de trabajo y en la última versión publicada («Sin publicar» si no existe). El catálogo y la biblioteca de plantillas son globales y no se filtran por el sitio activo.

Plantillas distingue tres estados de dirección: `/admin/plantillas` muestra **solo** el listado (búsqueda y paginación incluidas; nunca un formulario vacío); `?vista=nuevo` es la creación explícita; `?id=N` abre la plantilla para consulta o edición. `?vista=desde-pagina` abre la derivación y `?vista=revision` el listado de revisión y publicación, cada una con su autoridad. Un solo componente (`TemplatesWorkspace`) resuelve todas las vistas; al cambiar de vista el formulario vuelve al estado guardado, de modo que lo descartado no reaparece. La edición conserva los identificadores estables de slots. Historial, impacto y publicación reutilizan el servicio de plantillas y sus capacidades globales; la propagación sigue resolviéndose en lectura mediante `resolveComposition`, sin reescribir las revisiones de páginas aprobadas.

## 3. Comportamiento

- **Sidebar** (`SidebarNav.tsx`): cada módulo es un botón con `aria-expanded` y `aria-controls`; los submódulos son enlaces indentados con `aria-current="page"`; el módulo activo lleva `aria-current="true"` y se despliega al cargar, al recargar y al entrar en él. Se maneja con Tab, Intro y Espacio; el foco es visible.
- **Breadcrumbs y regreso** (`ContextBar.tsx`, acción de cabecera presente en todas las vistas, propias y de colecciones de Payload): sustituyen la navegación por pasos de Payload. Solo enlazan destinos visibles; el último elemento es la pantalla actual. El regreso conduce al nivel superior autorizado más cercano —de un registro, a su listado con filtros saneados— y nunca usa el historial; abierto por URL directa conduce igualmente al listado. Es independiente del control que contrae el sidebar.
- **Título del registro**: las vistas propias lo aportan con `useRecordTitle(título)`; en las colecciones de Payload se usa el título que Payload calcula (`useAsTitle`). Sin título se muestra «Registro #id» o «Nuevo registro».
- **Cambio de sitio activo**: con un registro o una creación abiertos en un módulo del sitio, se abre el listado de ese módulo en el sitio nuevo (`listingAfterSiteChange`); los módulos globales conservan su dirección. Se mantienen las protecciones del selector frente a respuestas obsoletas, concurrencia entre pestañas, cambio de identidad y cierre de sesión.
- **Salir del documento** (`leaveDecision.ts`, `useUnsavedChangesGuard`, `UnsavedChangesDialog`): una única decisión tipada rige toda salida y la responden los espacios de páginas, categorías, ajustes y plantillas. **CLEAN**: se permite. **DIRTY** (cambios sin guardar): exige una decisión explícita —continuar editando, guardar o descartar; el cambio de sitio la pide con una confirmación—. El consentimiento de descarte queda ligado a una huella de los cambios concretos que se confirmaron (`leaveState().token`): si el formulario cambia después —durante la espera del Web Lock o de la respuesta HTTP— no se recarga ni se pierde. **BUSY** (escritura en curso): enlaces, sidebar, atrás y adelante, cambio de sitio, «Actualizar contexto» y «Reintentar» quedan bloqueados hasta que concluya y no ofrecen confirmar; el mensaje lo explica. Si varios guardias responden, prevalece el más grave. La decisión se vuelve a evaluar al terminar cualquier operación asíncrona que desembocaría en una recarga.
- **Sitio activo cambiado en otra pestaña o durante una operación** (`ActiveSiteProvider`, una sola reconciliación): con el formulario CLEAN el contexto se actualiza recargando. Con trabajo local (DIRTY) o una escritura en curso (BUSY) no se recarga: se conserva el formulario, se avisa de que el contexto está desactualizado (`data-testid="site-stale"`, causa `other-tab` o `in-flight`) y la escritura sigue sujeta al alcance del servidor (se rechaza contra un sitio distinto del activo). «Actualizar contexto» aplica la misma decisión. Esto incluye la espera del Web Lock durante la inicialización.
- **Atrás y adelante con cambios sin guardar**: con la Navigation API y recorridos cancelables (Chromium) el recorrido se cancela antes de cambiar la URL y descartar lo repite hacia la misma entrada. Sin ella, o cuando el recorrido no es cancelable (p. ej. sin interacción previa de la persona), `popstate` llega cuando el navegador ya recorrió la entrada: se intercepta en captura, se vuelve a la entrada del formulario con `history.go` y descartar o guardar repiten el mismo recorrido. No se usa `pushState` ni entradas centinela, de modo que no se descartan entradas posteriores; el desplazamiento se resuelve con un modelo de las entradas visitadas (`historyModel.ts`) que da a cada entrada creada con `pushState` una clave propia dentro de `history.state` (se conserva íntegro el estado de Next.js y solo se añade esa clave; `replaceState` la mantiene), de modo que incluso las direcciones repetidas se distinguen. Un recorrido entre documentos distintos queda cubierto por el aviso nativo `beforeunload`.
  - **Soporte acreditado**: Chromium, con CI de ambos caminos (el respaldo se ejercita retirando la Navigation API antes de cargar la página). Firefox y WebKit no forman parte del soporte declarado ni se han probado; no se afirma compatibilidad.
  - **Limitación del respaldo sin Navigation API** (a aceptar por el responsable técnico): la barra de direcciones muestra un instante la entrada de destino antes de volver a la del formulario (dos recorridos). Las entradas anteriores a la carga del documento no tienen clave y se identifican por su dirección; si tampoco se conoce, un recorrido hacia ellas se interpreta como un paso atrás, por lo que un salto de varias entradas (menú de historial) hacia una entrada desconocida puede devolver a una entrada vecina. Con la Navigation API (Chromium) no ocurre.

## 4. Añadir una vista o un submódulo

1. Declare la entrada en `tree.ts` dentro de su módulo: `key`, `title`, `href`, `match` (o los ayudantes `collection`, `editorial` y `view`), `scope` (`site` o `global`), `record` (`path` o `query`), `creates` si es una vista de creación, `preserve` para los filtros conservables y `visible` sobre `NavigationAuthority`. Añada su caso a `test/navigation.test.mjs`.
2. Para una vista propia, registre el componente en `admin.components.views` de `payload.config.ts` (con `exact: true` cuando comparta prefijo), llame a `requireSession(props, ruta)` y autorice los datos en servidor. Regenere el mapa de importación (`pnpm --filter @illapa/cms generate:importmap`).
3. Si muestra un registro, llame a `useRecordTitle(título)`; los breadcrumbs y el regreso se derivan solos.
4. Si edita datos, use `useUnsavedChangesGuard({ isDirty, isBusy, onBlocked })` y `UnsavedChangesDialog`; envuelva en `guard.request(acción)` los cambios de selección internos.
5. Escriba el estado navegable con `window.history.pushState` (selección) o `replaceState` (creación confirmada) y léalo con `useSearchParams`; no mantenga una copia independiente de la URL.

## 5. Verificación

- `test/navigation.test.mjs`: contrato de URL, coincidencia, visibilidad por autoridad, breadcrumbs, regreso, cambio de sitio y saneamiento del estado editorial.
- `test/panel/navigation.spec.ts` (job `unified-pages-e2e`): expansión, estado activo, teclado y foco, breadcrumbs, regreso, URL directa, recarga, atrás y adelante, cambio de sitio con registro abierto, cambios sin guardar, módulos ausentes, acceso denegado por URL directa y sesión cerrada.
