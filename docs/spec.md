# Technical spec: Milestone 0 (first handoff)

Implements [requirements/prd.md](../requirements/prd.md) M1–M8. Later milestones (schedules, gates, Slack, Board, durability) are out of scope here.

## Pieces

| File | What it is | Who edits |
|---|---|---|
| `agents.yaml` | Defined agents and the concurrency limit | Hannah only |
| `roles/<id>.md` | Each agent's "who are you" | Hannah only |
| `runs/<run-id>/` | Packets, outputs, handoffs and the log for one run | Runtime only |
| runtime | Starts agents, validates handoffs, enforces the limit, logs | Hannah / build agents with review |

## agents.yaml

```yaml
max_concurrent: 1
agents:
  - id: question-writer
    role: roles/question-writer.md
    harness: claude-code
  - id: answerer
    role: roles/answerer.md
    harness: claude-code
```

## Context packet (what an agent receives, and nothing else)

```yaml
run_id: 2026-12-05-001
step: 1
who_you_are: <contents of roles/<id>.md>
task:
  instruction: Write three questions about <topic>.
  inputs: {}            # e.g. previous agent's output
  done_when: Exactly 3 distinct questions.
when_done: Hand the questions to an agent that can answer them. You choose.
available_agents:      # ids + one-line descriptions, so it can choose
  - answerer: Answers questions concisely.
```

## Handoff instructions (what an agent writes when done)

```yaml
output: <the agent's work>
next:                    # or `next: finish`
  agent: answerer        # must be in agents.yaml
  task:
    instruction: Answer each question.
    inputs: { questions: [...] }
    done_when: One answer per question.
  when_done: Finish.
```

The agent writes this to a known file in its run folder, then exits.

## Runtime loop

```
start(agent, task) → write packet → launch process
on process exit:
  read handoff file
  missing/invalid           → log error, stop run
  next = finish             → log, run complete
  next.agent not defined    → log rejection, stop run
  else                      → build new packet from `next`, enqueue
queue: launch when running < max_concurrent
```

A fresh process gets only its packet: no shared session and no previous transcript.

## Waking (M8)

Every agent has an **inbox**: `inbox/<agent-id>/`. A handoff is delivered by writing a packet file there. How the agent wakes depends on its state:

- **Closed:** no process is running for that agent. The runtime sees the new packet and starts a fresh Claude Code process with it.
- **Sleeping:** a small listener process for that agent is alive and watching its inbox. When a packet lands, the listener starts a fresh Claude Code process with only that packet, then goes back to waiting.

Either way the agent starts fresh. A packet waiting in the inbox counts toward the queue, and the concurrency limit applies to running Claude Code processes.

## Log

`runs/<run-id>/log.jsonl`, one line per event: `started`, `finished`, `handoff`, `rejected`, `error`, `queued`, `complete`. Each line has a timestamp, agent, step and a pointer to the files.

## Acceptance test

0. Make B exist first: run `answerer` once on a throwaway task. Then either let it exit (closed) or leave its listener running (sleeping). Run steps 1–4 once for each state.
1. `start question-writer "Write three questions about <topic>"`.
2. Expect: log shows question-writer finished → handoff to answerer → answerer started after question-writer exited → answerer finished → complete.
3. Check: answerer's output has 3 answers matching the 3 questions, and it doesn't mention the throwaway task.
4. Negative test: a handoff to `unknown-agent` is rejected and the run stops.
