export type CompactState = {
  files: { file: string; added: number; removed: number }[]
  failingTests: string[]
  lastError?: string
  openSteps: string[]
  background: string[]
}

export const COMPACT_CAP = 1200

const clip = (s: string, n: number): string => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length <= n ? one : `${one.slice(0, n - 1)}…`
}

const short = (file: string): string => {
  const parts = file.split('/')
  return parts.length > 2 ? parts.slice(-2).join('/') : file
}

export const compactInstructions = (state: CompactState): string => {
  const lines: string[] = ['When summarizing, keep these facts verbatim:']
  if (state.files.length > 0) {
    const shown = state.files.slice(-12).map(f => `${short(f.file)} (+${f.added} -${f.removed})`)
    const more = state.files.length - shown.length
    lines.push(`Files changed this session: ${shown.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`)
  }
  if (state.failingTests.length > 0) lines.push(`Currently failing tests: ${state.failingTests.slice(0, 8).map(t => clip(t, 80)).join('; ')}.`)
  if (state.lastError) lines.push(`Last error: ${clip(state.lastError, 160)}.`)
  if (state.openSteps.length > 0) lines.push(`Open plan steps: ${state.openSteps.slice(0, 8).map(s => clip(s, 80)).join('; ')}.`)
  if (state.background.length > 0) lines.push(`Running background tasks and agents: ${state.background.slice(0, 6).map(s => clip(s, 60)).join('; ')}.`)
  if (lines.length === 1) return ''
  const out = lines.join('\n')
  return out.length <= COMPACT_CAP ? out : `${out.slice(0, COMPACT_CAP - 1)}…`
}

export const compactKept = (state: CompactState): { files: number; failingTests: number } => ({
  files: state.files.length,
  failingTests: state.failingTests.length,
})

export const compactNoticeText = (trigger: string, kept: { files: number; failingTests: number }): string => {
  const parts: string[] = []
  if (kept.files > 0) parts.push(`${kept.files} file${kept.files === 1 ? '' : 's'}`)
  if (kept.failingTests > 0) parts.push(`${kept.failingTests} failing test${kept.failingTests === 1 ? '' : 's'}`)
  return `⟳ Context compacted (${trigger})${parts.length > 0 ? ` · kept: ${parts.join(', ')}` : ''}`
}
