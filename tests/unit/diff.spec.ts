import { describe, expect, test } from 'bun:test'
import { diffStats, unifiedDiff, wordDiff } from '../../hooks/dev/diff'
import { quietSummary } from '../../hooks/dev/toolSummary'

const lines = (s: string): string[] => (s === '' ? [] : s.split('\n'))

const apply = (oldText: string, diff: string): string => {
  const src = lines(oldText)
  const out: string[] = []
  let pos = 0
  const rows = diff === '' ? [] : diff.split('\n')
  let i = 0
  while (i < rows.length) {
    const m = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(rows[i]!)
    if (!m) throw new Error(`bad header ${rows[i]}`)
    const a = Number(m[1])
    const b = Number(m[2])
    const d = Number(m[4])
    const start = b === 0 ? a : a - 1
    while (pos < start) out.push(src[pos++]!)
    let oldCount = 0
    let newCount = 0
    i++
    while (i < rows.length && !rows[i]!.startsWith('@@')) {
      const r = rows[i]!
      const body = r.slice(1)
      if (r[0] === ' ') {
        expect(src[pos]).toBe(body)
        out.push(body)
        pos++
        oldCount++
        newCount++
      } else if (r[0] === '-') {
        expect(src[pos]).toBe(body)
        pos++
        oldCount++
      } else if (r[0] === '+') {
        out.push(body)
        newCount++
      } else throw new Error('bad line')
      i++
    }
    expect(oldCount).toBe(b)
    expect(newCount).toBe(d)
  }
  while (pos < src.length) out.push(src[pos++]!)
  return out.join('\n')
}

let seed = 12345
const rnd = (n: number): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed % n
}

describe('unifiedDiff', () => {
  test('identical is empty', () => {
    expect(unifiedDiff('a\nb', 'a\nb')).toBe('')
    expect(unifiedDiff('', '')).toBe('')
  })
  test('simple hunk', () => {
    const d = unifiedDiff('a\nb\nc', 'a\nx\nc')
    expect(d).toBe('@@ -1,3 +1,3 @@\n a\n-b\n+x\n c')
    expect(diffStats('a\nb\nc', 'a\nx\nc')).toEqual({ added: 1, removed: 1 })
  })
  test('startLine offsets headers', () => {
    expect(unifiedDiff('a\nb', 'a\nc', { startLine: 10 }).startsWith('@@ -10,2 +10,2 @@')).toBe(true)
  })
  test('randomized round trip', () => {
    for (let n = 0; n < 200; n++) {
      const len = rnd(40)
      const a = Array.from({ length: len }, () => `l${rnd(8)}`)
      const b = a.slice()
      for (let k = rnd(6); k > 0; k--) {
        const op = rnd(3)
        const at = rnd(b.length + 1)
        if (op === 0) b.splice(at, 0, `n${rnd(100)}`)
        else if (op === 1) b.splice(at, 1)
        else if (at < b.length) b[at] = `m${rnd(100)}`
      }
      const ctx = rnd(4)
      const o = a.join('\n')
      const w = b.join('\n')
      const d = unifiedDiff(o, w, { context: ctx })
      if (o === w) expect(d).toBe('')
      else expect(apply(o, d)).toBe(w)
    }
  })
  test('large falls back to replace', () => {
    const a = Array.from({ length: 2500 }, (_, i) => `a${i}`).join('\n')
    const b = Array.from({ length: 2500 }, (_, i) => `b${i}`).join('\n')
    expect(apply(a, unifiedDiff(a, b))).toBe(b)
    expect(diffStats(a, b)).toEqual({ added: 2500, removed: 2500 })
  })
  test('wordDiff', () => {
    const r = wordDiff('const a = 1', 'const b = 1')
    expect(r.old.map(s => s.text).join('')).toBe('const a = 1')
    expect(r.new.map(s => s.text).join('')).toBe('const b = 1')
    expect(r.old.filter(s => s.changed).map(s => s.text)).toEqual(['a'])
    expect(r.new.filter(s => s.changed).map(s => s.text)).toEqual(['b'])
  })
})

describe('quietSummary', () => {
  test('Read', () => {
    expect(quietSummary('Read', { file_path: 'src/a.ts', offset: 1, limit: 120 }, 'x', false)).toBe('Read src/a.ts (lines 1–120)')
    expect(quietSummary('Read', { file_path: 'src/a.ts' }, { file: { numLines: 240 } }, false)).toBe('Read src/a.ts (240 lines)')
    expect(quietSummary('Read', { file_path: 'a' }, 'l1\nl2\n', false)).toBe('Read a (2 lines)')
    expect(quietSummary('Read', {}, 'x', false)).toBeNull()
  })
  test('Grep', () => {
    const out = 'a.ts:1:foo\na.ts:5:foo\nb.ts:2:foo'
    expect(quietSummary('Grep', { pattern: 'foo', path: 'src', output_mode: 'content' }, out, false)).toBe('Searched “foo” in src — 3 matches in 2 files')
    expect(quietSummary('Grep', { pattern: 'foo' }, 'a.ts\nb.ts', false)).toBe('Searched “foo” — 2 files')
    expect(quietSummary('Grep', { pattern: 'foo' }, { stdout: 'No matches found' }, false)).toBe('Searched “foo” — no matches')
  })
  test('Glob', () => {
    const files = Array.from({ length: 37 }, (_, i) => `f${i}.ts`)
    expect(quietSummary('Glob', { pattern: '**/*.ts' }, files.join('\n'), false)).toBe('Listed 37 files matching **/*.ts')
    expect(quietSummary('Glob', { pattern: '**/*.ts' }, { filenames: files }, false)).toBe('Listed 37 files matching **/*.ts')
    expect(quietSummary('Glob', { pattern: '*.md' }, { numFiles: 1 }, false)).toBe('Listed 1 file matching *.md')
  })
  test('Bash', () => {
    const out = Array.from({ length: 14 }, () => 'x').join('\n')
    expect(quietSummary('Bash', { command: 'git status' }, { stdout: out }, false)).toBe('Ran `git status` — 14 lines of output')
    expect(quietSummary('Bash', { command: 'rm -rf x' }, 'ok', false)).toBeNull()
    expect(quietSummary('Bash', { command: 'echo hi > f' }, 'ok', false)).toBeNull()
  })
  test('Web', () => {
    expect(quietSummary('WebFetch', { url: 'https://www.example.com/a' }, 'x'.repeat(3277), false)).toBe('Fetched example.com (3.2 KB)')
    expect(quietSummary('WebSearch', { query: 'q' }, { results: new Array(8).fill({}) }, false)).toBe('Searched the web for “q” — 8 results')
  })
  test('null cases', () => {
    expect(quietSummary('Read', { file_path: 'a' }, 'x', true)).toBeNull()
    expect(quietSummary('Edit', { file_path: 'a' }, 'x', false)).toBeNull()
    expect(quietSummary('Read', null, undefined, false)).toBeNull()
    expect(quietSummary('Grep', 'bad', 5, false)).toBeNull()
  })
})
