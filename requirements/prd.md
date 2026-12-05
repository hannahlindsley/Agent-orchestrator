# PRD: Agent swarm platform

Status: draft v0.1 · Owner: Hannah · Decisions: [decisions.md](decisions.md)

## Problem
A PM wants to run recurring, multi-agent work (research, synthesis, requirement updates, code changes through PRs) without depending on engineering. Today that means hand-run chats, no record of who did what, and no reliable way to wake agents or pause for approval.

## Users
- **Primary:** Hannah, the operator. Writes playbooks, approves gates, reads results, often on a phone.
- **Later:** other PMs who reuse playbooks.
- **Not users:** the agents. They are workers with bounded permissions.

## Goals
1. Define a multi-agent workflow without writing code.
2. Agents wake, hand off and finish without a person watching.
3. Every handoff and change can be traced: who, what, when, why.
4. Humans decide at explicit gates, and nowhere else.
5. Agents can't change the system that controls them.

## Non-goals
- Building an agent harness (we use Claude Code, Codex, etc.).
- A general chat UI, or replacing Jira, Slack or GitHub.
- A visual workflow editor (for now).

## Requirements

### P0: pilot
| ID | Requirement |
|---|---|
| R1 | **Playbooks as files.** A workflow (agents, roles, inputs/outputs, handoff edges, triggers, gates) is one YAML file, editable without code. |
| R2 | **Validation.** A playbook is checked before it runs, with plain-language errors (unknown agent, unreachable step, missing exit). |
| R3 | **Triggers.** Cron, event (GitHub/Slack) and manual. Only the entry agent is scheduled; the rest are woken by handoffs. |
| R4 | **Handoff record.** Each handoff posts a record with sender, recipient, status, summary, links and reason, visible in one place (Board, synced to Slack). |
| R5 | **Approval gates.** A run pauses at a gate, notifies the approver on Slack and lets them approve or reject (with a comment) from a phone. Timeout leads to reject or escalate. |
| R6 | **Durability.** Runs survive crashes and redeploys. A gate can wait for weeks. |
| R7 | **Enforced permissions.** Agents have no write access to the runtime repo. They write requirements only with a commit reason, never `decisions.md`, and touch product code only through PRs. Enforced through GitHub, not prompts. |
| R8 | **Failure handling.** Retry once, then fail and notify. A loop guard limits repeat handoffs. Handoffs along undeclared edges are rejected. |
| R9 | **Run history.** List runs with their status, handoff log, duration and cost. |
| R10 | **Dry run.** Run a playbook locally with stub agents to test the handoff logic before it goes live. |
| R11 | **Kill switch.** Pause one run, one playbook or everything. |

### P1: after the pilot
| ID | Requirement |
|---|---|
| R12 | **Budgets.** Per-run and per-month spend caps, with a warning at 80% and a hard stop at 100%. |
| R13 | **Product repo config.** Each product repo has an `agents.yaml` naming its playbooks and agents, plus a `requirements/` folder. |
| R14 | **Mixed harnesses.** Agents within one playbook can use different harnesses (e.g. Claude Code writes, Codex reviews). |
| R15 | **Weekly digest.** A summary of runs, approvals, failures and spend. |

### P2: only if needed
| ID | Requirement |
|---|---|
| R16 | Shared memory graph (e.g. Graphiti), if agents contradict each other or lose context. |
| R17 | Other PMs can use it: per-user playbooks and approvers. |

## Success metrics (pilot)
- The pilot playbook runs 4 consecutive weeks with ≤1 manual intervention per run.
- A new playbook goes from idea to first run in under 30 minutes, without engineering.
- Zero writes outside an agent's declared permissions.
- Approval turnaround: median under 4 hours, done from a phone.

## Constraints
- Security/IT must approve tools, hosting and each data source **before any work data is connected**.
- Hosting must be always on (not a laptop).
- Each agent declares the data it reads, and nothing undeclared is accessible.

## Open questions
1. Pilot workflow: which recurring job?
2. Approvals: are Slack buttons enough, or do approvals also need GitHub?
3. Hosting: Vercel or an internal platform? Depends on security/IT.
4. Who besides Hannah may approve gates?
