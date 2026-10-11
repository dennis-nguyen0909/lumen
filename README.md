# lumen

A Claude Code mod: richer rendering of replies plus a developer cockpit.

- **Markdown**: real GFM parser, responsive tables (cards when narrow), code with copy + fold, alerts, task lists with progress, `<details>`, footnotes.
- **Diagrams & charts**: mermaid flowchart / sequence / state / class / ER / xychart, plus pie, gantt, timeline, mindmap, gitGraph; braille line charts and sparklines.
- **Cockpit band** above the prompt: context meter, cost, 5h/7d limits with reset countdown, git branch / dirty / ahead-behind, lines edited.
- **Outline pane** (`/lumen outline`): turns, copy a turn's code blocks, files touched.
- **Dev cards**: test-result card (vitest, jest, bun, pytest, go, cargo, mocha, playwright), stack-trace card with clickable frames, HTTP card, danger warning on risky shell commands, turn summary in the footer, context alerts at 70/85/95%.
- **Themes**: catppuccin, tokyo-night, dracula, nord, gruvbox, github, plus colorblind-safe `okabe-ito` and `high-contrast`; honors `NO_COLOR` and terminal color depth.

## Install

Needs Claude Code 2.1.287 or later. In a terminal session:

```
/plugin marketplace add <owner>/lumen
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
