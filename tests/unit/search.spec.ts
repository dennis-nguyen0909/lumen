import { describe, expect, test } from 'bun:test'
import { bookmarkLabel, searchTranscript, toggleBookmark, type Msg } from '../../hooks/dev'

const u = (text: string, toolResults?: unknown[]): Msg => ({ role: 'user', text, toolUses: [], ...(toolResults ? { toolResults } : {}) })
const a = (text: string, toolUses: Msg['toolUses'] = []): Msg => ({ role: 'assistant', text, toolUses })

const convo: Msg[] = [
  u('how do I deploy the server'),
  a('Run the deploy script.\n```sh\nbun run deploy\n```'),
  u('', [{}]),
  u('what about the database migration'),
  a('Use drizzle to migrate the database', [{ tool: 'Bash', input: { command: 'bun migrate --database' } }]),
  u('deploy again please'),
  a('Deploy server done'),
]

describe('searchTranscript', () => {
  test('empty query returns nothing', () => {
    expect(searchTranscript(convo, '  ')).toEqual([])
  })

  test('turn numbering skips tool-result user messages', () => {
    const hits = searchTranscript(convo, 'migration')
    expect(hits.length).toBe(1)
    expect(hits[0]!.turn).toBe(2)
    expect(hits[0]!.kind).toBe('prompt')
  })

  test('case-insensitive, newer turns first', () => {
    const hits = searchTranscript(convo, 'DEPLOY')
    expect(hits.map(h => h.turn)).toEqual([3, 3, 1, 1])
    expect(hits[0]!.messageIndex).toBeGreaterThan(hits[1]!.messageIndex)
  })

  test('kinds: code and tool and reply', () => {
    const kinds = searchTranscript(convo, 'bun').map(h => h.kind)
    expect(kinds).toContain('code')
    expect(kinds).toContain('tool')
    expect(searchTranscript(convo, 'drizzle')[0]!.kind).toBe('reply')
  })

  test('phrase outranks scattered words', () => {
    const msgs = [u('server then later deploy'), u('deploy server now')]
    const hits = searchTranscript(msgs, 'deploy server')
    expect(hits.map(h => h.messageIndex)).toEqual([1, 0])
    const quoted = searchTranscript(msgs, '"deploy server"')
    expect(quoted.length).toBe(1)
    expect(quoted[0]!.messageIndex).toBe(1)
  })

  test('all words must match', () => {
    expect(searchTranscript(convo, 'drizzle banana')).toEqual([])
  })

  test('regex form', () => {
    const hits = searchTranscript(convo, '/dep\\w+ (server|again)/')
    expect(hits.length).toBe(2)
    expect(searchTranscript(convo, '/(/').length).toBe(0)
  })

  test('snippet is centered and offsets point at the match', () => {
    const long = `${'x '.repeat(100)}NEEDLE${' y'.repeat(100)}`
    const [hit] = searchTranscript([u(long)], 'needle')
    expect(hit!.snippet.length).toBeLessThanOrEqual(82)
    expect(hit!.snippet.startsWith('…')).toBe(true)
    expect(hit!.snippet.endsWith('…')).toBe(true)
    expect(hit!.snippet.slice(hit!.matchStart, hit!.matchEnd)).toBe('NEEDLE')
  })

  test('limit', () => {
    expect(searchTranscript(convo, 'deploy', { limit: 2 }).length).toBe(2)
  })
})

describe('bookmarks', () => {
  test('toggle adds then removes', () => {
    const hit = { turn: 2, messageIndex: 3, snippet: 'what about the database migration' }
    const added = toggleBookmark([], hit, 1000)
    expect(added.length).toBe(1)
    expect(added[0]!.createdAt).toBe(1000)
    expect(added[0]!.label).toBe('what about the database migration')
    expect(toggleBookmark(added, hit, 2000)).toEqual([])
  })

  test('label is trimmed and shortened', () => {
    expect(bookmarkLabel('  a\n b  ')).toBe('a b')
    const l = bookmarkLabel('word '.repeat(30))
    expect(l.length).toBeLessThanOrEqual(40)
    expect(l.endsWith('…')).toBe(true)
  })
})
