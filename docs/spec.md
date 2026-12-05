# Swarm runtime: handoff and workflow spec

Status: draft v0.1. Scope: this repo is the swarm runtime and its handoff logic. Requirements live in their own repo, and code output lives in the product repos.

## 1. Principles

- **Playbooks are data, not code.** A playbook (YAML) declares the agents, the handoff edges, the wake triggers and the approval gates. The runtime reads playbooks and never changes them.
- **Agents can't edit this repo.** This is enforced by GitHub permissions, not prompts (see §6).
- **Schedule only the first agent.** Each agent's finished output triggers the next agent along a declared edge.
- **Every handoff leaves a record.** Each handoff is a task on the coordination board, carrying who sent it, what it contains, why it was sent and a link to the output.
- **Humans approve at gates, not everywhere.** A gate pauses the run durably until Hannah approves or rejects it.

## 2. Components

| Concern | Choice (current leaning) | Fallback |
|---|---|---|
| Coordination / handoffs | Vercel Board: channel per playbook, task per handoff | GitHub Issues |
| Durable execution / waits | Vercel Workflow SDK | Temporal |
| Scheduling | Trigger defined in the playbook, run by the Workflow cron | GitHub Actions cron |
| Agent harness | Claude Code / Codex (headless) | any harness Board supports |
| Requirements | Markdown in a git repo | — |

The runtime is a thin layer: **playbook loader → workflow runner → board adapter → agent invoker**. Each adapter sits behind an interface, so Board and Workflow can be swapped out if security/IT rejects them.

## 3. Playbook format

See `playbooks/schema.md` for the field list and `playbooks/example-weekly-feedback.yaml` for an example.

Core objects:

- **agent**: `id`, `role` (prompt file), `harness`, `inputs` (repo paths / board channels it reads), `outputs` (what it produces and where), `can_write` (repos and paths it may commit to).
- **edge**: `from`, `to`, `on` (`done` | `needs_input` | `rejected`), optional `when` (a simple condition on the output).
- **trigger**: `cron` | `event` (GitHub/Slack/board) | `manual`. Starts the run at the entry agent.
- **gate**: sits on an edge. `approver`, `timeout`, `on_timeout` (`reject` | `escalate`).

## 4. Run lifecycle

```
trigger fires
  → create run (id, playbook version, inputs snapshot)
  → post board task for entry agent
  → agent claims task, works, posts output + status
  → runtime evaluates outgoing edges
      → gate on edge? pause durably, notify approver, wait for event
      → next agent: post board task (handoff record)
  → no outgoing edges → run complete, summary posted
```

Run states: `pending → running → waiting_approval → running → completed | failed | cancelled`.

Handoff record (one per edge traversal): `run_id, from, to, status, summary, artifact_links[], reason, created_at`.

## 5. Failure rules

- Agent errors or times out: retry once, then mark the run `failed` and notify Hannah.
- Loop guard: cap traversals of the same edge per run (default 3).
- An agent may only hand off along edges the playbook declares. Anything else is rejected and logged.

## 6. Permissions (enforced, not prompted)

- **This repo:** agents' bot accounts have no write access. Branch protection is on, with CODEOWNERS = Hannah.
- **Requirements repo:** agents can write. The `decisions/` path is protected by CODEOWNERS = Hannah, and every agent commit needs a reason in the message.
- **Product repos:** agents can open PRs only. They can't push to the default branch.

## 7. Open items

1. Security/IT sign-off on Board, Workflow, the hosting and the data each agent may touch. **Blocks the pilot.**
2. Choose the pilot workflow (2–3 agents, recurring).
3. Hosting: Vercel (natural fit for Board + Workflow) vs. an internal platform.
4. Confirm the current Board / Workflow SDK APIs before writing adapters. Both are new.

## 8. Build plan

1. Playbook schema and validator (works offline, no vendor dependency).
2. Runner that runs a playbook locally with stub agents and an in-memory board, to test handoff logic.
3. Board adapter, then Workflow adapter.
4. Pilot playbook in production, with one gate.
