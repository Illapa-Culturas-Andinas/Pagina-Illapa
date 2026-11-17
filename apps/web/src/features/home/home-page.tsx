import Link from 'next/link'
import { localePaths, translations, type Locale } from '../../i18n'

export function HomePage({ locale }: { locale: Locale }) {
  const copy = translations[locale]
  return (
    <>
      <header>
        <nav aria-label="Languages">
          <strong>{copy.brand}</strong>
          <Link href={localePaths.en} aria-current={locale === 'en' ? 'page' : undefined} lang="en">{copy.navigation.english}</Link>
          <Link href={localePaths.es} aria-current={locale === 'es' ? 'page' : undefined} lang="es">{copy.navigation.spanish}</Link>
          <Link href={localePaths.pt} aria-current={locale === 'pt' ? 'page' : undefined} lang="pt">{copy.navigation.portuguese}</Link>
        </nav>
      </header>
      <main>
        <h1>{copy.heading}</h1>
        <p>{copy.description}</p>
        <p className="notice" role="status">{copy.notice}</p>
      </main>
    </>
  )
}
