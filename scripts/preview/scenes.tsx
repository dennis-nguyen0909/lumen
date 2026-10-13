import '../../tests/unit/harness'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fakeElements, type TChild } from '../../tests/unit/harness'
import { ctxFor, renderMarkdown } from '../../tests/unit/snapshotKit'
import type { RenderCtx, Theme } from '../../hooks/contracts'
import { DEMO } from '../../hooks/help'
import { PRESET_NAMES, resolveTheme } from '../../hooks/theme'
import { dangerOf, detectTerminal, meter, setupReport, summarizeTurn } from '../../hooks/dev'
import type { BranchStatus, TestSummary } from '../../hooks/dev'
import { band, dangerRow, outline, testCard, themeGallery, turnFooter } from '../../hooks/render/devcards'
import { promptBubble } from '../../hooks/render/prompt'
import { quietGroup, toolCallRow, toolGroupRow } from '../../hooks/render/toolgroup'
import type { ToolCallLike } from '../../hooks/render/toolgroup'
import { editDiffCard, resultDiffCard } from '../../hooks/render/toolrows'
import type { ToolStyle } from '../../hooks/render/toolrows'
import { page, terminalBlock, toHtml } from './render-html'
import { onAgentResult, onSpawn, summarize as summarizeAgents } from '../../hooks/dev/agents'
import type { AgentRun } from '../../hooks/dev/agents'
import { agentCard, agentsPane } from '../../hooks/render/agents'
import { planCard } from '../../hooks/render/toolcards'
import { changesCard } from '../../hooks/render/cockpit'
import { spinnerSuffix } from '../../hooks/dev/session'

const OUT = join(import.meta.dir, '..', '..', 'docs', 'preview')
const el = fakeElements
const { Box, Text } = el
const E = (node: unknown): TChild => node as TChild
const noop = (): void => undefined

const themeOf = (name: string): Theme => resolveTheme({ name, env: { COLORTERM: 'truecolor' } })
const ctxOf = (name: string, columns: number): RenderCtx => ctxFor(name, columns, 'terminal')

const stack = (...nodes: unknown[]): TChild => E(<Box flexDirection="column">{nodes as TChild[]}</Box>)
const gap = (): TChild => E(<Text> </Text>)

const prompt = (textValue: string, ctx: RenderCtx): TChild => E(promptBubble(textValue, 'bubble', ctx))

const reply = (md: string, ctx: RenderCtx): TChild => renderMarkdown(md, ctx) as unknown as TChild

const rule = (ctx: RenderCtx, columns: number): TChild => E(<Text color={ctx.theme.tokens.border}>{'─'.repeat(columns)}</Text>)

const label = (s: string, ctx: RenderCtx): TChild => E(<Text bold color={ctx.theme.tokens.accent}>{s}</Text>)

const write = (name: string, html: string): void => {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, `${name}.html`), html)
  console.log(`docs/preview/${name}.html ${Math.round(html.length / 1024)} KB`)
}

const call = (tool: string, input: Record<string, unknown>, extra: Partial<ToolCallLike> = {}): ToolCallLike => ({ tool, input, isRunning: false, isErrored: false, isInterrupted: false, ...extra })

const places = { root: '/Users/dev/shop', home: '/Users/dev' }

const hero = (): void => {
  const columns = 110
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const wide = ctxOf('tokyo-night', columns)
  const calls = [
    call('Read', { file_path: '/Users/dev/shop/tests/login.spec.ts' }),
    call('Read', { file_path: '/Users/dev/shop/src/auth/session.ts' }),
    call('Read', { file_path: '/Users/dev/shop/src/auth/retry.ts' }),
    call('Bash', { command: 'git log --oneline -5' }),
    call('Bash', { command: 'bun test' }),
  ]
  const summary: TestSummary = {
    runner: 'vitest',
    passed: 11,
    failed: 1,
    skipped: 0,
    durationMs: 2300,
    failures: [{ name: 'login › retries after a 401', file: 'tests/login.spec.ts', line: 42, message: 'AssertionError: expected 200 to be 401' }],
  }
  const git: BranchStatus = { branch: 'feat/login', ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0 }
  const footer = summarizeTurn({
    edits: [{ file: 'src/auth/retry.ts', added: 12, removed: 3 }, { file: 'tests/login.spec.ts', added: 6, removed: 1 }],
    commands: [],
    tests: { runner: 'vitest', passed: 12, failed: 0, skipped: 0, failures: [] },
    costUsd: 0.08,
    durationMs: 0,
  })
  const chart = '```mermaid\nxychart-beta\n  title "Login test failures this week"\n  x-axis [Mon, Tue, Wed, Thu, Fri, Sat, Sun]\n  bar [1, 0, 3, 2, 7, 1, 0]\n```'
  const table = '| Cause | Runs | Share |\n| :--- | ---: | ---: |\n| Token refresh race | 9 | 64% |\n| Slow CI runner | 4 | 29% |\n| Other | 1 | 7% |'
  const body = stack(
    prompt('why is the login test flaky? show me a chart of failures this week', ctx),
    gap(),
    reply('I read the spec and the session code. The retry timer in `src/auth/retry.ts` races the token refresh, so `login › retries after a 401` fails whenever the refresh lands first.', ctx),
    E(toolGroupRow(calls, false, wide, places, 'chat')),
    gap(),
    E(testCard(summary, ctx)),
    gap(),
    reply(`Failures cluster on Friday, right after the nightly dependency bump:\n\n${chart}\n\n${table}\n\nI serialized the refresh and added a regression test. All 12 pass now.`, ctx),
    E(turnFooter('Baked', '1m 05s', footer, ctx)),
    gap(),
    rule(wide, columns),
    E(band(
      {
        contextPercent: 42,
        contextTokens: '84k/200k',
        costUsd: 1.24,
        limits: [{ label: '5h', percent: 31, resetsIn: '2h 10m' }, { label: '7d', percent: 18, resetsIn: null }],
        git,
        edits: { files: 2, added: 18, removed: 4 },
      },
      wide,
      meter,
    )),
    rule(wide, columns),
    E(<Text><Text bold color={theme.tokens.accent}>❯ </Text><Text inverse> </Text></Text>),
    rule(wide, columns),
    E(<Text color={theme.tokens.muted}>  ? for shortcuts</Text>),
  )
  write('hero', page({ name: 'hero', title: 'lumen hero', windowTitle: 'claude — ~/shop — lumen', theme, columns, body: toHtml(body, { theme }) }))
}

const markdown = (): void => {
  const columns = 110
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const body = stack(
    prompt('/lumen demo', ctx),
    gap(),
    renderMarkdown(DEMO, ctx) as unknown as TChild,
  )
  write('markdown', page({ name: 'markdown', title: 'lumen markdown', windowTitle: 'claude — /lumen demo', theme, columns, body: toHtml(body, { theme }) }))
}

const FLOW = `\`\`\`mermaid
graph LR
  A[Prompt] --> B{Tool?}
  B -->|yes| C[Run tool]
  B -->|no| D[Answer]
  C --> A
\`\`\``

const SEQ = `\`\`\`mermaid
sequenceDiagram
  participant U as You
  participant C as Claude
  participant T as Tools
  U->>C: Fix the flaky test
  C->>T: Read tests/login.spec.ts
  T-->>C: file contents
  C->>T: Run bun test
  T-->>C: 11 passed, 1 failed
  C-->>U: Patch + green run
\`\`\``

const PIE = `\`\`\`mermaid
pie title Time spent this sprint
  "Coding" : 45
  "Review" : 25
  "Meetings" : 20
  "Docs" : 10
\`\`\``

const GANTT = `\`\`\`mermaid
gantt
  title Release plan
  dateFormat YYYY-MM-DD
  section Build
  Core renderer :done, a1, 2026-10-12, 5d
  Diagrams      :a2, after a1, 4d
  section Ship
  Release       :milestone, after a2, 0d
\`\`\``

const MIND = `\`\`\`mermaid
mindmap
  root((lumen))
    Rendering
      Markdown
      Diagrams
      Charts
    Cockpit
      Band
      Outline
      Search
    Themes
      Dark
      Light
\`\`\``

const diagrams = (): void => {
  const columns = 110
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const md = ['## Flowchart', FLOW, '## Sequence', SEQ, '## Pie', PIE, '## Gantt', GANTT, '## Mind map', MIND].join('\n\n')
  const body = stack(prompt('draw the agent loop, the request flow, and where my sprint time went', ctx), gap(), renderMarkdown(md, ctx) as unknown as TChild)
  write('diagrams', page({ name: 'diagrams', title: 'lumen diagrams', windowTitle: 'claude — diagrams and charts', theme, columns, body: toHtml(body, { theme }) }))
}

const WIDE_SEQ = `\`\`\`mermaid
sequenceDiagram
  participant B as Browser extension
  participant G as API gateway
  participant A as Authentication service
  participant S as Session store
  participant D as Primary database
  participant Q as Background job queue
  B->>G: POST /login with credentials
  G->>A: Validate credentials
  A->>S: Create session token
  S-->>A: Token stored
  A->>D: Record login event
  A->>Q: Enqueue welcome email
  A-->>G: Session cookie
  G-->>B: 200 OK
\`\`\``

const wideDiagram = (): void => {
  const columns = 80
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const body = stack(prompt('draw the login flow as a sequence diagram', ctx), gap(), renderMarkdown(WIDE_SEQ, ctx) as unknown as TChild)
  write('wide-diagram', page({ name: 'wide-diagram', title: 'lumen wide diagram', windowTitle: 'claude — narrow terminal (80 columns)', theme, columns, body: toHtml(body, { theme }) }))
}

const tools = (): void => {
  const columns = 110
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const rowCtx = ctxOf('tokyo-night', 160)
  const styles: ToolStyle[] = ['chat', 'tree-dim', 'tree-bold', 'classic']
  const sample = [call('Read', { file_path: '/Users/dev/shop/src/auth/session.ts' }), call('Grep', { pattern: 'refreshToken', path: '/Users/dev/shop/src' }), call('Bash', { command: 'bun test tests/login.spec.ts' })]
  const blocks: TChild[] = []
  for (const s of styles) {
    const sctx = ctxOf('tokyo-night', 160)
    blocks.push(
      label(`toolStyle: ${s}`, ctx),
      s === 'tree-bold' ? E(<Text bold>Let me look at the auth module first.</Text>) : E(<Text>Let me look at the auth module first.</Text>),
      ...sample.map(c => E(toolCallRow(c, sctx, places, s, 'full'))),
      E(toolGroupRow([...sample, call('Read', { file_path: '/Users/dev/shop/src/auth/retry.ts' })], false, sctx, places, s)),
      gap(),
    )
  }
  const quietCalls = [
    call('Read', { file_path: '/Users/dev/shop/src/auth/session.ts' }),
    call('Grep', { pattern: 'refreshToken', path: '/Users/dev/shop/src' }),
    call('Bash', { command: 'bun run build' }, { output: { stdout: 'bundling 214 modules\nwrote dist/index.js (84 KB)\nwrote dist/index.css (6 KB)\nbuild finished in 1.2s\ndone', stderr: '' } }),
  ]
  const failed = call('Bash', { command: 'bun test' }, { isErrored: true, output: { stdout: '', stderr: 'Exit code 1\nerror: 1 test failed: login › retries after a 401' } })
  const danger = 'rm -rf ./build && git push --force'
  const patch = {
    structuredPatch: [
      {
        oldStart: 18,
        oldLines: 4,
        newStart: 18,
        newLines: 6,
        lines: [
          ' export async function login(user: User) {',
          '-  const token = await refresh(user)',
          '-  return retry(() => fetchSession(token))',
          '+  const token = await refreshOnce(user)',
          '+  const session = await retry(() => fetchSession(token))',
          '+  return session',
          ' }',
        ],
      },
    ],
  }
  const diff = resultDiffCard('/Users/dev/shop/src/auth/retry.ts', patch, ctx, places, false, noop)
  blocks.push(
    label('toolOutput: quiet', ctx),
    E(quietGroup(quietCalls, false, rowCtx, places, 'chat')),
    gap(),
    label('failure row', ctx),
    E(quietGroup([failed], false, rowCtx, places, 'chat')),
    gap(),
    label('danger warning', ctx),
    E(dangerRow(dangerOf(danger), ctx)),
    E(toolCallRow(call('Bash', { command: danger }), rowCtx, places, 'chat', 'full')),
    gap(),
    label('diff card (Edit)', ctx),
    E(diff ?? editDiffCard('/Users/dev/shop/src/auth/retry.ts', 'a', 'b', ctx)),
  )
  write('tools', page({ name: 'tools', title: 'lumen tool rows', windowTitle: 'claude — tool rows', theme, columns, body: toHtml(stack(...blocks), { theme }) }))
}

const outlineScene = (): void => {
  const columns = 112
  const theme = themeOf('tokyo-night')
  const left = 61
  const right = 50
  const rows = 36
  const lctx = ctxOf('tokyo-night', left - 4)
  const pctx = ctxOf('tokyo-night', right)
  const turns = [
    { index: 1, prompt: 'why is the login test flaky?', codeBlocks: 1, tools: 5 },
    { index: 2, prompt: 'add a regression test for the refresh race', codeBlocks: 2, tools: 4 },
    { index: 3, prompt: 'bump the retry timeout and update the docs', codeBlocks: 0, tools: 3 },
    { index: 4, prompt: 'show me failures per day as a chart', codeBlocks: 1, tools: 2 },
    { index: 5, prompt: 'write a handoff for the on-call', codeBlocks: 0, tools: 0 },
  ]
  const files = [
    { file: 'src/auth/retry.ts', added: 12, removed: 3 },
    { file: 'tests/login.spec.ts', added: 6, removed: 1 },
    { file: 'docs/auth.md', added: 4, removed: 0 },
    { file: 'src/auth/session.ts', added: 2, removed: 2 },
  ]
  const pane = outline(turns, files, pctx, { copyTurn: noop, copyFile: noop }, rows)
  const calls = [call('Read', { file_path: '/Users/dev/shop/tests/login.spec.ts' }), call('Bash', { command: 'bun test' })]
  const transcript = stack(
    prompt('show me failures per day as a chart', lctx),
    gap(),
    renderMarkdown('Failures cluster on Friday, right after the nightly dependency bump.\n\n```mermaid\nxychart-beta\n  title "Failures per day"\n  x-axis [Mon, Tue, Wed, Thu, Fri]\n  bar [1, 0, 3, 2, 7]\n```', lctx) as unknown as TChild,
    E(toolGroupRow(calls, false, ctxOf('tokyo-night', 100), places, 'chat')),
    gap(),
    prompt('write a handoff for the on-call', lctx),
    gap(),
    renderMarkdown('## Handoff\n\n- [x] Serialized the token refresh\n- [x] Added a regression test\n- [ ] Watch Friday\'s dependency bump', lctx) as unknown as TChild,
  )
  const divider = E(<Text color={theme.tokens.border}>{Array.from({ length: rows }, () => '│').join('\n')}</Text>)
  const title = E(<Text><Text bold color={theme.tokens.accent}>lumen · outline</Text><Text color={theme.tokens.muted}>  (docked pane)</Text></Text>)
  const layout = E(
    <Box flexDirection="row" height={rows}>
      <Box width={left} flexDirection="column">{transcript}</Box>
      <Box width={1}>{divider}</Box>
      <Box width={right} flexDirection="column" height={rows}>
        {title}
        {pane}
      </Box>
    </Box>,
  )
  write('outline', page({ name: 'outline', title: 'lumen outline pane', windowTitle: 'claude — /lumen outline', theme, columns, body: toHtml(layout, { theme }) }))
}

const MINI = [
  '## Release notes',
  '| Service | p95 | Status |\n| :--- | ---: | :---: |\n| api | 120ms | ok |\n| worker | 2.4s | slow |',
  '```ts\nexport const greet = (name: string) => `hi ${name}`\n```',
  '> [!WARNING]\n> Context above 85% turns the meter red.',
].join('\n\n')

const themes = (): void => {
  const columns = 110
  const theme = themeOf('tokyo-night')
  const ctx = ctxOf('tokyo-night', columns - 4)
  const list = PRESET_NAMES.map(name => ({ name, theme: resolveTheme({ name, env: { COLORTERM: 'truecolor' } }) }))
  const gallery = E(themeGallery(list, 'tokyo-night', ctx))
  const picks = ['tokyo-night', 'catppuccin-mocha', 'rose-pine', 'github-light', 'okabe-ito', 'high-contrast']
  const cols = 53
  const cells = picks.map(name => {
    const t = resolveTheme({ name, env: { COLORTERM: 'truecolor' } })
    const c = ctxOf(name, cols - 2)
    const tree = stack(
      E(<Text bold color={t.tokens.accent}>{name}{t.isDark ? '' : ' (light)'}</Text>),
      renderMarkdown(MINI, c) as unknown as TChild,
    )
    return `<div class="cell" style="background:${t.tokens.background};color:${t.tokens.text}">${terminalBlock(toHtml(tree, { theme: t }), { theme: t, columns: cols - 2, extraStyle: 'padding:0' })}</div>`
  })
  const grid = `<div class="grid">${cells.join('')}</div>`
  const css = `.grid{display:grid;grid-template-columns:repeat(2,${cols}ch);column-gap:4ch;row-gap:14px;margin-top:14px}.cell{padding:10px 1ch;border-radius:6px;box-shadow:0 0 0 1px rgba(255,255,255,.12)}`
  const html = page({
    name: 'themes',
    title: 'lumen themes',
    windowTitle: 'claude — /lumen theme',
    theme,
    columns,
    body: `${toHtml(prompt('/lumen theme', ctx), { theme })}<div style="height:var(--lh)"></div>${toHtml(gallery, { theme })}<div style="height:var(--lh)"></div>${toHtml(label('The same reply in six themes', ctx), { theme })}${grid}`,
    extraCss: css,
  })
  write('themes', html)
}

const setup = (): void => {
  const columns = 110
  const env = { TERM_PROGRAM: 'Apple_Terminal', TERM_PROGRAM_VERSION: '455', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }
  const theme = resolveTheme({ name: 'tokyo-night', env })
  const ctx = ctxFor('tokyo-night', columns - 4, 'terminal')
  const ctx256: RenderCtx = { ...ctx, theme }
  const info = detectTerminal(env)
  const report = setupReport(info, { theme: 'tokyo-night', band: true, diagramHints: true, graphics: 'auto', toolOutput: 'full', linear: false })
  const body = stack(prompt('/lumen setup', ctx256), gap(), renderMarkdown(report, ctx256) as unknown as TChild)
  write('setup', page({ name: 'setup', title: 'lumen setup', windowTitle: 'Terminal — claude — 110×40', theme, columns, body: toHtml(body, { theme }) }))
}

const agentsScene = (): void => {
  const columns = 116
  const theme = themeOf('tokyo-night')
  const left = 64
  const right = 50
  const rows = 44
  const lctx = ctxOf('tokyo-night', left - 4)
  const pctx = ctxOf('tokyo-night', right)
  const t0 = 1_000_000
  let runs: AgentRun[] = []
  const spawn = (id: string, type: string, description: string, at: number, background = false) => {
    runs = onSpawn(runs, { tool_use_id: id, description, subagentType: type, background }, at)
  }
  spawn('a1', 'Explore', 'Map the auth module', t0)
  spawn('a2', 'general-purpose', 'Fix the token refresh race', t0 + 2000)
  spawn('a3', 'researcher', 'Compare retry libraries', t0 + 4000)
  spawn('a4', 'Plan', 'Plan the session rewrite', t0 + 6000)
  spawn('a5', 'general-purpose', 'Update the API docs', t0 + 8000, true)
  runs = onAgentResult(runs, 'a1', { status: 'completed', agentType: 'Explore', totalDurationMs: 72000, totalTokens: 48000, totalToolUseCount: 23, toolStats: { readCount: 14, bashCount: 5 }, content: [{ type: 'text', text: 'Auth lives in src/auth: session.ts owns refresh, retry.ts wraps fetch. The race is in retry().' }] }, t0 + 74000)
  runs = onAgentResult(runs, 'a2', { status: 'completed', agentType: 'general-purpose', totalDurationMs: 151000, totalTokens: 91000, totalToolUseCount: 41, toolStats: { linesAdded: 120, linesRemoved: 8, readCount: 9, bashCount: 12 }, worktreeBranch: 'fix/refresh-race', content: [{ type: 'text', text: 'Serialized refresh with a single in-flight promise; 12/12 tests pass.' }] }, t0 + 153000)
  runs = onAgentResult(runs, 'a3', { status: 'error', error: 'WebFetch timed out' }, t0 + 40000, true)
  const now = t0 + 190000
  const card1 = runs.find(r => r.id === 'a2')!
  const transcript = stack(
    prompt('fix the flaky login test, use agents in parallel', lctx),
    gap(),
    renderMarkdown('I split the work across five agents and will merge their results.', lctx) as unknown as TChild,
    gap(),
    E(agentCard(card1, lctx, places, now)),
    gap(),
    E(agentCard(runs.find(r => r.id === 'a3')!, lctx, places, now)),
    gap(),
    E(planCard('## Session rewrite\n\n1. Extract refresh into `src/auth/refresh.ts`\n2. Replace retry wrapper\n3. Migrate callers in `src/api/*.ts`', lctx, { state: 'rejected', render: md => renderMarkdown(md, lctx) as never })),
    gap(),
    E(changesCard([{ file: 'src/auth/retry.ts', added: 12, removed: 3, hunks: [], shell: false }, { file: 'tests/login.spec.ts', added: 6, removed: 1, hunks: [], shell: false }, { file: 'dist/', added: 0, removed: 0, hunks: [], shell: true }], lctx, { expanded: false, onToggle: noop, onCopyPaths: noop })),
    gap(),
    E(<Text><Text color={theme.tokens.accent}>✻ </Text><Text color={theme.tokens.muted}>Coordinating…{spinnerSuffix({ elapsedMs: 190000, costDeltaUsd: 0.42, steps: 7, tools: 18, mode: 'tool-use', agentsRunning: 2 })}</Text></Text>),
  )
  const s = summarizeAgents(runs, now)
  void s
  const divider = E(<Text color={theme.tokens.border}>{Array.from({ length: rows }, () => '│').join('\n')}</Text>)
  const title = E(<Text><Text bold color={theme.tokens.accent}>lumen · agents</Text><Text color={theme.tokens.muted}>  (/lumen agents)</Text></Text>)
  const layout = E(
    <Box flexDirection="row" height={rows}>
      <Box width={left} flexDirection="column">{transcript}</Box>
      <Box width={1}>{divider}</Box>
      <Box width={right} flexDirection="column" height={rows}>
        {title}
        {E(agentsPane(runs, pctx, { copySummary: noop }, rows - 2, now))}
      </Box>
    </Box>,
  )
  write('agents', page({ name: 'agents', title: 'lumen agents', windowTitle: 'claude — /lumen agents', theme, columns, body: toHtml(layout, { theme }) }))
}

agentsScene()
hero()
markdown()
diagrams()
wideDiagram()
tools()
outlineScene()
themes()
setup()
