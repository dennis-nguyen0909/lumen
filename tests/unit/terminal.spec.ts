import { describe, expect, test } from 'bun:test'
import { TERM_ENV_KEYS, detectTerminal, setupReport } from '../../hooks/dev/terminal'

const utf = { LANG: 'en_US.UTF-8', COLORTERM: 'truecolor' }
const lumen = { theme: 'catppuccin-mocha', band: true, diagramHints: true, graphics: 'auto', toolOutput: 'full', linear: false }

describe('detectTerminal', () => {
  test('names', () => {
    expect(detectTerminal({ ...utf, KITTY_WINDOW_ID: '1' }).name).toBe('kitty')
    expect(detectTerminal({ ...utf, GHOSTTY_RESOURCES_DIR: '/x' }).name).toBe('ghostty')
    expect(detectTerminal({ ...utf, WEZTERM_EXECUTABLE: '/x' }).name).toBe('wezterm')
    expect(detectTerminal({ ...utf, ITERM_SESSION_ID: 'w0' }).name).toBe('iterm')
    expect(detectTerminal({ TERM_PROGRAM: 'Apple_Terminal' }).name).toBe('apple-terminal')
    expect(detectTerminal({ TERM_PROGRAM: 'vscode' }).name).toBe('vscode')
    expect(detectTerminal({ TERM_PROGRAM: 'WarpTerminal' }).name).toBe('warp')
    expect(detectTerminal({ ALACRITTY_WINDOW_ID: '1' }).name).toBe('alacritty')
    expect(detectTerminal({ WT_SESSION: 'a' }).name).toBe('windows-terminal')
    expect(detectTerminal({ VTE_VERSION: '7600' }).name).toBe('gnome')
    expect(detectTerminal({ KONSOLE_VERSION: '230800' }).name).toBe('konsole')
    expect(detectTerminal({ TMUX: '/tmp/t,1,0' }).name).toBe('tmux-unknown')
    expect(detectTerminal({}).name).toBe('unknown')
  })
  test('flags', () => {
    const t = detectTerminal({ TMUX: 'x', SSH_CONNECTION: '1 2 3 4', LANG: 'C', CLAUDE_CODE_DISABLE_MOUSE: '1', NO_COLOR: '1' })
    expect(t.isTmux).toBe(true)
    expect(t.isSsh).toBe(true)
    expect(t.isRemoteClipboardOnly).toBe(true)
    expect(t.unicode).toBe(false)
    expect(t.mouse).toBe(false)
    expect(t.noColor).toBe(true)
    const local = detectTerminal({ LC_ALL: 'en_US.utf8' })
    expect(local.isTmux).toBe(false)
    expect(local.unicode).toBe(true)
    expect(local.mouse).toBe(true)
  })
  test('depth', () => {
    expect(detectTerminal({ COLORTERM: 'truecolor' }).depth).toBe('truecolor')
    expect(detectTerminal({ TERM_PROGRAM: 'Apple_Terminal' }).depth).toBe('256')
    expect(detectTerminal({}).depth).toBe('16')
  })
  test('graphics', () => {
    expect(detectTerminal({ KITTY_WINDOW_ID: '1' }).graphics).toBe('kitty')
    expect(detectTerminal({ GHOSTTY_RESOURCES_DIR: '/x' }).graphics).toBe('kitty')
    expect(detectTerminal({ WEZTERM_EXECUTABLE: '/x' }).graphics).toBe('kitty')
    expect(detectTerminal({ ITERM_SESSION_ID: 'w' }).graphics).toBe('iterm')
    expect(detectTerminal({ KONSOLE_VERSION: '1' }).graphics).toBe('sixel')
    expect(detectTerminal({ TERM: 'foot' }).graphics).toBe('sixel')
    expect(detectTerminal({ TERM_PROGRAM: 'Apple_Terminal' }).graphics).toBe('none')
  })
  test('vscode version gate', () => {
    expect(detectTerminal({ TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '1.100.3' }).graphics).toBe('none')
    expect(detectTerminal({ TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '1.101.0' }).graphics).toBe('sixel')
    expect(detectTerminal({ TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '2.0.0' }).graphics).toBe('sixel')
    expect(detectTerminal({ TERM_PROGRAM: 'vscode' }).graphics).toBe('none')
  })
  test('windows terminal version gate', () => {
    expect(detectTerminal({ WT_SESSION: 'a', TERM_PROGRAM_VERSION: '1.21.0' }).graphics).toBe('none')
    expect(detectTerminal({ WT_SESSION: 'a', TERM_PROGRAM_VERSION: '1.22.1' }).graphics).toBe('sixel')
    expect(detectTerminal({ WT_SESSION: 'a' }).graphics).toBe('none')
  })
  test('env keys listed', () => {
    expect(TERM_ENV_KEYS.length).toBe(23)
    expect(TERM_ENV_KEYS).toContain('TMUX')
  })
})

describe('setupReport', () => {
  const ideal = { ...utf, KITTY_WINDOW_ID: '1' }
  test('tmux advice only when tmux', () => {
    expect(setupReport(detectTerminal({ ...ideal, TMUX: 'x' }), lumen)).toContain('set -g allow-passthrough on')
    expect(setupReport(detectTerminal(ideal), lumen)).not.toContain('allow-passthrough')
  })
  test('fenced blocks and settings snippet', () => {
    const r = setupReport(detectTerminal({ TERM_PROGRAM: 'Apple_Terminal', TMUX: 'x' }), lumen)
    expect(r).toContain('```tmux')
    expect(r).toContain('```bash')
    expect(r).toContain('"lumen@lumen"')
    expect(r).toContain('pluginConfigs')
    expect(r).toContain('256')
    expect(r.split('```').length % 2).toBe(1)
  })
  test('other advice', () => {
    const r = setupReport(detectTerminal({ SSH_TTY: '/dev/pts/0', CLAUDE_CODE_DISABLE_MOUSE: '1', LANG: 'C' }), lumen)
    expect(r).toContain('OSC 52')
    expect(r).toContain('unset CLAUDE_CODE_DISABLE_MOUSE')
    expect(r).toContain('LANG=en_US.UTF-8')
    expect(r).toContain('COLORTERM=truecolor')
  })
  test('ideal has no advice', () => {
    const r = setupReport(detectTerminal(ideal), lumen)
    expect(r).not.toContain('[!')
    expect(r).not.toContain('Fix-its')
    expect(r).toContain('Recommended settings')
    expect(r).toContain('```json')
  })
})
