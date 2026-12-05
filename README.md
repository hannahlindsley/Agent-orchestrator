# agent-orchestrator

A runtime that lets an agent wake another agent and hand it a tightly scoped task.

- Requirements: [requirements/prd.md](requirements/prd.md) · [decisions](requirements/decisions.md)
- Technical spec (Milestone 0): [docs/spec.md](docs/spec.md)
- Latest acceptance result: [docs/results/m0-acceptance-2026-12-05.md](docs/results/m0-acceptance-2026-12-05.md): **PASS**, closed and sleeping

Agents never write to this repo.

## How it works

- `agents.yaml` lists the agents that exist and `max_concurrent`. Only Hannah edits it.
- Each agent wakes with one context packet: **who you are**, **your task right now**, **what to do when done**.
- When done, the agent writes handoff instructions (next agent + task, or finish). Those instructions are the wake event: the runtime drops a packet in the next agent's inbox.
- **Closed** agents (no process) are started by the dispatcher. **Sleeping** agents (an idle listener) wake themselves. Either way the agent is a fresh Claude Code process with no tools, settings, memory or prior session.
- Handoffs to undefined agents are rejected. Extra handoffs wait when `max_concurrent` agents are running.
- Every event is logged to `state/runs/<run-id>/log.jsonl`, alongside each step's packet, prompt, reply and handoff.

## Use

Requires Node 22.18+ and Claude Code (`claude`) signed in.

```sh
npm install
node src/cli.ts dispatch &                    # wakes closed agents
node src/cli.ts listen answerer &             # optional: keep answerer sleeping
node src/cli.ts start question-writer \
  --task "Write three questions about bees. Output a JSON array." \
  --when-done "Hand the questions to an agent that can answer them."
node src/cli.ts status <run-id>
```

## Test

```sh
npm test          # fast handoff-logic tests with stub agents (no Claude calls)
npm run accept    # Milestone 0 acceptance with real Claude Code agents (~$0.10)
```
