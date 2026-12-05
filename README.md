# agent-orchestrator

A runtime that lets an agent wake another agent and hand it a tightly scoped task.

- Requirements: [requirements/prd.md](requirements/prd.md) · [decisions](requirements/decisions.md)
- Spec (Milestone 0): [docs/spec.md](docs/spec.md)
- Results: [M0 local](docs/results/m0-acceptance-2026-12-05.md) **PASS** · [M1 local](docs/results/m1-local-2026-12-05.md) **PASS** · M1 on Vercel: pending setup
- Vercel setup: [docs/vercel-setup.md](docs/vercel-setup.md)

Agents never write to this repo.

## How it works

- `agents.yaml` lists the agents that exist and `max_concurrent`. Only Hannah edits it.
- Each agent wakes with one context packet: **who you are**, **your task right now**, **what to do when done**.
- When done, the agent writes handoff instructions (next agent + task, or finish). Those instructions are the wake event.
- Handoffs to undefined agents are rejected. Extra handoffs wait when `max_concurrent` agents are running.

### On Vercel (Milestone 1)
- **Board** is the inbox and the record: each handoff is a task in channel `orch`, reserved for the named agent, with the packet inside. Each step's wake, exit, output and handoff are replies on that task.
- **Workflow** does the waking. A **closed** agent is started as a new workflow run. A **sleeping** agent is a paused workflow (no compute) that the handoff resumes; afterwards it goes back to sleep.
- **Sandbox**: every wake runs Claude Code in a fresh Vercel Sandbox with no tools, settings or memory, through AI Gateway. The gateway credential is added by the sandbox's network policy and never enters the sandbox.
- If anything breaks outside the agent, the error is written on the Board task and the task is cancelled: nothing fails silently.

| Endpoint | What it does |
|---|---|
| `POST /api/start` `{agent, task, when_done?, done_when?}` | Start a run by handing an agent its first task |
| `POST /api/listen` `{agent}` | Put an agent to sleep, ready to wake on a handoff |
| `GET /api/status?run=<id>` | A run's steps as Board recorded them, plus which agents are sleeping |
| `POST /api/kill` | Kill switch: cancel every run, sleeping agent and open task |

All need `Authorization: Bearer <ORCH_ADMIN_KEY>` (or `?key=`). From a terminal: `node scripts/remote.ts start|listen|status|kill`.

### Locally (Milestone 0)
`node src/cli.ts dispatch | listen <agent> | start <agent> --task "..." | status <run>`: inbox folders, local processes.

## Develop and test

```sh
npm install
ORCH_BOARD=local ORCH_RUNNER=local PORT=3456 npm run dev     # whole app locally: local Board, local Claude Code
ORCH_URL=http://localhost:3456 npm run accept:vercel          # M1 acceptance against it
npm test                                                     # fast logic tests (no Claude)
npm run accept                                               # M0 acceptance (local runtime)
```

Against the deployment: `ORCH_URL=https://<app>.vercel.app npm run accept:vercel -- --sleep-minutes 60`.
