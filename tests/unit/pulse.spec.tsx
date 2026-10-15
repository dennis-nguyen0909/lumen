import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { BROWSERS, barLevels, musicLayout, musicPalette, HELPER_HOLD_MS, HELPER_VERSION, PGREP_PATTERN, PULSE_VERSION, SHOW_HOLD_MS, browserTabsScript, cleanTitle, clipText, gradientColors, parseBrowserTabs, runningBrowsers, nowPlayingScript, parseNowPlaying, parsePulseLine, pulseBin, pulseCells, pulseStatus, resample, runningPlayers, spectrumColumns, splitLines, stepGate, textSpectrum, trackLabel, trackTime, type PulseGate } from '../../hooks/dev/pulse'
import { band } from '../../hooks/render/devcards'
import { findAll, makeCtx, monoTheme, textOf } from './harness'

const decode = (b64: string): Uint32Array => {
  const bytes = Buffer.from(b64, 'base64')
  return new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
}

describe('now playing', () => {
  test('parses a playing line', () => {
    expect(parseNowPlaying('playing\tSong\tArtist\t83\t225\tSpotify\n')).toEqual({ name: 'Song', artist: 'Artist', position: 83, duration: 225, app: 'Spotify' })
    expect(parseNowPlaying('playing\tX\t\t0\t0\tMusic')?.app).toBe('Music')
  })
  test('stopped, garbage and short lines are null', () => {
    for (const bad of ['stopped', '', 'playing\tonly', 'paused\ta\tb\t1\t2\tMusic', 'playing\t\ta\t1\t2\tMusic', 'playing\ta\tb\t1\t2\tVLC']) expect(parseNowPlaying(bad)).toBeNull()
  })
  test('script guards on running and never launches', () => {
    const s = nowPlayingScript('Music')
    expect(s).toContain('application "Music" is running')
    expect(s).toContain('player state is playing')
    expect(nowPlayingScript('Spotify')).toContain('/ 1000')
  })
  test('pgrep output to players', () => {
    expect(runningPlayers('123 Music\n456 Spotify\n')).toEqual(['Spotify', 'Music'])
    expect(runningPlayers('')).toEqual([])
  })
  test('labels and times', () => {
    expect(trackLabel({ name: 'A', artist: 'B' })).toBe('A — B')
    expect(trackLabel({ name: 'A', artist: '' })).toBe('A')
    expect(trackTime(83, 225)).toBe('1:23 / 3:45')
    expect(trackTime(999, 225)).toBe('3:45 / 3:45')
    expect(trackTime(5, 0)).toBe('0:05')
    expect(clipText('abcdefghij', 5)).toBe('abcd…')
  })
})

describe('youtube tabs', () => {
  test('cleans titles', () => {
    expect(cleanTitle('(3) Daft Punk - One More Time - YouTube')).toEqual({ name: 'Daft Punk - One More Time', artist: '' })
    expect(cleanTitle('(151) Gác lại âu lo - Da LAB ft. Miu Lê (Official MV) - YouTube')).toEqual({ name: 'Gác lại âu lo - Da LAB ft. Miu Lê', artist: '' })
    expect(cleanTitle('Song [Official Music Video] (Lyrics) - YouTube')).toEqual({ name: 'Song', artist: '' })
    expect(cleanTitle('Lofi beats to relax - YouTube Music')).toEqual({ name: 'Lofi beats to relax', artist: '' })
    expect(cleanTitle('A - B - C - YouTube')).toEqual({ name: 'A - B - C', artist: '' })
    expect(cleanTitle('Plain title')).toEqual({ name: 'Plain title', artist: '' })
    expect(cleanTitle(' - Song')).toEqual({ name: '- Song', artist: '' })
    expect(cleanTitle(`${'x'.repeat(200)} - YouTube`).name.length).toBe(80)
  })
  test('accepts youtube home and miniplayer tabs without a song title', () => {
    expect(parseBrowserTabs('front\t(151) YouTube\thttps://www.youtube.com/\n')).toEqual({ name: '', artist: '', source: 'YouTube' })
    expect(parseBrowserTabs('tab\tPlaylist - YouTube\thttps://www.youtube.com/playlist?list=x\n')).toEqual({ name: 'Playlist', artist: '', source: 'YouTube' })
    expect(parseBrowserTabs('front\tEvil\thttps://notyoutube.com.evil.io/\n')).toBeNull()
  })

  test('parses tab output, front tab first, never exposing urls', () => {
    const out = 'tab\tOther - Song - YouTube\thttps://www.youtube.com/watch?v=1\nfront\t(2) Artist - Hit - YouTube Music\thttps://music.youtube.com/watch?v=2\n'
    const found = parseBrowserTabs(out)
    expect(found).toEqual({ name: 'Artist - Hit', artist: '', source: 'YouTube Music' })
    expect(JSON.stringify(found)).not.toContain('http')
    expect(parseBrowserTabs('tab\tT - YouTube\thttps://youtu.be/x')).toEqual({ name: 'T', artist: '', source: 'YouTube' })
  })
  test('ignores non-youtube, empty and garbage output', () => {
    for (const bad of ['', '\n', 'tab\tNews\thttps://example.com/watch', 'garbage']) expect(parseBrowserTabs(bad)).toBeNull()
  })
  test('browsers from pgrep and scripts', () => {
    expect(runningBrowsers('1 Safari\n2 Google Chrome\n3 Music\n')).toEqual(['Google Chrome', 'Safari'])
    expect(PGREP_PATTERN).toContain('Brave Browser')
    expect(BROWSERS.length).toBe(6)
    const chrome = browserTabsScript('Google Chrome')
    expect(chrome).toContain('application "Google Chrome" is running')
    expect(chrome).toContain('active tab of window wi')
    expect(chrome).not.toContain('execute')
    const safari = browserTabsScript('Safari')
    expect(safari).toContain('current tab')
    expect(safari).toContain('name of tab i')
    expect(safari).not.toContain('execute')
  })
  test('gate: candidate with energy shows, with silence hides', () => {
    const start: PulseGate = { shown: false, lastActiveAt: 0 }
    const silent = stepGate(start, { mode: 'auto', playing: false, candidate: true, energy: 0, now: 1000 })
    expect(silent).toMatchObject({ shown: false, wantHelper: true })
    const loud = stepGate(silent, { mode: 'auto', playing: false, candidate: true, energy: 0.5, now: 1100 })
    expect(loud.shown).toBe(true)
    const quiet = stepGate(loud, { mode: 'auto', playing: false, candidate: true, energy: 0, now: 1100 + SHOW_HOLD_MS })
    expect(quiet.shown).toBe(false)
    expect(stepGate(start, { mode: 'auto', playing: false, candidate: false, energy: 0.9, now: 5 }).shown).toBe(false)
  })
})

describe('helper protocol', () => {
  test('R L E lines', () => {
    expect(parsePulseLine('R 44100 24')).toEqual({ kind: 'rate', rate: 44100, bands: 24 })
    expect(parsePulseLine('L 0.5,1.7,-1,x')).toEqual({ kind: 'levels', values: [0.5, 1, 0, 0] })
    expect(parsePulseLine('E permission denied')).toEqual({ kind: 'error', message: 'permission denied' })
    for (const bad of ['', 'L ', 'R x y', 'hello', 'R 44100 0']) expect(parsePulseLine(bad)).toBeNull()
  })
  test('chunks are not line aligned', () => {
    let r = splitLines('', 'L 0.1,0')
    expect(r).toEqual({ lines: [], rest: 'L 0.1,0' })
    r = splitLines(r.rest, '.2\nL 0.3,0.4\nL 0.')
    expect(r.lines).toEqual(['L 0.1,0.2', 'L 0.3,0.4'])
    expect(r.rest).toBe('L 0.')
  })
})

describe('cells', () => {
  test('one row encodes eighth blocks as u32 triplets', () => {
    const w = decode(pulseCells([0, 0.5, 1], 1, ['#ff0000', '#00ff00', '#0000ff']))
    expect(w.length).toBe(9)
    expect([w[0], w[3], w[6]]).toEqual([0x20, 0x2584, 0x2588])
    expect([w[1], w[4], w[7]]).toEqual([0xff0000, 0x00ff00, 0x0000ff])
    expect([w[2], w[5], w[8]]).toEqual([0x01000000, 0x01000000, 0x01000000])
  })
  test('two rows are row-major, bottom fills first', () => {
    const w = decode(pulseCells([0.5, 1], 2, null))
    expect([w[0], w[3]]).toEqual([0x20, 0x2588])
    expect([w[6], w[9]]).toEqual([0x2588, 0x2588])
    expect(w[1]).toBe(0x01000000)
  })
  test('music layout: small is one inline line, medium/large span the width', () => {
    expect(musicLayout('small', 'bottom', 120)).toEqual({ rows: 1, columns: 32, inline: true, width: 119 })
    expect(musicLayout('medium', 'bottom', 120)).toEqual({ rows: 3, columns: 119, inline: false, width: 119 })
    expect(musicLayout('large', 'top', 120).rows).toBe(6)
    expect(musicLayout('medium', 'left', 120)).toEqual({ rows: 3, columns: 48, inline: false, width: 48 })
    expect(musicLayout('small', 'right', 120)).toEqual({ rows: 1, columns: 18, inline: true, width: 42 })
    expect(musicLayout('small', 'bottom', 20).columns).toBe(0)
  })
  test('music palette follows the theme series, dropping greys', () => {
    expect(musicPalette(['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#2184bc', '#d55e00', '#cc79a7', '#f2f2f2'], ['#000000'])).toEqual(['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#2184bc', '#d55e00'])
    expect(musicPalette(['#ffffff', '#cccccc', '#999999'], ['#56b4e9', '#009e73'])).toEqual(['#56b4e9', '#009e73'])
  })
  test('gradient, resample, text', () => {
    expect(gradientColors(['#000000', '#ffffff'], 3)).toEqual([0x000000, 0x808080, 0xffffff])
    expect(gradientColors([], 2)).toEqual([0x01000000, 0x01000000])
    expect(resample([1, 0, 1, 0], 2)).toEqual([0.5, 0.5])
    expect(resample([], 3)).toEqual([0, 0, 0])
    expect(textSpectrum([0, 0.5, 1])).toBe('▁▄█')
    expect(spectrumColumns(120)).toBe(119)
    expect(spectrumColumns(20)).toBe(0)
    expect(resample([0, 1], 3)).toEqual([0, 0.5, 1])
    expect(barLevels([0.2, 0.8], 8)).toEqual([0.2, 0.2, -1, 0.5, 0.5, -1, 0.8, 0.8])
    expect(textSpectrum([-1, 1])).toBe(' █')
  })
})

describe('visibility', () => {
  const start: PulseGate = { shown: false, lastActiveAt: 0 }
  test('auto follows the player with holds', () => {
    let g = stepGate(start, { mode: 'auto', playing: true, energy: 0, now: 1000 })
    expect(g).toMatchObject({ shown: true, wantHelper: true })
    g = stepGate(g, { mode: 'auto', playing: false, energy: 0.9, now: 1000 + SHOW_HOLD_MS - 1 })
    expect(g.shown).toBe(true)
    g = stepGate(g, { mode: 'auto', playing: false, energy: 0.9, now: 1000 + SHOW_HOLD_MS })
    expect(g).toMatchObject({ shown: false, wantHelper: true })
    g = stepGate(g, { mode: 'auto', playing: false, energy: 0, now: 1000 + HELPER_HOLD_MS })
    expect(g.wantHelper).toBe(false)
  })
  test('always shows on energy and keeps the helper', () => {
    const quiet = stepGate(start, { mode: 'always', playing: false, energy: 0.01, now: 1 })
    expect(quiet).toMatchObject({ shown: false, wantHelper: true })
    expect(stepGate(quiet, { mode: 'always', playing: false, energy: 0.5, now: 2 }).shown).toBe(true)
  })
  test('off is inert', () => {
    expect(stepGate({ shown: true, lastActiveAt: 5 }, { mode: 'off', playing: true, energy: 1, now: 6 })).toEqual({ shown: false, lastActiveAt: 0, wantHelper: false })
  })
})

describe('misc', () => {
  test('helper path and version track plugin.json', () => {
    expect(pulseBin('/h')).toBe(`/h/.cache/lumen/lumen-pulse-v${HELPER_VERSION}`)
    expect(PULSE_VERSION).toBe(JSON.parse(readFileSync('.claude-plugin/plugin.json', 'utf8')).version)
  })
  test('status', () => {
    const text = pulseStatus({ mode: 'auto', hidden: false, helper: false, bin: '/b', running: false, playing: { name: 'S', artist: 'A', position: 0, duration: 0, app: 'Music' }, error: 'permission', automationNote: null })
    expect(text).toContain('/lumen music setup')
    expect(text).toContain('Music · S — A')
    expect(text).toContain('System Audio Recording')
    const web = pulseStatus({ mode: 'auto', hidden: false, helper: true, bin: '/b', running: true, playing: null, candidate: { name: 'S', artist: 'A', source: 'YouTube' }, error: null, automationNote: null })
    expect(web).toContain('YouTube · S — A')
  })
})

const base = { contextPercent: 40, contextTokens: null, costUsd: null, limits: [], git: null, edits: { files: 0, added: 0, removed: 0 } }
const view = { title: 'Song — Artist', elapsed: 83, duration: 225, rows: 1, palette: ['#ff0000', '#00ff00', '#0000ff'], raster: true, hint: false, linear: false, columns: 4 }

describe('band pulse row', () => {
  test('position puts the music before or after the band stats', () => {
    const ctx = makeCtx({ columns: 120 })
    for (const [position, first] of [['top', '♪'], ['left', '♪'], ['bottom', 'context'], ['right', 'context']] as const) {
      const out = textOf(band({ ...base, pulse: { ...view, levels: [0.5, 1], inline: true, width: 40, position } }, ctx, () => '') as never)
      const music = out.indexOf('♪')
      const stats = out.indexOf('context')
      expect(first === '♪' ? music < stats : stats < music).toBe(true)
    }
  })
  test('raster row with title, time and cells', () => {
    const ctx = makeCtx({ columns: 100 })
    const tree = band({ ...base, pulse: { ...view, levels: [0.1, 0.5, 0.9, 1] } }, ctx, () => '')
    const rasters = findAll(tree as never, n => n.type === 'Raster')
    expect(rasters.length).toBe(1)
    expect(rasters[0]!.props).toMatchObject({ key: 'pulse', columns: 4, rows: 1 })
    expect(decode(rasters[0]!.props.cells as string).length).toBe(12)
    const out = textOf(tree as never)
    expect(out).toContain('♪ Song — Artist')
    expect(out).toContain('1:23 / 3:45')
  })
  test('text fallback on non-terminal surface', () => {
    const tree = band({ ...base, pulse: { ...view, raster: false, levels: [0, 0.5, 1, 1] } }, makeCtx({ columns: 100, surface: 'desktop' }), () => '')
    expect(findAll(tree as never, n => n.type === 'Raster').length).toBe(0)
    expect(textOf(tree as never)).toContain('▁▄██')
  })
  test('no helper shows the hint and no bars', () => {
    const out = textOf(band({ ...base, pulse: { ...view, levels: null, hint: true } }, makeCtx({ columns: 120 }), () => '') as never)
    expect(out).toContain('♪ Song — Artist')
    expect(out).toContain('/lumen music setup for live bars')
  })
  test('youtube candidate row has no time', () => {
    const out = textOf(band({ ...base, pulse: { ...view, title: 'Hit — Artist · YouTube', untimed: true, levels: [0.1, 0.5, 0.9, 1] } }, makeCtx({ columns: 100 }), () => '') as never)
    expect(out).toContain('♪ Hit — Artist · YouTube')
    expect(out).not.toContain('0:00')
  })
  test('linear is one plain line', () => {
    const out = textOf(band({ ...base, pulse: { ...view, levels: null, linear: true } }, makeCtx({ columns: 100 }), () => '') as never)
    expect(out).toContain('Now playing: Song — Artist')
    expect(out).not.toContain('♪')
  })
  test('mono theme uses default colors', () => {
    const tree = band({ ...base, pulse: { ...view, palette: null, levels: [1, 1, 1, 1] } }, makeCtx({ columns: 100, theme: monoTheme }), () => '')
    const cells = findAll(tree as never, n => n.type === 'Raster')[0]!.props.cells as string
    expect(decode(cells)[1]).toBe(0x01000000)
  })
  test('without pulse the band is unchanged', () => {
    expect(findAll(band(base, makeCtx(), () => '') as never, n => n.type === 'Raster').length).toBe(0)
  })
})
