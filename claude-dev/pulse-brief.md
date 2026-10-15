# Brief: 0.4.0 — agents off mode + "pulse" music visualizer

## A. Agents off
- New userConfig boolean `agents` (default true, title "Agent cards", description "Agent cards, the agents chip in the band, agent stats in the spinner and the /lumen agents pane. Off leaves Claude Code's own agent rows.").
- Runtime toggle: `/lumen agents off` = turn agent UI off for the session (close pane + stop drawing cards/chip/spinner agents/task-notification rows; fall back to `next(e)`), `/lumen agents on` = back on, `/lumen agents` = open pane (when off: say it is off and how to turn on). Store runtime flag in a state atom `agentsHidden` (add to types/index.d.ts PluginState). Tracking of runs may continue (cheap) but nothing draws. Update HELP in hooks/help.ts.

## B. Pulse visualizer
Goal: while the user listens to music during a session, a thin animated spectrum row appears in the AbovePrompt band, synced to the actual audio; it disappears when music stops.

### Helper (helpers/pulse/main.swift, single file, no packages)
- Build: `swiftc -O -o <out> helpers/pulse/main.swift` (macOS 14.2+, CoreAudio process tap: CATapDescription(stereoGlobalTapButExcludeProcesses: []), AudioHardwareCreateProcessTap, aggregate device with the tap, IOProc). Reference approach: ~/meeting-scribe/vendor/audiotee (MIT, makeusabrew) — write our own minimal code, do not copy files.
- Compute FFT with Accelerate (vDSP) on mono-mixed float frames, ~2048 window, log-spaced bands between 40 Hz and 16 kHz, per-band dB → 0..1 with auto gain (slow-decaying peak), attack fast / release slower smoothing.
- stdout protocol (text lines, flush each line):
  - `R <sampleRate> <bands>` once when the tap runs
  - `L v1,v2,...,vN` ~30 times/second, N = `--bands N` (default 24), each value 0..1 with 2 decimals
  - `E <message>` on error then exit code 1 (e.g. permission denied, OS too old)
- args: `--bands N` (4..64), `--fps F` (10..60, default 30). Exits when stdin closes or on SIGTERM/SIGPIPE (parent gone). CPU target < 3%.
- Permission: tap needs "System Audio Recording" for the terminal app; print `E permission` clearly when denied/silent-failure detectable.

### Now playing (in the mod, no helper)
- Poll every 3 s with `$.process.run(['osascript','-e', SCRIPT])` (timeoutMs 2000). SCRIPT checks `application "Spotify" is running` and `application "Music" is running` (never launches apps), prints `state\tname\tartist\tpositionSec\tdurationSec\tapp` for the first that is playing, else `stopped`. Pure parser in hooks/dev/pulse.ts.
- osascript failures (Automation permission denied, not macOS) → treat as unknown; never throw.

### Mod side
- Option `pulse`: `off` | `auto` (default: show when Spotify/Music is playing) | `always` (run the tap whole session, show while audio energy is above a threshold, for YouTube etc.). Option `pulseHeight`: 1 | 2 rows (string options "1","2", default "1").
- Helper binary path: `${HOME}/.cache/lumen/lumen-pulse-<version>` (HOME via existing homeFrom). `/lumen pulse setup` builds it with `$.process.run(['swiftc','-O','-o', out, `${$.plugin.root}/helpers/pulse/main.swift`], { timeoutMs: 300000 })` (mkdir via `$.process.run(['mkdir','-p',dir])`), reports result via toast/command output. `/lumen pulse` shows status (helper built?, player, last error). `/lumen pulse off|on` runtime toggle.
- Lifecycle: when should-show becomes true and helper exists → `$.process.spawn({argv:[bin,'--bands',N]})` inside a detached loop (see d.ts example "a child for the session's life"), parse `L` lines into a module-level Float array (latest frame), stop the loop (break) when should-show becomes false for > 5 s or session.end. Never more than one child.
- Drawing: in the band (devcards.tsx band gets optional `pulse` data) a row: `♪ <title — artist, clipped>  [spectrum]  1:23 / 3:45`. Spectrum = `Raster` key `pulse` (terminal surface; check that Raster exists in AbovePrompt's element table and how blit's requestId is obtained for AbovePrompt — read claude-dev/reference/claude-code.d.ts) with columns = bands, rows = pulseHeight, cells built by pure `pulseCells(levels, rows, palette)` using eighth blocks ▁▂▃▄▅▆▇█ (U+2581..2588), color gradient across bands from theme accent → info → tip (raw hex), background default (0x01000000). Animate with `$.clock.every(33, …)` → `$.ui.blit({ requestId, key:'pulse', cells })` only while visible; cancel timer when hidden. If Raster/blit unavailable (desktop, linear mode, mono): text spectrum with the same eighth blocks + `$.ui.invalidate('ui.render')` at most 10/s.
- No helper or helper error: still show `♪ title — artist` with a muted hint `· /lumen pulse setup for live bars` (no fake animation).
- Linear/screen-reader mode: only `Now playing: title — artist`, no animation.
- Respect existing rules: only register.tsx touches `$`, `$` passed only to top-level functions, `$.env.get` literal names, render hooks never write state (defer with `$.clock.after(0, …)`), no comments in hooks/, budget.
- Tests: tests/unit/pulse.test.ts (parse L/R/E lines, osascript parser, pulseCells encoding: base64 u32 triplets row-major, smoothing/visibility state machine), band snapshot with pulse row, engine test in tests/lumen.test.tsx for `/lumen pulse` status + `/lumen agents off`.
- plugin.json options + README section "Music pulse" (setup, permissions: System Audio Recording for your terminal in System Settings → Privacy & Security; Automation prompt for Spotify/Music; purple recording dot is macOS showing the tap).
