# M0 spike findings (Claude Code 2.1.296, types from 2.1.294)

- `claude plugin validate .` reads manifest + hooks; passes.
- `claude -p --plugin-dir .` loads the mod but does NOT write `.claude-plugin/types/`; we copy `claude-dev/reference/claude-code.d.ts` there (gitignored) for `tsc`.
- Engine `Code` element: highlighting for any language id/alias, `startLine` gutter, `format: 'diff'` for unified hunks. Colors are the engine's, not ours. → use it for code + diff cards.
- Colors accept engine `ThemeKey` ('success', 'error', 'diffAdded', ...) or raw hex.
- `Raster` (terminal only): columns ≤512, rows ≤256, base64 of u32 triplets [codepoint, fg, bg]. `Image` terminal only (kitty/Ghostty). `Svg` desktop only. Narrow `e.surface === 'terminal'` before destructuring.
- `AbovePrompt` props: hasSurvey, isWorking, maxRows, bodyColumns. `Pane` props: title, isFocused, bodyColumns, placement.
- `$.session.usage()` → context {tokens?, window, percent?}, rateLimits [{kind, percentUsed, resetsAt?}], cost {usd}.
- `ToolProgress` only carries `background_hint` — no live stdout. "Long command progress" must use elapsed time from ToolUse isRunning instead.
- Manual check still needed in an interactive terminal: `claude --plugin-dir ~/ai-ml/lumen`, then `/lumen` (pane + Raster) and the band.
