import { BLOCKS, toBase64 } from './usage'

export const PULSE_VERSION = '0.4.11'
export const HELPER_VERSION = '1'
export const PULSE_BANDS = 64
export const SHOW_HOLD_MS = 2000
export const HELPER_HOLD_MS = 5000
export const ENERGY_THRESHOLD = 0.04

export type PulseMode = 'off' | 'auto' | 'always'
export type PlayerApp = 'Spotify' | 'Music'
export type NowPlaying = { name: string; artist: string; position: number; duration: number; app: PlayerApp }
export type BrowserApp = 'Google Chrome' | 'Arc' | 'Brave Browser' | 'Microsoft Edge' | 'Chromium' | 'Safari'
export type WebTrack = { name: string; artist: string; source: string }

export const BROWSERS: readonly BrowserApp[] = ['Google Chrome', 'Arc', 'Brave Browser', 'Microsoft Edge', 'Chromium', 'Safari']
export const PGREP_PATTERN = ['Spotify', 'Music', ...BROWSERS].join('|')
const TITLE_MAX = 80

export const pulseDir = (home: string): string => `${home}/.cache/lumen`
export const pulseBin = (home: string): string => `${pulseDir(home)}/lumen-pulse-v${HELPER_VERSION}`

export const nowPlayingScript = (app: PlayerApp): string => {
  const duration = app === 'Spotify' ? '(duration of current track) / 1000' : 'duration of current track'
  return [
    `if application "${app}" is running then`,
    `tell application "${app}"`,
    'if player state is playing then',
    `return "playing" & tab & (name of current track) & tab & (artist of current track) & tab & (player position as integer) & tab & (${duration} as integer) & tab & "${app}"`,
    'end if',
    'end tell',
    'end if',
    'return "stopped"',
  ].join('\n')
}

export const runningPlayers = (pgrepOut: string): PlayerApp[] => {
  const names = new Set(pgrepOut.split('\n').map(l => l.trim().replace(/^\d+\s+/, '')))
  return (['Spotify', 'Music'] as const).filter(app => names.has(app))
}

export const runningBrowsers = (pgrepOut: string): BrowserApp[] => {
  const names = new Set(pgrepOut.split('\n').map(l => l.trim().replace(/^\d+\s+/, '')))
  return BROWSERS.filter(app => names.has(app))
}

export const browserTabsScript = (app: BrowserApp): string => {
  const safari = app === 'Safari'
  const nameProp = safari ? 'name' : 'title'
  const isActive = safari ? 'i is (index of current tab of window wi)' : 'u is au'
  return [
    `if application "${app}" is running then`,
    'set tb to (ASCII character 9)',
    'set out to ""',
    `tell application "${app}"`,
    'set found to 0',
    'repeat with wi from 1 to count of windows',
    'try',
    safari ? '' : 'set au to URL of active tab of window wi',
    'repeat with i from 1 to count of tabs of window wi',
    'set u to URL of tab i of window wi',
    'if u is not missing value then',
    'if u contains "youtube.com/" or u contains "youtu.be/" then',
    'set mark to "tab"',
    `if wi is 1 and (${isActive}) then set mark to "front"`,
    `set out to out & mark & tb & (${nameProp} of tab i of window wi) & tb & u & linefeed`,
    'set found to found + 1',
    'if found >= 12 then return out',
    'end if',
    'end if',
    'end repeat',
    'end try',
    'end repeat',
    'return out',
    'end tell',
    'end if',
    'return ""',
  ].filter(l => l !== '').join('\n')
}

const TITLE_NOISE = /\s*[([](?:official|offical|lyrics?|lyric video|audio|mv|m\/v|music video|visualizer|hd|4k|live)[^)\]]*[)\]]\s*/gi

export const cleanTitle = (raw: string): { name: string; artist: string } => {
  const base = raw
    .replace(/^\s*\(\d+\)\s+/, '')
    .replace(/\s+-\s+YouTube(?: Music)?\s*$/, '')
    .replace(TITLE_NOISE, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return { name: clipText(base, TITLE_MAX), artist: '' }
}

const youtubeSource = (url: string): string | null => {
  if (/^https?:\/\/music\.youtube\.com\//.test(url)) return 'YouTube Music'
  if (/^https?:\/\/(?:www\.|m\.)?youtube\.com\//.test(url) || /^https?:\/\/youtu\.be\//.test(url)) return 'YouTube'
  return null
}

export const parseBrowserTabs = (out: string): WebTrack | null => {
  let first: WebTrack | null = null
  for (const line of out.split(/\r?\n/)) {
    const [kind, title = '', url] = line.split('\t')
    const source = youtubeSource(url ?? '')
    if (!source) continue
    const cleaned = cleanTitle(title)
    const generic = /^YouTube(?: Music)?$/i.test(cleaned.name)
    const track = { name: generic ? '' : cleaned.name, artist: generic ? '' : cleaned.artist, source }
    if (kind === 'front') return track
    first ??= track
  }
  return first
}

export const parseNowPlaying = (out: string): NowPlaying | null => {
  const parts = out.replace(/[\r\n]+$/, '').split('\t')
  if (parts[0] !== 'playing' || parts.length < 6) return null
  const app = parts[5] === 'Music' ? 'Music' : parts[5] === 'Spotify' ? 'Spotify' : null
  const name = (parts[1] ?? '').trim()
  if (!app || name === '') return null
  const num = (s: string | undefined): number => {
    const n = Number(s)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  return { name, artist: (parts[2] ?? '').trim(), position: num(parts[3]), duration: num(parts[4]), app }
}

export type PulseLine =
  | { kind: 'rate'; rate: number; bands: number }
  | { kind: 'levels'; values: number[] }
  | { kind: 'error'; message: string }

export const parsePulseLine = (line: string): PulseLine | null => {
  const text = line.trim()
  if (text.startsWith('R ')) {
    const [rate, bands] = text.slice(2).trim().split(/\s+/).map(Number)
    return Number.isFinite(rate) && Number.isFinite(bands) && bands! > 0 ? { kind: 'rate', rate: rate!, bands: bands! } : null
  }
  if (text.startsWith('L ')) {
    const values = text.slice(2).split(',').map(s => {
      const n = Number(s)
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0
    })
    return values.length > 0 && text.length > 2 ? { kind: 'levels', values } : null
  }
  if (text === 'E' || text.startsWith('E ')) return { kind: 'error', message: text.slice(2).trim() || 'unknown error' }
  return null
}

export const splitLines = (buffer: string, chunk: string): { lines: string[]; rest: string } => {
  const parts = (buffer + chunk).split('\n')
  const rest = parts.pop() ?? ''
  return { lines: parts, rest: rest.length > 4096 ? '' : rest }
}

export const resample = (levels: readonly number[], n: number): number[] => {
  if (n <= 0) return []
  if (levels.length === 0) return new Array<number>(n).fill(0)
  if (n >= levels.length) {
    return Array.from({ length: n }, (_, i) => {
      const pos = n <= 1 ? 0 : (i / (n - 1)) * (levels.length - 1)
      const a = levels[Math.floor(pos)] ?? 0
      const b = levels[Math.min(levels.length - 1, Math.floor(pos) + 1)] ?? a
      return a + (b - a) * (pos - Math.floor(pos))
    })
  }
  return Array.from({ length: n }, (_, i) => {
    const from = Math.floor((i * levels.length) / n)
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / n))
    let sum = 0
    for (let j = from; j < to; j++) sum += levels[j] ?? 0
    return sum / (to - from)
  })
}

export const shapeLevels = (levels: readonly number[]): number[] => levels.map(v => Math.pow(Math.max(0, Math.min(1, v)), 1.8))

export const BAR_WIDTH = 2
export const BAR_GAP = 1

export const barLevels = (levels: readonly number[], columns: number): number[] => {
  const step = BAR_WIDTH + BAR_GAP
  const bars = Math.max(1, Math.floor((columns + BAR_GAP) / step))
  const values = resample(levels, bars)
  return Array.from({ length: columns }, (_, x) => (x % step < BAR_WIDTH && Math.floor(x / step) < bars ? values[Math.floor(x / step)]! : -1))
}

const hexToRgb = (hex: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const musicPalette = (series: readonly string[], fallback: readonly string[]): string[] => {
  const vivid = series.filter(hex => {
    const c = hexToRgb(hex)
    if (!c) return false
    const max = Math.max(...c)
    const min = Math.min(...c)
    return max > 0 && (max - min) / max >= 0.25
  })
  return vivid.length >= 2 ? vivid.slice(0, 6) : [...fallback]
}

export const gradientColors = (stops: readonly string[], n: number): number[] => {
  const rgb = stops.map(hexToRgb).filter((c): c is [number, number, number] => c !== null)
  if (rgb.length === 0) return new Array<number>(n).fill(0x01000000)
  return Array.from({ length: n }, (_, i) => {
    const pos = n <= 1 ? 0 : (i / (n - 1)) * (rgb.length - 1)
    const a = rgb[Math.min(rgb.length - 1, Math.floor(pos))]!
    const b = rgb[Math.min(rgb.length - 1, Math.floor(pos) + 1)]!
    const f = pos - Math.floor(pos)
    const mix = (k: 0 | 1 | 2) => Math.round(a[k] + (b[k] - a[k]) * f)
    return (mix(0) << 16) | (mix(1) << 8) | mix(2)
  })
}

export const pulseCells = (levels: readonly number[], rows: number, palette: readonly string[] | null): string => {
  const columns = levels.length
  const colors = palette ? gradientColors(palette, columns) : new Array<number>(columns).fill(0x01000000)
  const words = new Uint32Array(columns * rows * 3)
  for (let x = 0; x < columns; x++) {
    const eighths = Math.round(Math.max(0, Math.min(1, levels[x] ?? 0)) * rows * 8)
    for (let y = 0; y < rows; y++) {
      const level = Math.max(0, Math.min(8, eighths - (rows - 1 - y) * 8))
      const i = (y * columns + x) * 3
      words[i] = (levels[x] ?? 0) < 0 || level === 0 ? 0x20 : BLOCKS[level - 1]!.codePointAt(0)!
      words[i + 1] = colors[x]!
      words[i + 2] = 0x01000000
    }
  }
  return toBase64(new Uint8Array(words.buffer))
}

export const textSpectrum = (levels: readonly number[]): string =>
  levels.map(v => v < 0 ? ' ' : BLOCKS[Math.max(0, Math.min(7, Math.ceil(Math.max(0, Math.min(1, v)) * 8) - 1))] ?? ' ').join('')

export const spectrumColumns = (width: number): number => (width >= 24 ? width - 1 : 0)

export const trackLabel = (np: Pick<NowPlaying, 'name' | 'artist'>): string => (np.artist ? `${np.name} — ${np.artist}` : np.name)

export const clipText = (text: string, max: number): string => {
  const chars = Array.from(text)
  return chars.length <= max ? text : max <= 1 ? '…' : `${chars.slice(0, max - 1).join('')}…`
}

const mmss = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const trackTime = (position: number, duration: number): string =>
  duration > 0 ? `${mmss(Math.min(position, duration))} / ${mmss(duration)}` : mmss(position)

export type PulseGate = { shown: boolean; lastActiveAt: number }
export type PulseGateInput = { mode: PulseMode; playing: boolean; candidate?: boolean; energy: number; now: number }

export const stepGate = (prev: PulseGate, i: PulseGateInput): PulseGate & { wantHelper: boolean } => {
  if (i.mode === 'off') return { shown: false, lastActiveAt: 0, wantHelper: false }
  const loud = i.energy > ENERGY_THRESHOLD
  const active = i.playing || (loud && (i.mode === 'always' || i.candidate === true))
  const lastActiveAt = active ? i.now : prev.lastActiveAt
  const idle = lastActiveAt > 0 ? i.now - lastActiveAt : Infinity
  return { shown: active || idle < SHOW_HOLD_MS, lastActiveAt, wantHelper: i.mode === 'always' || i.candidate === true || active || idle < HELPER_HOLD_MS }
}

export type MusicSize = 'small' | 'medium' | 'large'
export type MusicPosition = 'top' | 'bottom' | 'left' | 'right'

export type MusicLayout = { rows: number; columns: number; inline: boolean; width: number }

export const musicLayout = (size: MusicSize, position: MusicPosition, width: number): MusicLayout => {
  const side = position === 'left' || position === 'right'
  const inline = size === 'small'
  const rows = size === 'large' ? 6 : size === 'medium' ? 3 : 1
  const block = inline ? (side ? Math.min(48, Math.floor(width * 0.35)) : width - 1) : side ? Math.floor(width * (size === 'large' ? 0.5 : 0.4)) : width - 1
  const columns = width < 24 ? 0 : inline ? Math.max(0, Math.min(32, Math.floor(block * 0.45))) : Math.max(0, block)
  return { rows, columns: columns >= 6 ? columns : 0, inline, width: Math.max(8, block) }
}

export type PulseView = {
  title: string | null
  elapsed: number
  duration: number
  levels: readonly number[] | null
  rows: number
  palette: readonly string[] | null
  raster: boolean
  hint: boolean
  linear: boolean
  columns: number
  untimed?: boolean
  inline?: boolean
  width?: number
  position?: MusicPosition
}

export type PulseStatusInput = {
  mode: PulseMode
  hidden: boolean
  helper: boolean
  bin: string
  running: boolean
  playing: NowPlaying | null
  candidate?: WebTrack | null
  error: string | null
  automationNote: string | null
}

export const pulseStatus = (s: PulseStatusInput): string => {
  const lines = [
    `music: ${s.mode === 'off' ? 'off (plugin option)' : s.hidden ? `${s.mode}, paused for this session (/lumen music on)` : s.mode}`,
    `helper: ${s.helper ? `built (${s.bin})${s.running ? ', running' : ''}` : '/lumen music setup builds it'}`,
    `player: ${s.playing ? `${s.playing.app} · ${trackLabel(s.playing)}` : s.candidate ? `${s.candidate.source}${s.candidate.name ? ` · ${trackLabel(s.candidate)}` : ''} (browser tab, playback unknown)` : 'nothing playing'}`,
  ]
  if (s.error) lines.push(`last error: ${s.error}${s.error.startsWith('permission') ? ' (System Settings → Privacy & Security → System Audio Recording → your terminal)' : ''}`)
  if (s.automationNote) lines.push(`player query: ${s.automationNote}`)
  return lines.join('\n')
}
