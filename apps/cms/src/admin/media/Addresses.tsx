import type { UIFieldServerProps } from 'payload'
import type { SiteLocale } from '@platform/contracts/content'
import { publishedVariants, type ImageRecord } from '../../shared/images'
import { messagesFor } from '../shared/messages'

const markets: [SiteLocale, string][] = [
  ['en', 'English'],
  ['es', 'Español'],
  ['pt', 'Português'],
]

/** Con qué dirección se muestra la imagen en cada mercado y cuánto pesa cada versión. */
export function Addresses({ data, i18n }: UIFieldServerProps) {
  const image = data as ImageRecord & { filesize?: number | null }
  const text = messagesFor(i18n.language)
  const size = (bytes: number) =>
    `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }).format(Math.max(1, bytes / 1024))} KB`
  const variants = publishedVariants(image, 'es')
  if (!variants.length) return null
  return (
    <section className="cms-addresses">
      <h3>{text.imageAddresses}</h3>
      <dl>
        {markets.map(([locale, name]) => {
          const { url } = publishedVariants(image, locale).at(-1)!
          return (
            <div key={locale}>
              <dt>{name}</dt>
              <dd>
                <a href={url} target="_blank" rel="noreferrer">
                  {url}
                </a>
              </dd>
            </div>
          )
        })}
      </dl>
      <p>
        {image.filesize ? `${text.imageOriginal}: ${size(image.filesize)}. ` : ''}
        {text.imagePublished}: {variants.map(({ width, bytes }) => `${width} px, ${size(bytes)}`).join(' · ')}.
      </p>
    </section>
  )
}
