import type { Register } from 'claude-code'
import { ALLOWED, pickModel } from './pick'

const MAX_CHARS_PER_SOURCE = 400_000

const DIGEST_SYSTEM =
  'You are a precise extraction assistant. Answer ONLY from the provided sources. Be terse and concrete: quote exact lines, paths, numbers and error text where relevant. If the answer is not in the sources, say so.'

const ASK_SYSTEM =
  'You are a focused assistant working with no prior conversation. Do exactly what the instruction says, using only the provided material. Be terse; output only the result, no preamble.'

type Input = { question?: string; instruction?: string; paths?: string[]; text?: string; model?: string; max_words?: number }

const sourceProps = {
  paths: { type: 'array', items: { type: 'string' }, description: 'Absolute file paths to read (read-only, permission-checked).' },
  text: { type: 'string', description: 'Extra inline text to include.' },
  model: { type: 'string', enum: [...ALLOWED, 'auto'], description: 'haiku, sonnet, or auto (local Kev picks; default auto for ask, haiku for digest).' },
  max_words: { type: 'number', description: 'Answer length cap, default 200.' },
}

async function run($: any, input: Input, kind: 'digest' | 'ask') {
  const task = (kind === 'digest' ? input.question : input.instruction) ?? ''
  const blocks: string[] = []
  let chars = 0

  for (const path of input.paths ?? []) {
    const { decision } = await $.tool.check({ tool: 'Read', input: { file_path: path } })
    if (decision === 'deny') return { result: `${kind}: reading ${path} is denied by permissions.` }

    const body = await $.fs.read(path)
    chars += body.length
    blocks.push(`### FILE ${path}\n${body.length > MAX_CHARS_PER_SOURCE ? body.slice(0, MAX_CHARS_PER_SOURCE) + '\n[truncated]' : body}`)
  }

  if (input.text) {
    chars += input.text.length
    blocks.push(`### TEXT\n${input.text.slice(0, MAX_CHARS_PER_SOURCE)}`)
  }

  if (!task || (kind === 'digest' && blocks.length === 0)) {
    return { result: `${kind}: need ${kind === 'digest' ? 'a question and at least one of paths/text' : 'an instruction'}.` }
  }

  const { model, by } = await pickModel(
    (url, init) => $.http.fetch(url, init),
    input.model === 'auto' ? undefined : input.model,
    task,
    chars,
    kind === 'digest' && input.model === undefined ? 'haiku' : undefined,
  )

  const header = kind === 'digest' ? '### QUESTION' : '### INSTRUCTION'
  const r = await $.model.complete({
    model,
    system: kind === 'digest' ? DIGEST_SYSTEM : ASK_SYSTEM,
    prompt: `${blocks.length ? blocks.join('\n\n') + '\n\n' : ''}${header}\n${task}\n\nAnswer in at most ${input.max_words ?? 200} words.`,
    maxTokens: 1500,
  })

  return { result: r.isAnswered ? `${r.text}\n\n[${kind}: ${model} via ${by}]` : `${kind} failed: ${r.reason}` }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'digest',
      isDeferred: false,
      description:
        "Cheap-model digest with its own fresh context (shares NOTHING with this conversation). Give it file paths and/or pasted text plus a question; a small model reads the sources and returns only a short answer, so large logs/files/diffs never enter your context. Use for: summarizing or searching big files/logs, extracting facts. Not for edits or tasks needing tools or this conversation's history.",
      inputSchema: {
        type: 'object',
        properties: { question: { type: 'string', description: 'What to extract or answer. Self-contained.' }, ...sourceProps },
        required: ['question'],
      },
    })

    await $.tool.register({
      name: 'ask',
      isDeferred: false,
      description:
        'Run a self-contained text task on a cheaper model with its own fresh context (no tools, no shared history). Use for mechanical work you would otherwise do in the main context: draft a commit message or PR text, classify, reformat, rewrite, translate, summarize. The instruction must carry everything needed; attach material via paths/text. model=auto lets local Kev pick haiku vs sonnet. Not for edits, tool use, or judgment that needs this conversation.',
      inputSchema: {
        type: 'object',
        properties: { instruction: { type: 'string', description: 'Self-contained task.' }, ...sourceProps },
        required: ['instruction'],
      },
    })

    return next(e)
  })

  on('tool.call', { tool: 'mcp__model-router__digest' }, ($, e, next) => run($, e as unknown as Input, 'digest') as never).catch(
    () => ({ result: 'digest: internal error' }) as never,
  )
  on('tool.call', { tool: 'mcp__model-router__ask' }, ($, e, next) => run($, e as unknown as Input, 'ask') as never).catch(
    () => ({ result: 'ask: internal error' }) as never,
  )
}
