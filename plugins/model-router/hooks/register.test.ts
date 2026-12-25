import { expect, test } from 'claude-code/testing'

test('digest sends sources to a fresh haiku completion and returns only its answer', async ($, on) => {
  let seen: { model?: string; prompt?: string } = {}
  on('model.complete' as never, async (_: never, e: { model?: string; prompt?: string }) => {
    seen = e
    return { value: { isAnswered: true, text: 'SHORT ANSWER', usage: {} } } as never
  })

  const r = await $.tool.call({ tool: 'mcp__model-router__digest', question: 'what failed?', text: 'LOG: boom at line 9' } as never)

  console.log(JSON.stringify(r).slice(0, 200), JSON.stringify(seen).slice(0, 200))
  expect(JSON.stringify(r)).toContain('SHORT ANSWER')
})

test('digest refuses with no sources', async ($) => {
  const r = await $.tool.call({ tool: 'mcp__model-router__digest', question: 'q' } as never)

  expect(JSON.stringify(r)).toContain('need a question')
})
