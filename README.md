# agent-orchestration

Swarm runtime and handoff logic. Playbooks declare the agents, the handoff edges, the wake triggers and the approval gates, and the runtime runs them.

- Requirements: [requirements/prd.md](requirements/prd.md) · [decisions](requirements/decisions.md)
- Spec: [docs/spec.md](docs/spec.md)
- Playbook format: [playbooks/schema.md](playbooks/schema.md)
- Example: [playbooks/example-weekly-feedback.yaml](playbooks/example-weekly-feedback.yaml)

Agents never write to this repo. Requirements and product code live in their own repos.
