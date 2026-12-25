/** Local Kev endpoints, tried in order. */
export const KEV_URLS = ['http://127.0.0.1:8090/v1/decide', 'http://127.0.0.1:8089/v1/decide']
export const ALLOWED = ['haiku', 'sonnet'] as const
export type Tier = (typeof ALLOWED)[number]

export type FetchFn = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; text: string }>

/** POSTs to each Kev in turn: the first ok answer wins, else the last failure stands (a throw is rethrown). */
export async function kevPost(fetchFn: FetchFn, body: string): Promise<{ ok: boolean; text: string }> {
  let last: { ok: boolean; text: string } | undefined
  let err: unknown = new Error('no Kev')
  for (const url of KEV_URLS) {
    try {
      const res = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      if (res.ok) return res
      last = res
    } catch (e) {
      err = e
    }
  }
  if (last) return last
  throw err
}

const TIER_QUESTION = {
  type: 'choice',
  instructions: 'Which model tier does `task` need?',
  criteria: {
    haiku: 'mechanical text work: summarize, extract, classify, reformat, search a log, draft a short message',
    sonnet: 'needs multi-step reasoning, judgment, design, debugging or careful analysis',
  },
}

/** Size-only fallback: short, small jobs go to haiku. */
export function pickBySize(task: string, sourceChars: number): Tier {
  return task.length < 400 && sourceChars < 200_000 ? 'haiku' : 'sonnet'
}

/** Asks local Kev which tier the task needs; null when Kev is down or answers oddly. */
export async function kevTier(fetchFn: FetchFn, task: string): Promise<Tier | null> {
  try {
    const res = await kevPost(
      fetchFn,
      JSON.stringify({
        model: 'kev-4b',
        state: { task: task.slice(0, 1000) },
        questions: { tier: TIER_QUESTION },
      }),
    )
    if (!res.ok) return null
    const choice = JSON.parse(res.text)?.answers?.tier?.choice

    return (ALLOWED as readonly string[]).includes(choice) ? (choice as Tier) : null
  } catch {
    return null
  }
}

/** Explicit model wins; "auto" or unset asks Kev, then falls back to size. */
export async function pickModel(
  fetchFn: FetchFn,
  requested: string | undefined,
  task: string,
  sourceChars: number,
  fallbackDefault?: Tier,
): Promise<{ model: Tier; by: string }> {
  if ((ALLOWED as readonly string[]).includes(requested ?? '')) return { model: requested as Tier, by: 'explicit' }
  if (requested === undefined && fallbackDefault) return { model: fallbackDefault, by: 'default' }

  const k = await kevTier(fetchFn, task)

  return k ? { model: k, by: 'kev' } : { model: pickBySize(task, sourceChars), by: 'size' }
}
