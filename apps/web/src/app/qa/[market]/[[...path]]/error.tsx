'use client'

export default function QaPageError({
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <main>
      <div className="notice" role="alert">
        <h1>Unable to load QA page</h1>
        <p>The CMS returned an error or an invalid response for this page.</p>
        <button type="button" onClick={() => retry()}>
          Retry
        </button>
      </div>
    </main>
  )
}
