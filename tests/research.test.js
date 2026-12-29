import test from 'node:test'
import assert from 'node:assert/strict'
import { generateResearch } from '../server/research.js'

test('rejects an empty company name', async () => {
  await assert.rejects(() => generateResearch('   '), /Company name is required/)
})

test('generated report always contains exactly three growth ideas', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (String(url).includes('bing.com')) {
      return new Response('<rss><channel><item><title>Example Inc</title><link>https://example.com</link><description>Software platform for businesses</description></item></channel></rss>', { status: 200 })
    }
    return new Response('<title>Example Inc</title><meta name="description" content="Business software platform">', { status: 200 })
  }
  try {
    const report = await generateResearch('Example Inc')
    assert.equal(report.growthIdeas.length, 3)
    assert.equal(report.sources.length, 1)
    assert.equal(report.sources[0].publisher, 'example.com')
    assert.match(report.overview.industry, /Software/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('returns an explicit unverified report when public search is unavailable', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('', { status: 503 })
  try {
    const report = await generateResearch('Unknown Co')
    assert.equal(report.verified, false)
    assert.equal(report.sources.length, 0)
    assert.equal(report.growthIdeas.length, 3)
  } finally {
    globalThis.fetch = originalFetch
  }
})
