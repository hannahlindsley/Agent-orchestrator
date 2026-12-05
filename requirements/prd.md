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

### Milestone 0: first handoff (current scope)
Prove one agent can wake another and hand it a task. Everything else waits.

| ID | Requirement |
|---|---|
| M1 | **Create an agent.** An agent is defined by an `id`, a `role` (who it is) and a `harness`. |
| M2 | **Tightly scoped context.** When an agent wakes, it gets one context packet and nothing else: **Who are you?** (role) · **What task are you completing right now?** (instruction, inputs, what "done" looks like) · **What will you do when you're done?** (guidance; the agent makes the call). |
| M3 | **The agent decides the handoff.** When it's done, the agent writes **handoff instructions**: which agent to hand off to, the task, the inputs (including its own output), what "done" looks like and what to do afterwards. In effect, it writes the next agent's context packet. It can also choose to finish instead. |
| M4 | **Handoff instructions are the wake event.** The runtime turns the handoff instructions into a fresh process for the named agent, with that packet only and none of the previous agent's context. The runtime executes the handoff; it doesn't choose it. |
| M5 | **Handoff log.** Each step records the agent, its task, its output, the handoff instructions it wrote and the time. |
| M6 | **Named agents only.** Handoffs may only name agents that Hannah has defined. A handoff to an unknown agent is rejected and logged, and the run stops. Agents can't create agents. |
| M7 | **Concurrency limit.** Hannah sets the maximum number of agents running at once (default 1). If a handoff arrives at the limit, it's queued and starts when a slot frees. A handing-off agent frees its slot when it exits. |
| M8 | **Wake from sleeping or closed.** An agent that is idle (process alive, waiting for work) or closed (process exited) can be woken by a handoff. It wakes with a fresh start: only the new packet, no memory of earlier work. |
| M9 | **Manual start.** One command starts the first agent. "Wake" means starting a new local Claude Code process. |

**Acceptance test.**
- Agent A's task: write three questions about a given topic. When done, hand the questions off to an agent that can answer them.
- Before A starts, B has already run once, so that it exists, and is then either:
  - **Closed:** its process has exited; or
  - **Sleeping:** its process is alive and idle, waiting for work.
- Start A by hand → A writes 3 questions and handoff instructions naming B → the runtime wakes B → B answers all 3 questions and finishes.
- Run the test once for each state (closed and sleeping).
- Pass when, for both states:
  - the log shows both steps, and B was woken by A's handoff, not by a human;
  - B's output has an answer for each of A's 3 questions;
  - B shows no memory of its earlier run (it got only the new packet);
  - with the limit at 1, B starts its task only after A has exited.
- Negative test: a handoff naming an undefined agent is rejected and the run stops.

**Out of scope for M0:** schedules, approval gates, Slack, Board, durability, permissions, budgets, run history UI.

### Milestone 1: always-on, on Vercel (built; local acceptance PASS, Vercel run pending)
Same loop as M0, but running on Vercel, so it works with no laptop or session open.

| ID | Requirement |
|---|---|
| V1 | **Always on.** Runs entirely on Vercel. Works after the session or laptop that started it is closed. |
| V2 | **Handoffs on Board.** A handoff is a Board task assigned to the named agent; the task holds the context packet. The agent claims it (only one holder at a time) and completes it with its output and handoff instructions. |
| V3 | **Waking with Workflow.** Closed agent: a new handoff task starts a workflow run that wakes it. Sleeping agent: a paused workflow is resumed by the handoff. |
| V4 | **Fresh sandbox per wake.** Each wake runs Claude Code in a new Vercel Sandbox with only its packet (no tools, memory or prior session), and the sandbox is discarded afterwards. |
| V5 | **M0 rules carry over.** Three-part packet; the agent decides the next step; named agents only; concurrency limit across everything running on Vercel; fresh start on every wake. |
| V6 | **Durable.** If a function or sandbox crashes mid-run, the run resumes or fails visibly; it is never silently lost. A sleeping agent can stay asleep for hours and still wake. |
| V7 | **Visible from a phone.** Each run's handoffs (who, task, output, status) can be read in Board. |
| V8 | **Manual start.** One command starts Agent A. |
| V9 | **Kill switch.** One command cancels every running or sleeping run. |
| V10 | **Secrets stay in Vercel.** The Anthropic key lives in Vercel settings, never in the repo or on Board. |
| V11 | **Toy data only.** Personal account and the bee-questions task. No work data until security/IT approves. |

**Acceptance test (M1).**
- Same as M0 (A writes 3 questions, hands off, B answers), run once with B closed and once with B sleeping.
- Started by one command, after which the starting machine disconnects. The result still completes.
- In the sleeping case, B has been asleep at least 1 hour before A's handoff wakes it.
- Board shows the full run: A's task, the handoff to B, B's answers, both completed.
- A handoff to an undefined agent is rejected and visible on Board. With the limit at 1, B starts only after A has finished.

**Out of scope for M1:** Slack, schedules, approval gates, memory graph, product repos.

### P0: pilot (after M1)
| ID | Requirement |
|---|---|
| R1 | **Playbooks as files.** A workflow (agents, roles, inputs/outputs, handoff edges, triggers, gates) is one YAML file, editable without code. |
| R2 | **Validation.** A playbook is checked before it runs, with plain-language errors (unknown agent, unreachable step, missing exit). |
| R3 | **Triggers.** Cron, event (GitHub/Slack) and manual. Only the entry agent is scheduled; the rest are woken by handoffs. |
| R4 | **Handoff record.** Each handoff posts a record with sender, recipient, status, summary, links and reason, visible in one place (Board, synced to Slack). |
| R5 | **Approval gates.** A run pauses at a gate, notifies Hannah (the only approver) on Slack and lets them approve or reject (with a comment) from a phone. Timeout leads to reject or escalate. |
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
2. Hosting: Vercel or an internal platform? Depends on security/IT.
