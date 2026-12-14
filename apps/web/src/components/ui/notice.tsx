/** Aviso a página completa: no encontrada, no disponible o vista previa caducada. */
export function Notice({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: { label: string; url: string }
}) {
  return (
    <section className="notice wrap">
      <h1>{title}</h1>
      <p>{text}</p>
      {action && (
        <p>
          <a className="button button--solid" href={action.url}>
            {action.label}
          </a>
        </p>
      )}
    </section>
  )
}
