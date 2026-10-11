# lumen — PROGRESS

| Milestone | Status | Notes |
|---|---|---|
| M0 Spike & scaffold | done (2026-10-11) | validate + tsc green; band/pane/Raster spike in register.tsx; engine `Code` element highlights all languages + diff → no Prism vendoring |
| M1 Core renderer | done | GFM parser (vendored mdast), render module, 11 themes w/ WCAG checks |
| M2 Diagrams & charts | done (text) | beautiful-mermaid + own pie/gantt/timeline/mindmap/gitGraph, braille/sparkline. Raster/Image/Svg diagram output still todo |
| M3 Cockpit UI | done | AbovePrompt band (ctx/cost/limits/git/edits), Outline pane, turn footer |
| M4 Interaction + M4b Dev productivity | mostly done | /lumen copy/save/explain/handoff/theme/demo; test/stack/http cards, danger row, context toasts, long-turn toast. Todo: transcript search+bookmarks, word-level diff cards, quiet tool output |
| M5 Accessibility & polish | partial | NO_COLOR/color depth/colorblind themes done; screen-reader mode, /lumen setup, HTML export todo |

## Gates (2026-10-11)
- tsc clean · unit 162/162 · engine `claude plugin test` 8/8 · validate passes · vendor 252 KB
- NOT yet checked by eye in a live terminal (quote border, Link/Button press, band layout).
