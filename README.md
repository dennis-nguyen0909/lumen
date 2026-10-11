# lumen

A Claude Code mod: richer rendering of replies plus a developer cockpit.

- **Markdown**: real GFM parser, responsive tables (cards when narrow), code with copy + fold, alerts, task lists with progress, `<details>`, footnotes.
- **Diagrams & charts**: mermaid flowchart / sequence / state / class / ER / xychart, plus pie, gantt, timeline, mindmap, gitGraph; braille line charts and sparklines.
- **Cockpit band** above the prompt: context meter, cost, 5h/7d limits with reset countdown, git branch / dirty / ahead-behind, lines edited.
- **Outline pane** (`/lumen outline`): turns, copy a turn's code blocks, files touched.
- **Dev cards**: test-result card (vitest, jest, bun, pytest, go, cargo, mocha, playwright), stack-trace card with clickable frames, HTTP card, danger warning on risky shell commands, turn summary in the footer, context alerts at 70/85/95%.
- **Pixel charts**: bar/line/pie/sparkline draw as `Raster` graphics in the terminal and as SVG on desktop (`graphics: text` keeps text art).
- **Diff cards** for Edit/Write with `+N −M`; **quiet tool output** (`toolOutput: quiet`) turns read-only calls into one line; errors always show.
- **Search & bookmarks** (`/lumen search`), **HTML export** (`/lumen export`), **terminal check** (`/lumen setup`).
- **Screen-reader mode** (`linear: true`): no boxes or colors; tables and lists read out row by row.
- **Tool rows** like a chat: `Used 3 claude-in-chrome computers · 1 failed ●`, four `toolStyle`s; your prompts in a bubble/bar/chevron; optional `clock` stamps.
- **Themes**: 18 palettes (catppuccin, tokyo-night, dracula, nord, gruvbox, github, rose-pine, everforest, one-dark, solarized…) or `random`, per-token `<token>Color` overrides, plus colorblind-safe `okabe-ito` and `high-contrast`; honors `NO_COLOR` and terminal color depth.

## Install

Needs Claude Code 2.1.287 or later. In a terminal session:

```
/plugin marketplace add dennis-nguyen0909/lumen
/plugin install lumen@lumen
```

From a local clone instead:

```
/plugin marketplace add ~/ai-ml/lumen
/plugin install lumen@lumen
```

Turn prismantis (or any other reply renderer) off first: two mods drawing the same reply conflict.

## Develop

```bash
bun install
claude --plugin-dir .          # hot reload while editing
bunx tsc -p .                  # typecheck (copy claude-dev/reference/claude-code.d.ts to .claude-plugin/types/claude-code/index.d.ts first)
bun test tests/unit            # pure-module specs
claude plugin test .           # engine tests
claude plugin validate .
```

Vendored libraries (MIT): beautiful-mermaid, mdast-util-from-markdown + GFM + math. Rebuild with `bun scripts/build-vendor.mjs` and `bun scripts/build-vendor-diagram.mjs`. Ideas and build patches adapted from prismantis (MIT).
