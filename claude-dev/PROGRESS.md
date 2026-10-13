# lumen — PROGRESS

| Milestone | Status | Notes |
|---|---|---|
| M0 Spike & scaffold | done (2026-10-11) | validate + tsc green; band/pane/Raster spike in register.tsx; engine `Code` element highlights all languages + diff → no Prism vendoring |
| M1 Core renderer | done | GFM parser (vendored mdast), render module, 11 themes w/ WCAG checks |
| M2 Diagrams & charts | done | text: beautiful-mermaid + own pie/gantt/timeline/mindmap/gitGraph; graphics: half-block Raster charts (terminal), hand-built SVG (desktop/vscode). Mermaid→SVG for flowcharts skipped: beautiful-mermaid SVG pulls elkjs (EPL-2.0) |
| M3 Cockpit UI | done | AbovePrompt band (ctx/cost/limits/git/edits), Outline pane, turn footer |
| M4 Interaction + M4b Dev productivity | done | + search pane w/ bookmarks, Edit/Write diff cards (engine Code diff), quiet tool output |
| M5 Accessibility & polish | done | linear screen-reader mode, /lumen setup (terminal detection + fix-its), /lumen export (escaped standalone HTML) |

## Gates (2026-10-11, v0.1.0)
- tsc clean · unit 224/224 · engine `claude plugin test` 14/14 · validate passes · vendor bundles reproducible
- NOT yet checked by eye in a live terminal (quote border, Raster charts, Link/Button press, band layout, search Input).

## Later
- Image (kitty) PNG diagrams for flowcharts; LaTeX; RTL (UAX #9); bench gate on node counts in CI.

## Parity with prismantis (2026-10-12, v0.2.0)
Audit of ~200 prismantis cases (15 areas) → closed P1 + P2:
- Tool rows: one-line calls + collapsed group summaries, toolStyle chat/tree-dim/tree-bold/classic, Grep/Skill/Read labels, root/home path shortening (Windows too), failed/interrupted suffixes, ctrl+o expanded → engine rows, expanded Bash box (120-line cap), quiet mode (describeShell labels, 3-line shell previews, last real failure line, refusals), result diff cards from structuredPatch (fold 20 → 400), MultiEdit.
- Read-only classifier: gh read commands + strict gh api allowlist; loop/variable and awk/jq hardening.
- Prompts: bubble / bar / chevron / off, RTL right alignment, clock (24h/12h) on prompts and turn footer, resume-safe.
- Markdown: no emoji glyphs, safe OSC-8 links (https + localhost only), unframed code (fold 20), reply gutter ●, copy on lists/quotes/alerts, tableStyle box/rules/grid/minimal + ⧉ art, footnote superscripts, inline TeX → Unicode, headingStyle, taskStyle, highlight toggles.
- Themes: 18 presets + random, 17 <token>Color overrides; charts label-fit, value labels, tallest bar, 80-line cap, mermaid/mermaidAscii, diagram cache.
- Slash command output for all commands (ANSI → engine), render .catch fallbacks.
Remaining (P3): LaTeX images (RaTeX), RTL text reordering (UAX #9), ⧉ html table copy, snapshot/bench gates.
Gates: tsc · unit 327 · engine 25 · validate · vendor reproducible.

## Regression gates (2026-10-12)
Snapshot matrix (2 fixtures x 4 themes x 3 widths + desktop, tests/snapshots) with render invariants, node budget (tests/snapshots/budget.json), CI on ubuntu + macOS. Scripts: `test:unit` `test:engine` `typecheck` `snapshot:update` `vendor:check` `check:comments` `check:versions`.

## Wave 3 (2026-10-13, v0.3.0)
Research (gap audit + developer usage + own transcript stats) → all P1/P2/P3 items built by 6 parallel agents:
A subagent tracker/card/pane/chip · B1 tool-row labels (prefix strip, browser grouping, error kinds, new tools) · B2 cards (plan, glab, typecheck, test delta, webfetch, notebook, todo/task, bg, monitor) · C cockpit (spinner suffix, changes card, burn rate, compact instructions, session report, suggestions, PromptHint/SessionMode, status fallback) · D1 content (size guard, summary, lang guess, JSON tree, LaTeX, HTML, RTL, emoji width) · D2 diagrams (quadrant, journey, kanban, packet, sankey, requirement, block, radar, treemap, horizontal xychart).
Gates: tsc · unit 596 · engine 29 · validate · vendor reproducible. Not yet eyeballed in a live terminal.
