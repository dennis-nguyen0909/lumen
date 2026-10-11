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
