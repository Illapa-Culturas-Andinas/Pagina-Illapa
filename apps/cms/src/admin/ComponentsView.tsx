import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { APIError, type AdminViewServerProps, type Field, type PayloadRequest } from 'payload'
import { acceptsVersion, componentLabels, componentLimits, componentSchemaVersions, componentTypeForBlock, componentTypes,
  restrictedComponents, type ComponentType } from '../../../../packages/contracts/components-v1'
import { sectionFields } from '../collections/content/blocks'
import { readComponentUsage } from '../editorial/componentUsage'
import { instanceFields, templateSlotTypes } from '../editorial/composition/model'
import { visibleNavigation } from './navigation/authority'
import { findEntry } from './navigation/tree'
import { requireSession } from './navigation/requireSession'

const views: Record<string, string> = { versiones: 'componentes.versiones', uso: 'componentes.uso' }

const sections = sectionFields('pages').find(field => field.type === 'blocks')
const editorialBlocks = sections?.blocks.filter(block => componentTypeForBlock(block.slug)) ?? []
const usageHref = (type: ComponentType, page = 1) => `/admin/componentes?vista=uso&tipo=${type}${page > 1 ? `&pagina=${page}` : ''}`

function FieldList({ fields }: { fields: Field[] }) {
  return <ul>{fields.map(field => {
    if (!('name' in field)) return null
    const label = typeof field.label === 'string' ? field.label : field.name
    return <li key={field.name}>
      {label} {label !== field.name && <small><code>{field.name}</code></small>}
      {'required' in field && field.required && ' · obligatorio'}
      {'maxLength' in field && field.maxLength != null && ` · hasta ${field.maxLength} caracteres`}
      {field.type === 'array' && field.maxRows != null && ` · hasta ${field.maxRows} elementos`}
      {field.type === 'number' && field.min != null && field.max != null && ` · de ${field.min} a ${field.max}`}
      {field.type === 'select' && ` · ${field.options.map(option => typeof option === 'string' ? option : typeof option.label === 'string' ? option.label : option.value).join(', ')}`}
      {field.type === 'relationship' && ` · referencia a ${[field.relationTo].flat().join(', ')}`}
      {'fields' in field && <FieldList fields={field.fields} />}
    </li>
  })}</ul>
}

function Catalog({ showUsage }: { showUsage: boolean }) {
  return <>
    <p>Cada página admite hasta {componentLimits.sectionsPerPage} componentes. El catálogo es común a todos los sitios.</p>
    {componentTypes.map(type => {
      const block = editorialBlocks.find(item => componentTypeForBlock(item.slug) === type)
      const profiles = restrictedComponents[type]
      return <section key={type} className="editorial-card">
        <h2>{componentLabels[type]}</h2>
        <p>Tipo <code>{type}</code> · esquema v{componentSchemaVersions[type]}{block && block.slug !== type && <> · identificador editorial <code>{block.slug}</code></>}</p>
        <p>{profiles ? `Perfiles admitidos: ${profiles.join(', ')}.` : 'Disponible en todos los perfiles.'}</p>
        {type === 'related-content' && <p>Hasta {componentLimits.relatedItems} referencias de página en el contrato público.</p>}
        {block && <details><summary>Campos y límites</summary><FieldList fields={block.fields.filter(field =>
          !('name' in field) || (field.name !== 'schemaVersion' && !instanceFields.some(name => name === field.name)))} /></details>}
        {showUsage && <Link href={usageHref(type)}>Ver uso de {componentLabels[type]}</Link>}
      </section>
    })}
  </>
}

function Versions() {
  return <table>
    <thead><tr><th scope="col">Componente</th><th scope="col">Esquema actual</th><th scope="col">Versiones aceptadas</th></tr></thead>
    <tbody>{componentTypes.map(type => {
      const current = componentSchemaVersions[type]
      const accepted = Array.from({ length: current }, (_, index) => index + 1).filter(version => acceptsVersion(type, version))
      return <tr key={type}><th scope="row">{componentLabels[type]} (<code>{type}</code>)</th><td>{current}</td><td>{accepted.join(', ')}</td></tr>
    })}</tbody>
  </table>
}

async function Usage({ req, type, page }: { req: PayloadRequest; type: ComponentType; page: number }) {
  const block = templateSlotTypes.find(item => componentTypeForBlock(item) === type)
  if (!block) return <p role="status">Este componente no está disponible para composición editorial.</p>
  let usage
  try {
    usage = await readComponentUsage(req, block, page)
  } catch (error) {
    if (error instanceof APIError && error.status === 403) return <p role="alert">No tiene autoridad global para consultar el uso de componentes.</p>
    req.payload.logger.error({ event: 'component_usage_read_failed' }, 'No se pudo consultar el uso de componentes')
    return <p role="alert">El uso de componentes no está disponible. <Link href={usageHref(type, page)}>Volver a consultar</Link></p>
  }
  return <>
      <form action="/admin/componentes">
        <input type="hidden" name="vista" value="uso" />
        <label htmlFor="component-usage-type">Componente</label>{' '}
        <select id="component-usage-type" name="tipo" defaultValue={type}>
          {componentTypes.map(value => <option key={value} value={value}>{componentLabels[value]}</option>)}
        </select>{' '}
        <button type="submit">Consultar uso</button>
      </form>
      <h2>Páginas con {componentLabels[type]}</h2>
      <p>Cada columna cuenta páginas con al menos una instancia guardada, incluso si está oculta. Una página puede figurar en ambas columnas.</p>
      <p>La revisión de trabajo es la vigente de cada página (puede ser un borrador); la versión publicada vigente es la que el sitio sirve hoy. Retirar el componente en un borrador posterior no cambia la publicación hasta publicar de nuevo.</p>
      {usage.sites.length ? <table>
        <thead><tr><th scope="col">Sitio</th><th scope="col">Revisión de trabajo</th><th scope="col">Versión publicada vigente</th></tr></thead>
        <tbody>{usage.sites.map(site => <tr key={site.site_id}><th scope="row">{site.name} ({site.site_id})</th><td>{site.working}</td><td>{site.published}</td></tr>)}</tbody>
      </table> : <p>Ninguna página usa este componente.</p>}
      <h2>Plantillas con {componentLabels[type]}</h2>
      {usage.templates.length ? <table>
        <thead><tr><th scope="col">Plantilla</th><th scope="col">Espacios en la revisión de trabajo</th><th scope="col">Espacios en la versión publicada vigente</th></tr></thead>
        <tbody>{usage.templates.map(template => <tr key={template.id}>
          <th scope="row"><Link href={`/admin/plantillas?id=${template.id}`}>{template.title}</Link></th>
          <td>{template.working_slots}</td><td>{template.version == null ? 'Sin publicar' : `${template.published_slots} (v${template.version})`}</td>
        </tr>)}</tbody>
      </table> : <p>{page === 1 ? 'Ninguna plantilla usa este componente.' : 'No hay más plantillas.'}</p>}
      {page > 1 && <Link href={usageHref(type, page - 1)}>Plantillas anteriores</Link>}{' '}
      {usage.more && <Link href={usageHref(type, page + 1)}>Más plantillas</Link>}
  </>
}

export async function ComponentsView(props: AdminViewServerProps) {
  requireSession(props, '/admin/componentes')
  const { req } = props.initPageResult
  const vista = props.searchParams?.vista
  const key = typeof vista === 'string' && Object.hasOwn(views, vista) ? views[vista] : 'componentes.catalogo'
  const entry = findEntry(key)!
  const visible = await visibleNavigation({ payload: req.payload, user: req.user, req })
  const type = componentTypes.find(value => value === props.searchParams?.tipo) ?? componentTypes[0]
  const rawPage = props.searchParams?.pagina
  const page = typeof rawPage === 'string' && /^[1-9]\d{0,5}$/.test(rawPage) ? Number(rawPage) : 1
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>{entry.title}</h1></header>
      {!visible.has(key) ? <p role="alert">No tiene acceso a esta vista de componentes.</p>
        : key === 'componentes.uso' ? <Usage req={req} type={type} page={page} />
          : key === 'componentes.versiones' ? <Versions /> : <Catalog showUsage={visible.has('componentes.uso')} />}
    </main>
  </DefaultTemplate>
}
