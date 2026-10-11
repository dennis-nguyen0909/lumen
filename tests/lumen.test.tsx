import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { DEMO } from '../hooks/help'

const VITEST = [
  ' ✓ src/a.test.ts (3 tests) 12ms',
  ' ❯ src/b.test.ts (2 tests | 1 failed) 8ms',
  '   × adds numbers 5ms',
  '',
  ' FAIL  src/b.test.ts > adds numbers',
  'AssertionError: expected 3 to be 4',
  ' ❯ src/b.test.ts:7:15',
  '',
  ' Test Files  1 failed | 1 passed (2)',
  '      Tests  1 failed | 4 passed (5)',
  '   Duration  420ms',
].join('\n')

test('demo reply is drawn by lumen on every surface', async $ => {
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ plugin: 'lumen', surface, component: 'AssistantMessage', props: { text: DEMO, isFirstOfReply: true }, viewport: { columns: 120, rows: 40 } })
    const drawn = await ui.drawn()
    expect(drawn.type).not.toBe('engine')
    expect(await ui.find({ type: 'Text', text: /Time spent/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Release plan/ })).toBeDefined()
    await ui.unmount()
  }
})

test('narrow terminal still draws the demo', async $ => {
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'AssistantMessage', props: { text: DEMO, isFirstOfReply: true }, viewport: { columns: 50, rows: 40 } })
  expect((await ui.drawn()).type).not.toBe('engine')
  await ui.unmount()
})

const engineRow = (on: On) =>
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })

test('band shows the context meter', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 150000, window: 200000, percent: 75 }, rateLimits: [{ kind: 'five_hour', percentUsed: 40 }], cost: { usd: 1.25 } } }))
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 100, scroll: { top: 0 }, view: {} } as never })
  expect(await ui.find({ type: 'Text', text: /ctx/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /75%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\$1\.25/ })).toBeDefined()
  await ui.unmount()
})

test('turn footer keeps the word and duration', async $ => {
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'TurnDuration', props: { word: 'Baked', durationMs: 65000 } })
  expect(await ui.find({ type: 'Text', text: /1m 05s/ })).toBeDefined()
  await ui.unmount()
})

test('test output gets a test card', async ($, on) => {
  engineRow(on)
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'ToolResult', props: { tool_use_id: 't1', tool: 'Bash', output: { stdout: VITEST, stderr: '' }, isErrored: true } })
  expect(await ui.find({ type: 'Text', text: /4 passed/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /engine row/ })).toBeDefined()
  await ui.unmount()
})

test('dangerous command is flagged', async ($, on) => {
  engineRow(on)
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'ToolUse', props: { tool_use_id: 't2', tool: 'Bash', input: { command: 'rm -rf ~/' }, isRunning: true, isErrored: false, isInterrupted: false } })
  expect(await ui.find({ type: 'Text', text: /DANGER/ })).toBeDefined()
  await ui.unmount()
})

test('lumen command output renders markdown', async $ => {
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'CommandOutput', props: { command: 'lumen', args: '', text: '| a | b |\n| - | - |\n| 1 | 2 |', isErrored: false } })
  expect((await ui.drawn()).type).not.toBe('engine')
  await ui.unmount()
})

test('safe command keeps the engine row only', async ($, on) => {
  engineRow(on)
  const ui = await $.ui.mount({ plugin: 'lumen', surface: 'terminal', component: 'ToolUse', props: { tool_use_id: 't3', tool: 'Bash', input: { command: 'git status' }, isRunning: true, isErrored: false, isInterrupted: false } })
  expect(await ui.find({ type: 'Text', text: /DANGER/ })).toBeUndefined()
  await ui.unmount()
})
