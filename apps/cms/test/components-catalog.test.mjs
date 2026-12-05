import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptsVersion, componentLabels, componentSchemaVersions, componentTypes, parseVideoUrl,
  validateExternalImage, validateExternalLink } from '../../../packages/contracts/components-v1.ts'

test('every catalog component has a version and a Spanish label', () => {
  for (const type of componentTypes) {
    assert.ok(Number.isInteger(componentSchemaVersions[type]) && componentSchemaVersions[type] >= 1, type)
    assert.ok(componentLabels[type]?.trim(), type)
  }
  assert.equal(new Set(componentTypes).size, componentTypes.length)
})

test('schema versions accept current and older instances only', () => {
  assert.equal(acceptsVersion('faq', 1), true)
  for (const bad of [0, 2, 1.5, '1', null]) assert.equal(acceptsVersion('faq', bad), false)
})

test('video URLs resolve to provider and id only', () => {
  assert.deepEqual(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), { provider: 'youtube', videoId: 'dQw4w9WgXcQ' })
  assert.deepEqual(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ'), { provider: 'youtube', videoId: 'dQw4w9WgXcQ' })
  assert.deepEqual(parseVideoUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), { provider: 'youtube', videoId: 'dQw4w9WgXcQ' })
  assert.deepEqual(parseVideoUrl('https://vimeo.com/76979871'), { provider: 'vimeo', videoId: '76979871' })
  assert.deepEqual(parseVideoUrl('https://player.vimeo.com/video/76979871'), { provider: 'vimeo', videoId: '76979871' })
  // Shared links with tracking or timestamp parameters stay accepted.
  assert.deepEqual(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ?si=abc123&t=42'), { provider: 'youtube', videoId: 'dQw4w9WgXcQ' })
  assert.throws(() => parseVideoUrl('https://evil.example/watch?v=dQw4w9WgXcQ'), err => err.code === 'video-provider')
  assert.throws(() => parseVideoUrl('http://youtube.com/watch?v=dQw4w9WgXcQ'), err => err.code === 'url-protocol')
  assert.throws(() => parseVideoUrl('https://youtube.com/watch?v=<script>'), err => err.code === 'video-id')
  assert.throws(() => parseVideoUrl('<iframe src="https://youtube.com/embed/x">'), err => err.code === 'url-invalid')
  // Ambiguous shapes are rejected instead of silently picking one identifier.
  for (const ambiguous of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&v=aaaaaaaaaaa', 'https://youtu.be/dQw4w9WgXcQ/extra',
    'https://www.youtube.com/embed/dQw4w9WgXcQ/extra', 'https://vimeo.com/76979871/other', 'https://player.vimeo.com/video/76979871/x',
    'https://www.youtube.com/watch/extra?v=dQw4w9WgXcQ', 'https://www.youtube.com/embed//dQw4w9WgXcQ', 'https://youtu.be//dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ/', 'https://vimeo.com//76979871', 'https://www.youtube.com//watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/x/../embed/dQw4w9WgXcQ', 'https://www.youtube.com/embed/./dQw4w9WgXcQ', 'https://www.youtube.com/x/%2e%2e/embed/dQw4w9WgXcQ',
    String.raw`https://www.youtube.com\embed\dQw4w9WgXcQ`, String.raw`https://www.youtube.com/embed\dQw4w9WgXcQ`, 'https://vimeo.com/%37%36979871']) {
    assert.throws(() => parseVideoUrl(ambiguous), err => err.code === 'video-id', ambiguous)
  }
})

test('external URLs cannot target internal networks, IPs, ports or credentials', () => {
  for (const url of ['https://localhost/a.jpg', 'https://127.0.0.1/a.jpg', 'https://169.254.169.254/latest', 'https://[::1]/a',
    'https://intranet/a', 'https://db.internal/a', 'https://user:pw@cdn.example.com/a', 'https://cdn.example.com:8443/a',
    'http://cdn.example.com/a', 'javascript:alert(1)', 'file:///etc/passwd', 'https://localhost./a', 'https://db.internal./a',
    'https://127.1/a', 'https://2130706433/a', 'https://0x7f.0.0.1/a', 'https://cdn.example.com./a']) {
    assert.throws(() => validateExternalLink(url), url)
    assert.throws(() => validateExternalImage(url, ['cdn.example.com']), url)
  }
  assert.equal(validateExternalLink('https://www.peru.travel/es'), 'https://www.peru.travel/es')
})

test('external images require an explicit per-site host allowlist', () => {
  assert.equal(validateExternalImage('https://images.example.org/x.jpg', ['images.example.org']), 'https://images.example.org/x.jpg')
  assert.throws(() => validateExternalImage('https://images.example.org/x.jpg', []), err => err.code === 'url-not-allowed')
  assert.throws(() => validateExternalImage('https://evil.images.example.org/x.jpg', ['images.example.org']), err => err.code === 'url-not-allowed')
})
