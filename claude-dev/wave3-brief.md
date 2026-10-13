# Wave 3 brief (shared by all sub-agents) — 2026-10-13

Read first: claude-dev/research-2026-10-13-improvements.md (what and why), claude-dev/PROGRESS.md, hooks/contracts.ts, hooks/register.tsx (read-only for you — the orchestrator integrates), claude-dev/reference/claude-code.d.ts (API authority; cite line numbers in your report).

## Rules
- Runtime sandbox: no Node/DOM, no bare imports, no dynamic import(), pure TS/TSX, relative imports only.
- No code comments in hooks/ (CI `bun run check:comments`). English identifiers.
- Do NOT edit hooks/register.tsx, hooks/contracts.ts, .claude-plugin/*, types/index.d.ts, README.md. Put exact integration steps in your report instead (which hook, which function, which args, which new state atoms/options).
- Only touch the files you OWN (listed in your task). Other agents work in parallel on other files.
- Render functions are pure: (data, ctx: RenderCtx) → RenderNode. Colors only via theme tokens (tint/mutedProps from hooks/render/style.ts). Mono theme → no color props. Button labels never include `[ ]` (the engine adds them). No emoji glyphs (no \p{Extended_Pictographic}).
- Keep node counts small; long content folds.
- Tests: bun:test under tests/unit/<your-area>.spec.ts(x) using tests/unit/harness.ts. Run `bunx tsc -p .`, `bun test tests/unit`, `bun run check:comments`. If a global failure is in another agent's in-progress file, name it and move on.
- Don't commit. Don't regenerate snapshots (orchestrator does it once at the end).
- Final report: files, exported API (signatures), integration steps, test summary line, anything unverified.
