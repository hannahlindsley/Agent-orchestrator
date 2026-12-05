# Decisions

Only Hannah edits this file. Agents may propose a change in a PR or a comment, but never commit one.

| # | Date | Decision | Why |
|---|---|---|---|
| D1 | 2026-12-05 | Keep three layers separate: runtime + handoff logic / requirements / product code. | Agents can update context without being able to change their own controls. |
| D2 | 2026-12-05 | Enforce permissions with repo access, not prompts. | Prompts can be ignored; permissions can't. |
| D3 | 2026-12-05 | Agents update requirements with a reason in each commit; product code changes go through PRs only. | Changes stay traceable and reviewable. |
| D4 | 2026-12-05 | The platform is its own product and repo; other repos consume it. | It can be reused across products. |
| D5 | 2026-12-05 | Leaning: Board (coordination) + Vercel Workflow (durability/scheduling) + git (requirements, code). Behind adapters. | Harness-agnostic and durable. Adapters allow a swap if security/IT says no. |
| D6 | 2026-12-05 | Schedule only the entry agent; handoffs wake the rest. | One schedule per playbook to manage. |
| D7 | 2026-12-05 | Start with markdown requirements in git; add a memory graph only if needed. | Simplest thing that works. |
| D8 | 2026-12-05 | This repo is public. | Hannah's call; no work data lives here. |
| D9 | 2026-12-05 | Approvals happen in Slack. Hannah is the only approver. | Simplest; she works from her phone. |
| D10 | 2026-12-05 | Scope down to Milestone 0: one agent wakes another and hands off a task, which the second agent completes. | Prove the core loop before adding more. |
| D11 | 2026-12-05 | Each agent gets only a three-part context packet: who it is, its current task, what to do when done. | Tight context keeps agents focused and predictable. |
| D12 | 2026-12-05 | The agent decides what happens when it's done, and writes the handoff instructions itself. | Agents adapt to what they found; the runtime stays simple. |
| D13 | 2026-12-05 | Handoff instructions are the event that starts the next agent's process. | One mechanism for waking and passing context. |
| D14 | 2026-12-05 | M0 test: A writes 3 questions about a topic, B answers them. Wake = new local Claude Code process. | Easy to verify; no hosting needed. |
| D15 | 2026-12-05 | Agents may hand off only to agents Hannah has defined. | Hannah controls which agents exist. |
| D16 | 2026-12-05 | Hannah sets a cap on agents running at once; extra handoffs queue. | Control over load and cost. |
| D17 | 2026-12-05 | M0 must prove that a sleeping or closed agent can be woken by another agent's handoff. | The real goal is waking agents that aren't running. |
| D18 | 2026-12-05 | A woken agent always starts fresh, with only the new packet. | Keeps context tightly scoped. |
| D19 | 2026-12-05 | Hannah connects the repo to Vercel herself; Claude never holds a Vercel token. Pushes to `main` deploy automatically. | Hannah keeps control of the account. |
| D20 | 2026-12-05 | Agents on Vercel reach Claude through Vercel AI Gateway; Hannah adds the key in Vercel settings. No Anthropic API key in the repo or in chat. | Billing and secrets stay in Vercel. |
