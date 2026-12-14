import { brandName } from '../../shared/brand'

/** Marca del panel: sustituye el logotipo de Payload en el acceso y en la navegación. */
export function Logo() {
  return (
    <span className="cms-brand cms-brand--logo">
      {brandName()} <small>CMS</small>
    </span>
  )
}
export function Icon() {
  return (
    <span className="cms-brand cms-brand--icon" aria-label={`${brandName()} CMS`}>
      {brandName().slice(0, 1).toUpperCase()}
    </span>
  )
}
