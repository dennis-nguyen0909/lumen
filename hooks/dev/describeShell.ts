import { isLoopHeader, isReadOnlyCommand, segmentWords, splitSegments, stripLoopWords } from './shell'
import { shortPath } from './places'
import type { Places } from './places'

const TRIVIAL = new Set(['cd', 'echo', 'export', 'printf', 'pwd', 'set', 'test', '[', 'true', 'false', 'sleep', 'read', 'exit'])

const CLOSERS = new Set(['done', 'fi', 'esac', '}', ')'])

const isAssign = (w: string): boolean => /^[A-Za-z_]\w*=/.test(w)

const baseName = (w: string): string => w.replace(/^.*\//, '')

type Part = { name: string; args: string[]; piped: boolean }

const partsOf = (command: string): { parts: Part[]; vars: Map<string, string> } => {
  const parts: Part[] = []
  const vars = new Map<string, string>()
  for (const seg of splitSegments(command)) {
    const words = segmentWords(seg.text)
    if (isLoopHeader(words)) continue
    const lead = stripLoopWords(words)
    if (lead.length === 0 || CLOSERS.has(lead[0]!)) continue
    let i = 0
    while (i < lead.length && isAssign(lead[i]!)) {
      const w = lead[i]!
      vars.set(w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1))
      i++
    }
    if (i >= lead.length) continue
    parts.push({ name: baseName(lead[i]!), args: lead.slice(i + 1), piped: seg.op === '|' || seg.op === '|&' })
  }
  return { parts, vars }
}

export const programsOf = (command: string, limit = 3): string[] => {
  const names: string[] = []
  for (const part of partsOf(command).parts) {
    if (TRIVIAL.has(part.name) || names.includes(part.name)) continue
    names.push(part.name)
  }
  return names.length > limit ? [...names.slice(0, limit), '…'] : names
}

const VALUE_FLAGS: Record<string, Set<string>> = {
  grep: new Set(['-A', '-B', '-C', '-m', '-e', '-f', '--max-count', '--include', '--exclude', '--exclude-dir']),
  rg: new Set(['-A', '-B', '-C', '-m', '-e', '-f', '-g', '-t', '-T', '--type', '--glob', '--max-count', '--max-depth']),
  tree: new Set(['-L', '-P', '-I']),
  head: new Set(['-n', '-c']),
  tail: new Set(['-n', '-c']),
  gh: new Set(['-R', '--repo', '--hostname', '-q', '--jq', '--json', '-L', '--limit', '-s', '--state', '-A', '--author', '-l', '--label']),
}

const operandsOf = (name: string, args: string[]): string[] => {
  const valued = VALUE_FLAGS[name]
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    if (valued?.has(a)) i++
    else if (!a.startsWith('-')) out.push(a)
  }
  return out
}

const files = (list: string[], places: Places): string => list.map(f => shortPath(f, places)).join(', ')

const countArg = (args: string[]): number | null => {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    let v: string | undefined
    if (a === '-n' || a === '--lines') v = args[i + 1]
    else if (/^-n./.test(a)) v = a.slice(2)
    else if (/^--lines=/.test(a)) v = a.slice(8)
    else if (/^-\d+$/.test(a)) v = a.slice(1)
    if (v !== undefined) return /^\d+$/.test(v) ? Number(v) : null
  }
  return 10
}

const sedRange = (args: string[]): { from: string; to: string | undefined } | null => {
  for (const a of args) {
    const m = /^(\d+)(?:,(\d+))?p$/.exec(a)
    if (m) return { from: m[1]!, to: m[2] }
  }
  return null
}

const ghKind = (area: string): string => (area === 'pr' ? 'PR' : area === 'repo' ? 'repo' : area)

const ghDescribe = (args: string[]): string | undefined => {
  const pos = operandsOf('gh', args)
  const [area, action, target] = pos
  if (area === undefined) return undefined
  if (area === 'search') return `Searched GitHub ${action ?? ''}`.trim()
  if (area === 'api') return `Called GitHub API${action ? ` ${action}` : ''}`
  if (action === undefined) return undefined
  const num = target !== undefined ? /(\d+)\/?$/.exec(target)?.[1] : undefined
  const ref = num !== undefined ? ` #${num}` : target !== undefined ? ` ${target}` : ''
  const kind = ghKind(area)
  if (action === 'view') return `Read ${kind}${ref}`
  if (action === 'diff') return `Read ${kind}${ref} diff`
  if (action === 'checks') return `Checked ${kind}${ref}`
  if (action === 'status') return `Checked ${kind} status`
  if (action === 'list') return `Listed ${kind === 'PR' ? 'PRs' : kind === 'repo' ? 'repos' : `${kind}s`}`
  return undefined
}

const gitDescribe = (args: string[]): string | undefined => {
  let i = 0
  while (i < args.length) {
    const w = args[i]!
    if (w === '-C' || w === '-c' || w === '--git-dir' || w === '--work-tree') i += 2
    else if (w.startsWith('-')) i++
    else break
  }
  const sub = args[i]
  if (sub === undefined) return undefined
  if (sub === 'status') return 'Checked git status'
  if (sub === 'branch') return 'Listed git branches'
  if (sub === 'ls-files') return 'Listed git files'
  return `Read git ${sub}`
}

const describePart = (part: Part, places: Places): string | undefined => {
  const { name, args } = part
  if (TRIVIAL.has(name)) return ''
  const ops = operandsOf(name, args)
  switch (name) {
    case 'cat':
    case 'less':
    case 'nl':
    case 'bat':
      return ops.length > 0 ? `Read ${files(ops, places)}` : undefined
    case 'head':
    case 'tail': {
      const targets = ops.filter(a => !/^[+-]?\d+$/.test(a))
      if (targets.length === 0) return undefined
      const n = countArg(args)
      if (name === 'head') return n === null ? `Read start of ${files(targets, places)}` : `Read ${files(targets, places)} lines 1–${n}`
      return `Read ${n === null || args.some(a => /^\+\d/.test(a)) ? 'end of' : `last ${n} lines of`} ${files(targets, places)}`
    }
    case 'sed': {
      const range = sedRange(args)
      const targets = ops.filter(a => !/^\d+(?:,\d+)?p$/.test(a))
      if (!range || targets.length === 0) return undefined
      return `Read ${files(targets, places)} lines ${range.from}${range.to ? `–${range.to}` : ''}`
    }
    case 'ls':
    case 'tree':
      return `Listed ${ops.length > 0 ? files(ops, places) : '.'}`
    case 'grep':
    case 'egrep':
    case 'fgrep':
    case 'rg': {
      if (name === 'rg' && args.includes('--files')) return `Listed ${ops.length > 0 ? files(ops, places) : '.'}`
      const e = args.indexOf('-e')
      const pattern = e >= 0 ? args[e + 1] : ops[0]
      const paths = e >= 0 ? ops : ops.slice(1)
      return pattern === undefined ? undefined : `Searched ${paths.length > 0 ? files(paths, places) : '.'} for "${pattern}"`
    }
    case 'wc': {
      if (ops.length === 0) return undefined
      const what = args.some(a => /^-[A-Za-z]*l/.test(a)) ? 'lines' : args.some(a => /^-[A-Za-z]*w/.test(a)) ? 'words' : args.some(a => /^-[A-Za-z]*c/.test(a)) ? 'bytes' : null
      return what === null ? `Counted ${files(ops, places)}` : `Counted ${what} in ${files(ops, places)}`
    }
    case 'find':
    case 'fd': {
      const first = name === 'find' ? args.find(a => !a.startsWith('-')) : undefined
      return `Found files in ${first !== undefined ? shortPath(first, places) : '.'}`
    }
    case 'git':
      return gitDescribe(args)
    case 'gh':
      return ghDescribe(args)
    default:
      return undefined
  }
}

const expandVars = (word: string, vars: Map<string, string>): string => word.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (m, v: string) => vars.get(v) ?? m)

export const describeShell = (command: string, places: Places): string | undefined => {
  if (!isReadOnlyCommand(command)) return undefined
  const { parts, vars } = partsOf(command)
  const out: string[] = []
  for (const part of parts) {
    if (part.piped) continue
    const args = part.args.map(a => expandVars(a, vars))
    if (args.some(a => /\$\{?[A-Za-z_(]/.test(a))) return undefined
    const text = describePart({ ...part, args }, places)
    if (text === undefined) return undefined
    if (text !== '' && out[out.length - 1] !== text) out.push(text)
  }
  return out.length > 0 ? out.join(' · ') : undefined
}
