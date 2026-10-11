# Plan: build our own Claude Code render mod (prismantis successor)

## Context
User saw NahumLitvin/prismantis (MIT, 75★, v0.15.1 — a Claude Code *mod* that re-renders replies: themed tables, Prism code, mermaid→ASCII, LaTeX, copy buttons, tool rows) and wants our own version with more features and better UI/UX. Research done by 3 sub-agents (prismantis internals, Claude Code mod API, terminal UX ecosystem). Firecrawl MCP isn't installed this session; WebSearch/WebFetch/gh were used.

Decisions (user-confirmed): name **`lumen`** at `~/ai-ml/lumen`; written from scratch, using prismantis only as MIT reference; v1 = all milestones M1–M5 plus developer-productivity features (M4b). English-only identifiers; docs may be Vietnamese.

## Key facts that shape the design
- Mod = plugin with `hooks/hooks.json → {"modules":["./register.tsx"]}`, `export const register = (on, options) => …`. Hooks are middleware `on(event, matcher, ($, e, next) => …)`.
- Runtime is a sandbox: **no Node, no bare imports, no dynamic import()** → every library must be vendored as one ESM bundle (esbuild), MIT only.
- Authoritative API: `types/claude-code.d.ts` (~21k lines) shipped in the `plugin-authoring` skill (`/private/tmp/claude-501/bundled-skills/2.1.294/.../plugin-authoring/`); regenerate per-mod types with `claude --plugin-dir .`.
- Limits: 20k nodes / 100k chars per tree, render hooks can't write state (defer with `$.clock.after(0)`), 10s hook budget, 30 redraw/s.
- prismantis uses only `ui.render` (AssistantMessage, UserMessage, ToolUse/Group, CommandOutput, TurnDuration) + prompt.submit/session.start/command.run/engine.create. **Unused by it, available to us:** `Pane`, `AbovePrompt` band, `Raster` (512×256 cells), `Image` (kitty), `Svg` (desktop), `Code` (diff format), `Input/Select`, `$.session.usage` / `session.measure`, `$.model.complete/fork`, `$.store`, `ui.press/scroll/focus`.
- Competitors: hellosverre/claude-skins (95★, closest), ccstatusline (13k★ — proves demand for usage/context HUD).

## Architecture (copy prismantis' good patterns)
- `hooks/register.tsx` is the ONLY file touching `$`; everything else is pure functions → snapshot + bench testable outside Claude Code.
- `hooks/parse/` — real GFM parser (vendored micromark + mdast-util-gfm) with streaming "stable prefix / open tail" cache (fixes prismantis' #1 bug source: regex parser).
- `hooks/render/` split by block type (table, code, list, quote/alert, diagram, math, tool, prompt) — no 1,300-line file.
- `hooks/diagram/` — beautiful-mermaid (vendored, MIT) + our own renderers for pie, gantt, timeline, mindmap, gitGraph; fallback ladder: full → short labels → LR↔TD → folded/scroll box → source+reason.
- `hooks/theme/` — tokens + presets, color-depth downsampling (truecolor/256/16), NO_COLOR, WCAG contrast check in tests.
- `hooks/vendor/` reproducible esbuild bundle, size-gated in CI.
- `types/index.d.ts` exposes `$.lumen.markdown()` for other mods.

## Feature roadmap (milestones, each with claude-dev/ spec→plan→execute→verify + PROGRESS.md)
**M0 — Spike & scaffold (S)**: scaffold plugin, generate types, verify `Raster`, `Image`, `Pane`, `AbovePrompt`, `$.ui.copy` behaviour on 2.1.296; decide Prism vs Shiki-JS-engine (bundle size in sandbox).
**M1 — Core renderer parity+ (M)**: GFM parser, streaming-stable render, tables (responsive card mode when narrow, OSC 8 link footnotes), code (lang+line-count header, folding, numbered blocks), alerts, task lists, `<details>` collapse, JSON/YAML tree view, 10+ themes incl. colorblind-safe (Okabe-Ito) + high-contrast.
**M2 — Diagrams & charts (M/L)**: beautiful-mermaid + new types (pie, gantt, timeline, mindmap, gitGraph), sparklines/braille line charts, `Raster` half-block charts (no external binary), kitty `Image` for real PNG diagrams where supported, desktop `Svg`; diagram alt-text.
**M3 — Cockpit UI (M)**: `AbovePrompt` band (context %, cost, 5h/7d rate limits, model) via `session.usage/measure`; `Pane` "Outline": turns, headings, code blocks, files touched → press to jump/copy; turn footer with tokens + time.
**M4 — Interaction (M)**: `/lumen copy N`, `/lumen save N path`, word-level diff cards for Edit/Write (`Code` diff format), quiet tool output, OSC 52-friendly copy (SSH/tmux), prompt bubbles + clock.
**M4b — Developer productivity (user asked for suggestions; all built on mod APIs)**
| Feature | How (hook/API) | Size |
|---|---|---|
| Turn summary line: "Edited 3 files (+42 −10) · tests ✓ 12/12 · $0.08" | `turn.complete` → `{text}`, `session.usage` | S |
| Test-result card: parse vitest/jest/pytest/go test output → pass/fail bar + failing tests with `file:line` links | `ui.render` ToolResult (Bash) | M |
| Stack-trace card: clickable frames (OSC 8 / `vscode://file`), collapse node_modules/site-packages frames | ToolResult + AssistantMessage | M |
| Files-touched pane: list edited files with +/− stats, press → open in editor / show diff | `Pane`, `$.process.run git diff --numstat`, `ui.press` | M |
| Git band: branch, dirty count, ahead/behind, current task progress (TaskList %) | `AbovePrompt`, `session.repo`, `session.measure` | S |
| Context/cost guard: toast at 70/85% context + suggest `/compact`; 5h/7d rate-limit countdown | `session.measure`, `$.ui.toast` | S |
| Danger highlight: `rm -rf`, `git push --force`, `DROP TABLE`, prod kube contexts in red with ⚠ | ToolUse render | S |
| Long command progress: elapsed time + last output line for running Bash | `ToolProgress` render | S |
| Done notification when a long turn (>60s) ends | `turn.complete`, `$.ui.toast` / `$.audio.play` | S |
| Transcript search + bookmarks pane (Input → jump to turn/code block; pin replies) | `Pane`, `Input`, `$.store`, `ui.scroll` | M |
| "Explain this error" / "handoff summary" commands using a cheap model over the transcript | `$.model.fork`, `command.run` | M |
| HTTP/JSON/log pretty cards (status code colors, collapsible JSON tree) | ToolResult render | S |

**M5 — Accessibility & polish (S/M)**: screen-reader linear mode, NO_COLOR/FORCE_COLOR, onboarding `/lumen setup` (detects terminal: kitty/iTerm2/sixel/tmux passthrough), `/lumen demo`, HTML export of a session.
Later: LaTeX (RaTeX optional), RTL via proper UAX #9.

## Process
- Implementation by Sonnet sub-agents per milestone (independent modules in parallel); Opus reviews.
- Finish all features of a milestone, then one full test run (`claude plugin validate --strict`, `claude plugin test`, snapshot + node-count bench).
- Dev loop: `claude --plugin-dir ~/ai-ml/lumen` (hot reload). Publish via `.claude-plugin/marketplace.json` in a GitHub/GitLab repo.

## Reuse
- prismantis (MIT, cloned at scratchpad/prismantis) for reference: `hooks/mermaid.tsx` fit-ladder + `paint()`, `scripts/build-vendor.mjs`, `scripts/bench.mjs`, `tests/` snapshot approach, `.github/workflows/ci.yml`. Credit in THIRD_PARTY_NOTICES if code is borrowed.
- Libs (MIT): beautiful-mermaid, micromark/mdast-util-gfm, prismjs or shiki, asciichart (reference), string-width.

## Verification
- `claude plugin validate --strict` and `claude plugin test .` green.
- Snapshot tests of `docs/demo.md` per theme × color depth × width (60/100/160 cols).
- Bench gate: demo reply node count, streaming redraw time.
- Manual: run `claude --plugin-dir ~/ai-ml/lumen` in Ghostty + Terminal.app + tmux; `/lumen demo` shows every block; band/pane update live; prismantis disabled during test to avoid conflicts.
