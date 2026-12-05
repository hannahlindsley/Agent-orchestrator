# Playbook schema (v0)

```yaml
name: string            # unique, kebab-case
version: int            # bump on any change; runs record the version
description: string
board_channel: string   # where handoff tasks are posted

trigger:
  type: cron | event | manual
  cron: "0 14 * * 1"    # if type=cron (UTC)
  event: string         # if type=event, e.g. github.pr.merged
  entry: agent-id       # first agent to wake

agents:
  - id: string
    role: path          # prompt file in the requirements repo
    harness: claude-code | codex
    inputs: [string]    # repo paths or board channels it reads
    outputs: [string]   # what it produces / where
    can_write: [string] # repo:path globs; empty = read-only
    timeout: duration   # default 30m

edges:
  - from: agent-id
    to: agent-id | end
    on: done | needs_input | rejected
    when: string        # optional condition on the output
    gate:               # optional human approval
      approver: string
      timeout: duration
      on_timeout: reject | escalate

limits:
  max_edge_repeats: 3
```

Validation rules:
- `trigger.entry` and every edge endpoint must be a declared agent (or `end`).
- Every agent must be reachable from `entry`.
- Every agent needs at least one outgoing `done` edge.
- An agent can't list the runtime repo in `can_write`.
