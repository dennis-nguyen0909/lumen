import { describe, expect, test } from 'bun:test'
import { clockText, endedAt, matchNote, promptKey, sentAt, withRecord } from '../../hooks/dev/clock'
import type { RenderNode } from 'claude-code'
import { clockSuffix, isRtlText, promptBubble, turnFooterWithClock } from '../../hooks/render/prompt'
import { fixtureTheme, makeCtx, ofType, textOf, type TNode } from './harness'

const ctx = makeCtx()
const node = (n: RenderNode | string): TNode => n as unknown as TNode
const texts = (n: TNode) => ofType(n, 'Text')
const atMs = (h: number, mi: number, day = 9) => Date.UTC(2026, 9, day, h, mi)
const now = atMs(15, 0)

describe('promptBubble', () => {
  test('bubble has round accent border and heading text', () => {
    const n = promptBubble('hello', 'bubble', ctx) as TNode
    expect(n.props.borderStyle).toBe('round')
    expect(n.props.borderColor).toBe(fixtureTheme.tokens.accent)
    expect(n.props.alignSelf).toBe('flex-start')
    const body = texts(n).find(x => textOf(x) === 'hello')!
    expect(body.props.color).toBe(fixtureTheme.tokens.heading)
  })
  test('bar uses accent mark and heading text', () => {
    const n = promptBubble('hello', 'bar', ctx) as TNode
    const mark = texts(n).find(x => textOf(x) === '▌ ')!
    expect(mark.props.color).toBe(fixtureTheme.tokens.accent)
    expect(texts(n).find(x => textOf(x) === 'hello')!.props.color).toBe(fixtureTheme.tokens.heading)
  })
  test('chevron has bold accent mark', () => {
    const n = promptBubble('hello', 'chevron', ctx) as TNode
    const mark = texts(n).find(x => textOf(x) === '› ')!
    expect(mark.props.bold).toBe(true)
    expect(mark.props.color).toBe(fixtureTheme.tokens.accent)
  })
  test('time stamp is muted and precedes the text', () => {
    const n = promptBubble('hello', 'bar', ctx, '14:32')
    expect(textOf(node(n))).toBe('▌ 14:32 hello')
    const stamp = texts(n as TNode).find(x => textOf(x) === '14:32 ')!
    expect(stamp.props.color).toBe(fixtureTheme.tokens.muted)
  })
  test('RTL text aligns right with mirrored mark and trailing stamp', () => {
    const bubble = promptBubble('שלום עולם', 'bubble', ctx) as TNode
    expect(bubble.props.alignSelf).toBe('flex-end')
    const bar = promptBubble('مرحبا', 'bar', ctx, '14:32')
    expect(textOf(node(bar))).toBe('مرحبا 14:32 ▐')
    expect((bar as TNode).props.justifyContent).toBe('flex-end')
  })
  test('isRtlText majority rule', () => {
    expect(isRtlText('hello')).toBe(false)
    expect(isRtlText('שלום עולם ok')).toBe(true)
    expect(isRtlText('שלום hello world')).toBe(false)
    expect(isRtlText('12345')).toBe(false)
  })
})

describe('turn footer clock', () => {
  test('footer with time', () => {
    const n = turnFooterWithClock('Worked', '1m 05s', 'Edited 1 file', '14:32', ctx)
    expect(textOf(node(n))).toBe('✻ Worked for 1m 05s · 14:32 · Edited 1 file')
    const time = texts(n as TNode).find(x => textOf(x) === '14:32')!
    expect(time.props.color).toBe(fixtureTheme.tokens.number)
  })
  test('suffix empty without time', () => {
    expect(clockSuffix(undefined, ctx)).toBe('')
    expect(textOf(node(turnFooterWithClock('Worked', '5s', '', undefined, ctx)))).toBe('✻ Worked for 5s')
  })
})

describe('clockText', () => {
  test('24h and 12h', () => {
    expect(clockText(atMs(14, 32), now, '24h', 0)).toBe('14:32')
    expect(clockText(atMs(14, 32), now, '12h', 0)).toBe('2:32 PM')
  })
  test('12h midnight and noon', () => {
    expect(clockText(atMs(0, 5), now, '12h', 0)).toBe('12:05 AM')
    expect(clockText(atMs(12, 0), now, '12h', 0)).toBe('12:00 PM')
    expect(clockText(atMs(0, 5), now, '24h', 0)).toBe('00:05')
  })
  test('date prefix when not today', () => {
    expect(clockText(atMs(14, 32, 8), now, '24h', 0)).toBe('Oct 8 14:32')
    expect(clockText(atMs(14, 32, 8), now, '12h', 0)).toBe('Oct 8 2:32 PM')
  })
  test('timezone offset decides the local day', () => {
    expect(clockText(atMs(23, 30), atMs(23, 59), '24h', 0)).toBe('23:30')
    expect(clockText(atMs(23, 30), atMs(23, 59), '24h', 120)).toBe('01:30')
    expect(clockText(atMs(23, 30), atMs(22, 0, 10), '24h', 120)).toBe('Oct 10 01:30')
  })
})

describe('records', () => {
  test('promptKey normalizes', () => {
    expect(promptKey('  a \n b\t c ')).toBe('a b c')
  })
  test('withRecord caps', () => {
    expect(withRecord([1, 2, 3], 4, 3)).toEqual([2, 3, 4])
  })
  test('sentAt picks latest not after first draw', () => {
    const recs = [
      { text: 'hi', at: 1000 },
      { text: 'other', at: 1500 },
      { text: 'hi', at: 5000 },
      { text: 'hi', at: 9000 },
    ]
    expect(sentAt(recs, ' hi ', 6000)).toBe(5000)
    expect(sentAt(recs, 'hi', 9500)).toBe(9000)
    expect(sentAt(recs, 'hi', -5000)).toBeUndefined()
    expect(sentAt(recs, 'nope', 9999)).toBeUndefined()
  })
  test('endedAt matches duration within 2s and ignores later records', () => {
    const recs = [
      { durationMs: 60000, at: 1000 },
      { durationMs: 61500, at: 2000 },
      { durationMs: 65000, at: 3000 },
      { durationMs: 60500, at: 9000 },
    ]
    expect(endedAt(recs, 61400, 5000)).toBe(2000)
    expect(endedAt(recs, 65000, 5000)).toBe(3000)
    expect(endedAt(recs, 70000, 5000)).toBeUndefined()
    expect(endedAt(recs, 60500, 5000)).toBe(1000)
    expect(endedAt(recs, 60500, 9500)).toBe(9000)
  })
  test('matchNote within 2s', () => {
    const notes = [
      { durationMs: 10000, text: 'a' },
      { durationMs: 20000, text: 'b' },
    ]
    expect(matchNote(notes, 11500)).toBe('a')
    expect(matchNote(notes, 19000)).toBe('b')
    expect(matchNote(notes, 15000)).toBeUndefined()
  })
})
