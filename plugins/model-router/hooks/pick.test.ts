import { expect, test } from 'claude-code/testing'
import { KEV_URLS, kevTier, pickBySize, pickModel } from './pick'

const kev = (choice: string) => async () => ({ ok: true, text: JSON.stringify({ answers: { tier: { choice } } }) })
const down = async (): Promise<{ ok: boolean; text: string }> => {
  throw new Error('refused')
}

test('explicit model wins without calling Kev', async () => {
  expect(await pickModel(down, 'sonnet', 'x', 0)).toEqual({ model: 'sonnet', by: 'explicit' })
})

test('auto asks Kev', async () => {
  expect(await pickModel(kev('sonnet'), undefined, 'debug this race', 10)).toEqual({ model: 'sonnet', by: 'kev' })
  expect(await kevTier(kev('bogus'), 't')).toBe(null)
})

test('falls back to size when Kev is down', async () => {
  expect(await pickModel(down, undefined, 'short', 100)).toEqual({ model: 'haiku', by: 'size' })
  expect(pickBySize('x'.repeat(500), 0)).toBe('sonnet')
  expect(pickBySize('x', 300_000)).toBe('sonnet')
})

test('digest default skips Kev', async () => {
  expect(await pickModel(down, undefined, 'q', 0, 'haiku')).toEqual({ model: 'haiku', by: 'default' })
})

test('falls back to the second Kev when the first is down', async () => {
  const urls: string[] = []
  const only8089 = async (url: string) => {
    urls.push(url)
    if (url.includes(':8090')) throw new Error('refused')
    return { ok: true, text: JSON.stringify({ answers: { tier: { choice: 'sonnet' } } }) }
  }
  expect(await kevTier(only8089, 't')).toBe('sonnet')
  expect(urls).toEqual([KEV_URLS[0], KEV_URLS[1]])
})
