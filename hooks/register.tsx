import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, RenderNode, RenderSurface } from 'claude-code'

import type { Block, RenderCtx, RenderStyle } from './contracts'
import { DEFAULT_STYLE } from './contracts'
import { failureLine, homeFrom, shortPath, clockText, endedAt, matchNote, promptKey, sentAt, withRecord, compactTokens, contextAlerts, dangerOf, detectTerminal, errorHeadline, exportHtml, formatDuration, limitLabel, meter, parseBranchStatus, parseHttpResponse, parseStackTrace, parseTestOutput, quietSummary, removeBookmark, resetCountdown, searchTranscript, setupReport, stripAnsi, summarizeTurn, toggleBookmark } from './dev'
import type { Bookmark, BranchStatus, TermEnv, TestSummary } from './dev'
import { drawDiagram, drawGraphic } from './diagram'
import { DEMO, HELP, HINT } from './help'
import { parse } from './parse'
import { copyReplyButton, copyReplyRule, isNarration, renderBlocks, renderReply } from './render'
import { band, dangerRow, httpCard, outline, paneFrame, sectionHeader, stackCard, testCard, themeGallery, turnFooter } from './render/devcards'
import type { OutlineFile, OutlineTurn } from './render/devcards'
import { renderLinear } from './render/linear'
import { searchPane } from './render/searchPane'
import { editDiffCard, expandedShell, failureRow, quietRow, quietShellResult, resultDiffCard, writeCard } from './render/toolrows'
import { quietGroup, toolCallRow, toolGroupRow } from './render/toolgroup'
import type { ToolStyle } from './render/toolgroup'
import { clockSuffix, promptBubble } from './render/prompt'
import type { PromptStyle } from './render/prompt'
import { PRESETS, PRESET_NAMES, overridesFromOptions, resolveTheme } from './theme'
import type { ResolvedTheme } from './theme'

const PANE = 'lumen-outline'
const SEARCH = 'lumen-search'

const bandHidden = atom({ plugin: 'lumen', key: 'bandHidden' } as const, false)
const expanded = atom({ plugin: 'lumen', key: 'expanded' } as const, [] as string[])
const git = atom({ plugin: 'lumen', key: 'git' } as const, null as BranchStatus | null)
const files = atom({ plugin: 'lumen', key: 'files' } as const, [] as OutlineFile[])
const searchQuery = atom({ plugin: 'lumen', key: 'searchQuery' } as const, '')
const bookmarks = atom({ plugin: 'lumen', key: 'bookmarks' } as const, [] as Bookmark[])
const sent = atom({ plugin: 'lumen', key: 'sent' } as const, [] as { text: string; at: number }[])
const turnEnds = atom({ plugin: 'lumen', key: 'turnEnds' } as const, [] as { durationMs: number; at: number }[])
const notice = atom({ plugin: 'lumen', key: 'notice' } as const, null as { text: string; level: 'success' | 'warning' | 'danger'; until: number } | null)
const turnNotes = atom({ plugin: 'lumen', key: 'turnNotes' } as const, [] as { durationMs: number; summary: string }[])

type TurnAcc = { edits: Map<string, { added: number; removed: number }>; commands: { command: string; isError: boolean }[]; tests: TestSummary | null; costAtStart: number | null }

const lineCount = (text: unknown): number => (typeof text === 'string' && text.length > 0 ? text.split('\n').length : 0)

const editStats = (tool: string, input: Record<string, unknown>): { added: number; removed: number } | null => {
  if (tool === 'Edit') return { added: lineCount(input.new_string), removed: lineCount(input.old_string) }
  if (tool === 'Write') return { added: lineCount(input.content), removed: 0 }
  if (tool === 'MultiEdit' && Array.isArray(input.edits)) {
    let added = 0
    let removed = 0
    for (const one of input.edits as Record<string, unknown>[]) {
      added += lineCount(one.new_string)
      removed += lineCount(one.old_string)
    }
    return { added, removed }
  }
  return null
}

const outputText = (output: unknown): string => {
  if (typeof output === 'string') return output
  if (output && typeof output === 'object') {
    const o = output as Record<string, unknown>
    const parts = [o.stdout, o.stderr, o.output, o.text].filter((v): v is string => typeof v === 'string')
    if (parts.length > 0) return parts.join('\n')
  }
  return ''
}

const codeBlocksOf = (blocks: readonly Block[]): string[] => {
  const out: string[] = []
  const walk = (list: readonly Block[]) => {
    for (const b of list) {
      if (b.type === 'code') out.push(b.value)
      else if (b.type === 'quote' || b.type === 'alert' || b.type === 'details') walk(b.children)
      else if (b.type === 'list') for (const item of b.items) walk(item.children)
    }
  }
  walk(blocks)
  return out
}

const asElement = (node: RenderNode, ctx: RenderCtx): RenderElement => {
  if (typeof node !== 'string') return node
  const { Text } = ctx.el
  return <Text>{node}</Text>
}

const columnsOf = (viewport?: { columns?: number }) => Math.max(20, (viewport?.columns ?? 100) - 4)

let theme: ResolvedTheme = resolveTheme({ name: '', env: {} })
let lastPercent = 0
let turnStart = 0
let acc: TurnAcc = { edits: new Map(), commands: [], tests: null, costAtStart: null }
let isLinear = false
let graphicsOn = true
let places = { root: '', home: '' }
let toolStyle: ToolStyle = 'chat'
let renderStyle: RenderStyle = DEFAULT_STYLE
let clockMode: 'off' | '24h' | '12h' = 'off'
const expandedCalls = new Set<string>()

const markExpanded = (id: string) => {
  expandedCalls.delete(id)
  expandedCalls.add(id)
  if (expandedCalls.size > 500) expandedCalls.delete(expandedCalls.values().next().value!)
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
let themeEnv: Parameters<typeof resolveTheme>[0]['env'] = {}
const callInputs = new Map<string, unknown>()

const rememberInput = (id: string, input: unknown) => {
  callInputs.delete(id)
  callInputs.set(id, input)
  if (callInputs.size > 300) callInputs.delete(callInputs.keys().next().value!)
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'Bash', 'WebFetch', 'WebSearch', 'LS'])


let themeOverrides: ReturnType<typeof overridesFromOptions> = {}

async function loadTheme($: EngineInterface, name: string) {
  const env = {
    NO_COLOR: await $.env.get('NO_COLOR'),
    FORCE_COLOR: await $.env.get('FORCE_COLOR'),
    COLORTERM: await $.env.get('COLORTERM'),
    TERM: await $.env.get('TERM'),
    TERM_PROGRAM: await $.env.get('TERM_PROGRAM'),
  }
  themeEnv = env
  theme = resolveTheme({ name, env, overrides: themeOverrides })
}

const copy = async ($: EngineInterface, text: string, surface?: RenderSurface) => {
  const result = await $.ui.copy({ text, surface })
  $.ui.toast(result.isCopied ? '⧉ Copied' : `✕ Copy failed: ${result.reason}`)
}

const ctxFor = async ($: EngineInterface, e: { surface: RenderSurface; component: string; requestId: string; viewport?: { columns?: number } }, columns = columnsOf(e.viewport)): Promise<RenderCtx> => {
  const open = new Set(await read($, expanded))
  return {
    el: $.ui.resolve(e as Parameters<EngineInterface['ui']['resolve']>[0]),
    theme,
    columns,
    surface: e.surface,
    messageId: e.requestId,
    isStreaming: false,
    folded: open,
    onToggleFold: key => void update($, expanded, list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key].slice(-500))),
    onCopy: text => void copy($, text, e.surface),
    drawDiagram,
    drawGraphic: graphicsOn && !isLinear
      ? (lang, source, cols) => {
          const raw = (PRESETS[theme.name] ?? theme).tokens
          return drawGraphic(lang, source, cols, e.surface, { series: [...raw.series], muted: raw.muted, text: raw.text, background: raw.background })
        }
      : undefined,
    isLinear,
    style: renderStyle,
  }
}

const drawMarkdown = (text: string, ctx: RenderCtx, withCopy: boolean, reply?: { isFirstOfReply: boolean }): RenderElement | null => {
  const blocks = parse(text)
  if (blocks.length === 0) return null
  const { Box, Text } = ctx.el
  if (ctx.isLinear) return asElement(renderLinear(blocks, ctx), ctx)
  if (reply && toolStyle === 'tree-bold' && isNarration(blocks)) return <Text bold>{text.trim()}</Text>
  const body = reply ? renderReply(blocks, ctx, reply) : renderBlocks(blocks, ctx)
  const worthCopy = withCopy && renderStyle.copyButtons && copyReplyRule(blocks, text) !== null && text.length >= 400 && blocks.some(b => b.type === 'code' || b.type === 'table')
  if (!worthCopy) return asElement(body, ctx)
  return (
    <Box flexDirection="column">
      {body}
      {copyReplyButton(ctx, text)}
    </Box>
  )
}

const refreshGit = async ($: EngineInterface) => {
  const cwd = await $.session.cwd()
  const ran = await $.process.run(['git', '-C', cwd, 'status', '--porcelain=v2', '--branch'], { timeoutMs: 3000 }).catch(() => null)
  const status = ran && ran.exitCode === 0 ? parseBranchStatus(ran.stdout) : null
  await update($, git, () => status)
}

async function showNotice($: EngineInterface, text: string, level: 'success' | 'warning' | 'danger') {
  const until = (await $.clock.now()) + 8000
  await update($, notice, () => ({ text, level, until }))
  $.clock.after(8100, () => void update($, notice, n => (n && n.until <= until ? null : n)))
}

async function firstDrawn($: EngineInterface, id: string): Promise<number> {
  const ref = { plugin: 'lumen', key: 'drawn', id } as const
  const { value } = await $.state.get(ref)
  if (value !== undefined) return value
  const now = await $.clock.now()
  $.clock.after(0, () => void $.state.set(ref, now, { ifVersion: 0 }))
  return now
}

async function refreshPlaces($: EngineInterface) {
  try {
    const root = await $.session.root().catch(() => '')
    const cwd = root ? root : await $.session.cwd().catch(() => '')
    const home = homeFrom({ HOME: (await $.env.get('HOME').catch(() => undefined)) ?? undefined, USERPROFILE: (await $.env.get('USERPROFILE').catch(() => undefined)) ?? undefined })
    places = { root: cwd, home }
  } catch {
    return
  }
}

async function termEnv($: EngineInterface): Promise<TermEnv> {
  const env: Record<string, string | undefined> = {
    TERM: await $.env.get('TERM'),
    TERM_PROGRAM: await $.env.get('TERM_PROGRAM'),
    TERM_PROGRAM_VERSION: await $.env.get('TERM_PROGRAM_VERSION'),
    COLORTERM: await $.env.get('COLORTERM'),
    NO_COLOR: await $.env.get('NO_COLOR'),
    FORCE_COLOR: await $.env.get('FORCE_COLOR'),
    TMUX: await $.env.get('TMUX'),
    STY: await $.env.get('STY'),
    KITTY_WINDOW_ID: await $.env.get('KITTY_WINDOW_ID'),
    GHOSTTY_RESOURCES_DIR: await $.env.get('GHOSTTY_RESOURCES_DIR'),
    WEZTERM_EXECUTABLE: await $.env.get('WEZTERM_EXECUTABLE'),
    ITERM_SESSION_ID: await $.env.get('ITERM_SESSION_ID'),
    WT_SESSION: await $.env.get('WT_SESSION'),
    VTE_VERSION: await $.env.get('VTE_VERSION'),
    KONSOLE_VERSION: await $.env.get('KONSOLE_VERSION'),
    ALACRITTY_WINDOW_ID: await $.env.get('ALACRITTY_WINDOW_ID'),
    SSH_CONNECTION: await $.env.get('SSH_CONNECTION'),
    SSH_TTY: await $.env.get('SSH_TTY'),
    LANG: await $.env.get('LANG'),
    LC_ALL: await $.env.get('LC_ALL'),
    CLAUDE_CODE_DISABLE_MOUSE: await $.env.get('CLAUDE_CODE_DISABLE_MOUSE'),
    VSCODE_PID: await $.env.get('VSCODE_PID'),
    WARP_IS_LOCAL_SHELL_SESSION: await $.env.get('WARP_IS_LOCAL_SHELL_SESSION'),
  }
  return Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined)) as TermEnv
}

const lastReplies = async ($: EngineInterface) => (await $.session.messages()).filter(m => m.role === 'assistant' && m.text.trim() !== '')

const nthLastCode = async ($: EngineInterface, n: number): Promise<string | null> => {
  const all: string[] = []
  for (const m of await lastReplies($)) all.push(...codeBlocksOf(parse(m.text)))
  return all[all.length - n] ?? null
}

const turnsOf = async ($: EngineInterface): Promise<{ turns: OutlineTurn[]; codeByTurn: Map<number, string[]> }> => {
  const turns: OutlineTurn[] = []
  const codeByTurn = new Map<number, string[]>()
  for (const m of await $.session.messages()) {
    if (m.role === 'user' && m.text.trim() !== '' && !(m.toolResults && m.toolResults.length > 0)) {
      turns.push({ index: turns.length + 1, prompt: m.text, codeBlocks: 0, tools: 0 })
      continue
    }
    const turn = turns[turns.length - 1]
    if (!turn || m.role !== 'assistant') continue
    turn.tools += m.toolUses.length
    const code = codeBlocksOf(parse(m.text))
    turn.codeBlocks += code.length
    codeByTurn.set(turn.index, [...(codeByTurn.get(turn.index) ?? []), ...code])
  }
  return { turns, codeByTurn }
}


export const register: Register = async (on, options) => {
  on('engine.create', async (_$, e, next) => ({ ...(await next(e)), lumen: { markdown: async () => undefined } }))

  if (options.enabled === false) return
  isLinear = options.linear === true
  graphicsOn = options.graphics !== 'text'
  themeOverrides = overridesFromOptions(options as Record<string, unknown>)
  toolStyle = pick(options.toolStyle, ['chat', 'tree-dim', 'tree-bold', 'classic'] as const, 'chat')
  clockMode = pick(options.clock, ['off', '24h', '12h'] as const, 'off')
  renderStyle = {
    headingStyle: pick(options.headingStyle, ['banner', 'bold', 'underline', 'uppercase'] as const, 'banner'),
    tableStyle: pick(options.tableStyle, ['box', 'rules', 'grid', 'minimal'] as const, 'box'),
    taskStyle: pick(options.taskStyle, ['checks', 'ticks', 'box', 'progress'] as const, 'checks'),
    highlightNumbers: options.highlightNumbers !== false,
    highlightPaths: options.highlightPaths !== false,
    copyButtons: options.copyButtons !== false,
    mermaid: options.mermaid !== false,
    mermaidAscii: options.mermaidAscii === true,
    codeHighlight: pick(options.codeHighlight, ['lumen', 'engine'] as const, 'lumen'),
  }

  lastPercent = 0
  turnStart = 0

  on('session.start', async ($, e, next) => {
    await loadTheme($, String(options.theme ?? ''))
    await refreshPlaces($)
    await $.command.register({ name: 'lumen', description: 'outline, search, setup, export, band, theme, copy, save, explain, handoff, demo', argumentHint: '[outline|search|setup|export|band|theme|copy|save|explain|handoff|demo]' })
    void refreshGit($)
    $.clock.every(15000, () => void refreshGit($))
    return next(e)
  })

  on('command.run', { command: 'lumen' }, async ($, e) => {
    const parts = e.args.trim().split(/\s+/).filter(Boolean)
    if (parts[0] && (PRESET_NAMES.includes(parts[0]) || parts[0] === 'random')) parts.unshift('theme')
    const [sub = '', ...rest] = parts
    if (sub === '' || sub === 'help') return { text: HELP }
    if (sub === 'demo') return { text: DEMO }
    if (sub === 'outline') {
      await $.ui.open({ id: PANE, title: 'lumen · outline' })
      return { text: 'outline pane opened.' }
    }
    if (sub === 'search') {
      const query = rest.join(' ')
      if (query) await update($, searchQuery, () => query)
      await $.ui.open({ id: SEARCH, title: 'lumen · search', focus: true })
      return { text: query ? `Searching for “${query}”.` : 'Search pane opened.' }
    }
    if (sub === 'setup') {
      const info = detectTerminal(await termEnv($))
      return { text: setupReport(info, { theme: theme.name, band: options.band !== false, diagramHints: options.diagramHints !== false, graphics: String(options.graphics ?? 'auto'), toolOutput: String(options.toolOutput ?? 'full'), linear: isLinear }) }
    }
    if (sub === 'export') {
      const now = new Date(await $.clock.now())
      const stamp = now.toISOString().slice(0, 16).replace(/[:T]/g, '-')
      const name = rest[0] ?? `lumen-session-${stamp}.html`
      const target = name.startsWith('/') ? name : `${await $.session.cwd()}/${name}`
      if (await $.fs.exists(target)) return { text: `${name} exists; refusing to overwrite.` }
      const t = theme.tokens
      const html = exportHtml(await $.session.messages(), {
        title: `Claude Code session · ${await $.session.cwd()}`,
        generatedAt: now.toISOString(),
        theme: { background: t.background, text: t.text, muted: t.muted, accent: t.accent, heading: t.heading, border: t.border, inlineCode: t.inlineCode, link: t.link, success: t.success, danger: t.danger, warning: t.warning, info: t.info },
      })
      await $.fs.write(target, html)
      return { text: `exported this session to ${name} (${Math.round(html.length / 1024)} KB).` }
    }
    if (sub === 'band') {
      const hidden = await update($, bandHidden, v => !v)
      return { text: `band ${hidden ? 'hidden' : 'shown'}.` }
    }
    if (sub === 'theme') {
      const name = rest[0] ?? ''
      if (name === '') return { text: `Current theme: ${theme.name}. Themes: ${PRESET_NAMES.join(', ')}, random. Switch with /lumen <theme>.` }
      if (!PRESET_NAMES.includes(name) && name !== 'random') return { text: `Unknown theme “${name}”. Themes: ${PRESET_NAMES.join(', ')}, random` }
      const result = await $.config.set({ key: `${$.plugin.name}.theme`, value: name })
      if (result.deny) return { text: `Could not switch theme: ${result.deny}` }
      await loadTheme($, name)
      $.ui.invalidate('ui.render')
      return { text: `theme set to ${name}.` }
    }
    if (sub === 'copy') {
      if (rest[0] === 'code') {
        const code = await nthLastCode($, Math.max(1, Number(rest[1] ?? 1) || 1))
        if (code === null) return { text: 'no code block found.' }
        const result = await $.ui.copy({ text: code })
        return { text: result.isCopied ? 'Copied the code block.' : `Copy failed (${result.reason})` }
      }
      const reply = (await lastReplies($)).at(-1)
      if (!reply) return { text: 'no reply yet.' }
      const result = await $.ui.copy({ text: reply.text })
      return { text: result.isCopied ? 'Copied the last reply.' : `Copy failed (${result.reason})` }
    }
    if (sub === 'save') {
      const n = Number(rest[0])
      const path = rest[1]
      if (!Number.isInteger(n) || n < 1 || !path) return { text: 'Usage: /lumen save <N> <path>' }
      const code = await nthLastCode($, n)
      if (code === null) return { text: `no code block #${n}.` }
      const target = path.startsWith('/') || path.startsWith('~') ? path : `${await $.session.cwd()}/${path}`
      if (await $.fs.exists(target)) return { text: `${path} exists; refusing to overwrite.` }
      await $.fs.write(target, code.endsWith('\n') ? code : `${code}\n`)
      return { text: `saved code block #${n} to ${path}.` }
    }
    if (sub === 'explain' || sub === 'handoff') {
      const prompt = sub === 'explain'
        ? 'Find the most recent error or failing command in this session. In under 150 words explain its likely root cause and the single next step to fix it. Use markdown.'
        : 'Write a handoff note for another engineer taking over this session: goal, what was done, files changed, open problems, next steps. Under 250 words, markdown, no preamble.'
      const answer = await $.model.fork({ prompt })
      if (!answer.isAnswered) return { text: `could not ${sub} (${answer.reason}).` }
      if (sub === 'handoff') await $.ui.copy({ text: answer.text })
      return { text: sub === 'handoff' ? `${answer.text}\n\n_(copied to clipboard)_` : answer.text }
    }
    return { text: HELP }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'composer' || e.origin.kind === 'bridge') {
      turnStart = await $.clock.now()
      if (clockMode !== 'off') {
        const at = turnStart
        await update($, sent, list => withRecord(list, { text: promptKey(e.text), at }))
      }
      acc = { edits: new Map(), commands: [], tests: null, costAtStart: (await $.session.usage()).cost?.usd ?? null }
    }
    if (!options.diagramHints || (e.origin.kind !== 'composer' && e.origin.kind !== 'bridge')) return next(e)
    return next({ ...e, context: [...(e.context ?? []), HINT] })
  })

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const tool = String(e.tool)
    if (typeof input.tool_use_id === 'string') rememberInput(input.tool_use_id, input)
    const ran = await next(e)
    if (ran.deny !== undefined) return ran
    const stats = editStats(tool, input)
    if (stats && typeof input.file_path === 'string' && !ran.isError) {
      const prev = acc.edits.get(input.file_path) ?? { added: 0, removed: 0 }
      acc.edits.set(input.file_path, { added: prev.added + stats.added, removed: prev.removed + stats.removed })
      const file = input.file_path
      await update($, files, list => {
        const old = list.find(f => f.file === file)
        const rest = list.filter(f => f.file !== file)
        return [...rest, { file, added: (old?.added ?? 0) + stats.added, removed: (old?.removed ?? 0) + stats.removed }].slice(-200)
      })
    }
    if (tool === 'Bash' && typeof input.command === 'string') {
      acc.commands.push({ command: input.command, isError: ran.isError === true })
      const tests = parseTestOutput(outputText(ran.result ?? ran.text))
      if (tests) acc.tests = tests
    }
    return ran
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const cost = (await $.session.usage()).cost?.usd
    const summary = summarizeTurn({
      edits: [...acc.edits].map(([file, s]) => ({ file, ...s })),
      commands: acc.commands,
      tests: acc.tests,
      costUsd: cost !== undefined && acc.costAtStart !== null ? cost - acc.costAtStart : undefined,
      durationMs: 0,
    })
    await update($, turnNotes, list => [...list, { durationMs: e.durationMs, summary }].slice(-100))
    if (clockMode !== 'off') {
      const at = await $.clock.now()
      await update($, turnEnds, list => withRecord(list, { durationMs: e.durationMs, at }))
    }
    if (e.durationMs >= 60000 && turnStart > 0) {
      const text = `✓ Turn done · ${formatDuration(e.durationMs)}`
      $.ui.toast(text, { timeoutMs: 6000 })
      await showNotice($, text, 'success')
    }
    if (acc.edits.size > 0 || acc.commands.length > 0) void refreshGit($)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    const percent = e.context.percent
    if (percent !== undefined && e.changed.includes('context')) {
      for (const level of contextAlerts(lastPercent, percent)) {
        const text = level === '70' ? '▲ Context 70% full' : `▲ Context ${level}% full · try /compact`
        $.ui.toast(text, { timeoutMs: 8000 })
        await showNotice($, text, level === '70' ? 'warning' : 'danger')
      }
      lastPercent = percent
    }
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    try {
      const ctx = await ctxFor($, e)
      return drawMarkdown(e.props.text, ctx, true, { isFirstOfReply: e.props.isFirstOfReply }) ?? next(e)
    } catch {
      return next(e)
    }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    if (e.props.isErrored || isLinear && e.props.command !== 'lumen' || e.props.text.includes('\u001b')) return next(e)
    if (e.props.command === 'lumen' && e.props.args.trim() === 'theme' && !isLinear) {
      const ctx = await ctxFor($, e)
      return asElement(themeGallery(PRESET_NAMES.map(name => ({ name, theme: resolveTheme({ name, env: themeEnv }) })), theme.name, ctx), ctx)
    }
    try {
      return drawMarkdown(e.props.text, await ctxFor($, e), false) ?? next(e)
    } catch {
      return next(e)
    }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.props.isExpanded) for (const call of e.props.calls) if (call.tool_use_id) markExpanded(call.tool_use_id)
    if (options.toolRows === false || isLinear || e.props.isExpanded || e.props.calls.length === 0) return next(e)
    await refreshPlaces($)
    const ctx = await ctxFor($, e)
    const row = options.toolOutput === 'quiet' ? quietGroup(e.props.calls, e.props.isActive, ctx, places, toolStyle) : toolGroupRow(e.props.calls, e.props.isActive, ctx, places, toolStyle)
    return asElement(row, ctx)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const style = String(options.promptStyle ?? 'bubble') as PromptStyle
    const kind = e.props.origin.kind
    const own = (kind === 'composer' || kind === 'bridge') && !e.props.from && !e.props.task
    if (isLinear || e.props.isExpanded || !own || e.props.text.trim() === '') return next(e)
    let time: string | undefined
    if (clockMode !== 'off') {
      const at = sentAt(await read($, sent), e.props.text, await firstDrawn($, e.requestId))
      if (at !== undefined) time = clockText(at, await $.clock.now(), clockMode)
    }
    if (style === 'off') return time === undefined ? next(e) : next({ ...e, props: { ...e.props, text: `[${time}] ${e.props.text}` } })
    const ctx = await ctxFor($, e)
    return asElement(promptBubble(e.props.text, style, ctx, time), ctx)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const tool = e.props.tool
    const input = (e.props.input ?? {}) as Record<string, unknown>
    if (typeof e.props.tool_use_id === 'string' && e.props.input) rememberInput(e.props.tool_use_id, e.props.input)
    void input
    const command = tool === 'Bash' ? (e.props.input as { command?: unknown } | null)?.command : undefined
    const dangers = typeof command === 'string' ? dangerOf(command) : []
    const compact = options.toolRows !== false && !isLinear && !expandedCalls.has(e.props.tool_use_id)
    if (dangers.length === 0 && !compact) return next(e)
    if (compact) await refreshPlaces($)
    const ctx = await ctxFor($, e)
    const own = compact ? toolCallRow(e.props, ctx, places, toolStyle, options.toolOutput === 'quiet' ? 'quiet' : 'full') : await next(e)
    if (dangers.length === 0) return asElement(own, ctx)
    const { Box } = ctx.el
    return (
      <Box flexDirection="column">
        {dangerRow(dangers, ctx)}
        {own}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const tool = e.props.tool
    const id = e.props.tool_use_id
    const input = (callInputs.get(id) ?? {}) as Record<string, unknown>
    if (options.diffCards !== false && !isLinear && (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && !e.props.isErrored) {
      await refreshPlaces($)
      const ctx = await ctxFor($, e)
      const path = typeof input.file_path === 'string' ? input.file_path : ''
      const key = `${ctx.messageId}:diff`
      const card = resultDiffCard(path, e.props.output, ctx, places, ctx.folded.has(key), () => ctx.onToggleFold(key), input)
        ?? (tool === 'Edit' && path ? editDiffCard(path, String(input.old_string ?? ''), String(input.new_string ?? ''), ctx)
        : tool === 'Write' && path ? writeCard(path, String(input.content ?? ''), ctx)
        : quietRow(`${tool === 'Write' ? 'Wrote' : 'Edited'} ${path ? shortPath(path, places) : 'file'}`, ctx))
      return asElement(card, ctx)
    }
    if (e.props.isErrored && options.toolOutput === 'quiet' && !isLinear) {
      const f = failureLine(e.props.output)
      if (f) {
        const ctx = await ctxFor($, e)
        return asElement(failureRow(f, ctx, toolStyle), ctx)
      }
    }
    if (tool === 'Bash' && expandedCalls.has(id) && typeof input.command === 'string' && !isLinear) {
      const ctx = await ctxFor($, e)
      return asElement(expandedShell(input.command, e.props.output, ctx), ctx)
    }
    if (options.toolOutput === 'quiet' && READ_TOOLS.has(tool) && !e.props.isErrored) {
      const lines = stripAnsi(outputText(e.props.output) || (Array.isArray(e.props.output) ? e.props.output.join('\n') : '')).split('\n').filter(l => l.trim() !== '').length
      const summary = quietSummary(tool, callInputs.get(e.props.tool_use_id), e.props.output, false) ?? (tool !== 'Bash' && lines > 0 ? `${tool} — ${lines} line${lines === 1 ? '' : 's'} of output` : null)
      if (summary) {
        const ctx = await ctxFor($, e)
        return asElement(quietRow(summary, ctx), ctx)
      }
      if (tool === 'Bash') {
        const ctx = await ctxFor($, e)
        const preview = quietShellResult(e.props.output, ctx)
        if (preview) return asElement(preview, ctx)
      }
    }
    if (tool !== 'Bash') return next(e)
    const text = stripAnsi(outputText(e.props.output))
    if (text === '') return next(e)
    const tests = parseTestOutput(text)
    const frames = tests ? null : parseStackTrace(text)
    const http = tests || frames ? null : parseHttpResponse(text)
    if (!tests && !frames && !http) return next(e)
    const own = await next(e)
    const ctx = await ctxFor($, e)
    const { Box } = ctx.el
    const card = tests ? testCard(tests, ctx) : frames ? stackCard(errorHeadline(text), frames, ctx) : httpCard(http!, ctx)
    return (
      <Box flexDirection="column">
        {card}
        {own}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    const notes = await read($, turnNotes)
    const summary = matchNote(notes.map(n => ({ durationMs: n.durationMs, text: n.summary })), e.props.durationMs) ?? ''
    let time: string | undefined
    if (clockMode !== 'off') {
      const at = endedAt(await read($, turnEnds), e.props.durationMs, await firstDrawn($, e.requestId))
      if (at !== undefined) time = clockText(at, await $.clock.now(), clockMode)
    }
    const ctx = await ctxFor($, e)
    return asElement(turnFooter(e.props.word, formatDuration(e.props.durationMs), summary, ctx, time ? clockSuffix(time, ctx) : undefined), ctx)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!options.band || e.props.hasSurvey || (await read($, bandHidden))) return next(e)
    const usage = await $.session.usage()
    const now = await $.clock.now()
    const status = await read($, git)
    const touched = await read($, files)
    const ctx = await ctxFor($, e, e.props.bodyColumns)
    return asElement(band(
      {
        contextPercent: usage.context.percent ?? null,
        contextTokens: usage.context.tokens ? `${compactTokens(usage.context.tokens)}/${compactTokens(usage.context.window)}` : null,
        costUsd: usage.cost?.usd ?? null,
        limits: usage.rateLimits.map(l => ({ label: limitLabel(l.kind), percent: l.percentUsed, resetsIn: l.resetsAt ? resetCountdown(l.resetsAt, now) : null })),
        git: status,
        notice: await read($, notice).then(n => (n && n.until > now ? { text: n.text, level: n.level } : null)),
        edits: touched.reduce((a, f) => ({ files: a.files + 1, added: a.added + f.added, removed: a.removed + f.removed }), { files: 0, added: 0, removed: 0 }),
      },
      ctx,
      meter,
    ), ctx)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { turns, codeByTurn } = await turnsOf($)
    const touched = await read($, files)
    const ctx = await ctxFor($, e, e.props.bodyColumns)
    const room = Math.max(8, (e.viewport?.rows ?? 30) - 4)
    return asElement(outline(turns, touched, ctx, {
      copyTurn: index => void copy($, (codeByTurn.get(index) ?? []).join('\n\n'), e.surface),
      copyFile: file => void copy($, file, e.surface),
    }, room), ctx)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: SEARCH }, async ($, e) => {
    const query = await read($, searchQuery)
    const marks = await read($, bookmarks)
    const messages = await $.session.messages()
    const hits = query.trim() ? searchTranscript(messages, query, { limit: 40 }) : []
    const ctx = await ctxFor($, e, e.props.bodyColumns)
    const room = Math.max(8, (e.viewport?.rows ?? 30) - 4)
    return asElement(paneFrame(ctx, [sectionHeader('Search', query.trim() ? hits.length : null, ctx), searchPane({ query, hits, bookmarks: marks }, ctx, {
      onQuery: q => void update($, searchQuery, () => q),
      onCopy: hit => void copy($, messages[hit.messageIndex]?.text ?? hit.snippet, e.surface),
      onBookmark: hit => void $.clock.now().then(now => update($, bookmarks, list => toggleBookmark(list, hit, now))),
      onRemoveBookmark: id => void update($, bookmarks, list => removeBookmark(list, id)),
    }, room)]), ctx)
  }).catch(($, e, next) => next(e))

  on('lumen.markdown', async ($, e, next) => {
    const ctx = await ctxFor($, { surface: e.surface as RenderSurface, component: 'AssistantMessage', requestId: 'lumen-markdown', viewport: { columns: e.columns + 4 } })
    const tree = drawMarkdown(e.text, { ...ctx, style: { ...renderStyle, copyButtons: false } }, false)
    return tree ? { value: tree } : next(e)
  })
}
