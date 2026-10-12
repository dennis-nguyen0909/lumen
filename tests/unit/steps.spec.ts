import { describe, expect, test } from 'bun:test'

import { drawDiagram } from '../../hooks/diagram'
import { flowchartSteps, sequenceSteps, shortenSequence } from '../../hooks/diagram/steps'

const SEQ = `sequenceDiagram
    participant S as Backfill script (runs in Kaze pod)
    participant K as Kaze DB
    participant E as Engine API
    participant DB as Engine DB (reporting-engine)
    S->>E: GET /broadcasts/backfill/candidates
    E-->>S: broadcasts with empty creator
    S->>K: read workspace owner (read-only)
    S->>E: PATCH /broadcasts/:id/backfill {createdBy}
    E->>DB: set created_by + backfilled=true (only if empty)`

describe('wide diagrams', () => {
  test('shortenSequence drops parenthetical notes and caps labels', () => {
    const out = shortenSequence(SEQ, 18, 20)
    expect(out).toContain('participant S as Backfill script')
    expect(out).not.toContain('(runs in Kaze pod)')
    expect(out).toMatch(/S->>E: .{1,20}$/m)
  })

  test('the 115-column case draws as a diagram', () => {
    const r = drawDiagram('mermaid', SEQ, 115)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.lines.some(l => l.includes('Backfill script'))).toBe(true)
  })

  test('too narrow falls back to full-text steps', () => {
    const r = drawDiagram('mermaid', SEQ, 80)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.lines[0]).toMatch(/shown as steps/)
    expect(r.lines.join('\n')).toContain('PATCH /broadcasts/:id/backfill {createdBy}')
    expect(r.colors?.length).toBe(r.lines.length)
    r.lines.forEach((line, i) => expect(r.colors![i]!.length).toBe(Array.from(line).length))
  })

  test('steps wrap within the columns', () => {
    const r = sequenceSteps(SEQ, 40)!
    expect(r.ok).toBe(true)
    if (r.ok) for (const l of r.lines) expect(Array.from(l).length).toBeLessThanOrEqual(40)
  })

  test('replies use a dashed arrow', () => {
    const r = sequenceSteps(SEQ, 100)!
    if (r.ok) expect(r.lines[1]).toContain('⇠')
  })

  test('flowchart steps keep node labels and edge labels', () => {
    const r = flowchartSteps('graph LR\n  A[Start] -->|go| B{Check}\n  B --> C[Done]; C --> A', 80)!
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.lines[0]).toContain('Start → Check (go)')
      expect(r.lines.length).toBe(3)
    }
  })
})
