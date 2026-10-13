# lumen improvements research — 2026-10-13

Sources: (1) gap audit vs claude-code.d.ts, (2) web research on developer usage/pains, (3) aggregate stats of the owner's own transcripts (60 days, 683 sessions, counts only).

## Owner usage (aggregate)
- Bash 54% of tool calls (p90 output 2.8k chars, 15.6% > 2k, 1.2% > 10k); ~1.5 `cd/export/source/set` prefixes per command.
- Browser MCP 19% (claude-in-chrome computer/browser_batch/javascript_tool, playwright).
- glab (GitLab) 772 calls vs gh 34; tests/typecheck (tsc, jest, vitest) ~400 calls.
- Agent used in 31% of heavy sessions (median 7, max 72; general-purpose, Explore, researcher).
- ExitPlanMode errors 52% (plan rejections); AskUserQuestion errors 10.5%; TodoWrite 0.
- Errors: file-not-found 341, non-zero exit 284, user rejected 137, timeout 113, permission 84, hook blocked 76.
- Replies: tables 10%; ~2/3 of code fences have no language tag.

## Developer pains (web)
Seeing what changed per turn · tool-output noise · usage-limit/cost anxiety (ccusage 11.3k★) · lossy compaction · not knowing what the agent is doing now · subagent visibility · plans hard to read · approval fatigue (~93% approvals) · debugging loops (35.8% of usage) · notifications when done · parallel sessions/worktrees.

## Gap audit highlights
- Unhooked components: Spinner, PromptHint, SessionMode, AskUserQuestion, ToolProgress, InfoNotice.
- Tool results with rich data but generic rendering: Agent (duration, tokens, toolStats, report), ExitPlanMode (plan), TodoWrite/Task* (old/new todos), WebFetch (url, code, bytes), NotebookEdit, LSP, Monitor, Bash background/timeout.
- No size guard for huge replies/outputs (tree 100k-char cap → silent fallback).
- AssistantMessage `isSummary` ignored; `isStreaming` hardcoded false.
- Unused events: turn.step, turn.start, session.compact, agent.spawn, session.end, prompt.suggest; `$.ui.status` fallback for vscode/mobile.
- Dead branches for tools absent in this build (Grep, Glob, LS, MultiEdit, Task) — keep for older builds.

## Prioritized plan
P1 (wave 1): size guard · isSummary · Agent card · Plan card (ExitPlanMode) · Spinner suffix (elapsed · cost · step via turn.step) · Bash prefix stripping (`cd X &&` → cwd chip) · per-turn Changes card · browser-action grouping/card · tsc/typecheck badge · glab MR/pipeline card · language guess for untagged fences · error category styling (rejected/hook/permission vs real failure).
P2 (wave 2): session.compact notice + keep-list instructions · usage burn rate + projected time-to-limit · Bash background/timeout badges · WebFetch card · TodoWrite/Task checklist · JSON tree for JSON output · `$.ui.status` fallback · PromptHint tail · test-run delta ("2 fixed, 1 new failure").
P3: SessionMode badge · LSP/Monitor labels · mermaid journey/kanban/quadrant/packet · LaTeX → Unicode for $$ · HTML tags (br/kbd/sub) · audio chime · session.end report · prompt.suggest after failures · RTL replies · view.agentId.
