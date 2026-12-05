import config from '../src/generated/agents.json' with { type: 'json' };

export interface AgentEntry {
  id: string;
  description: string;
  harness: string;
  timeout_s: number;
  role_text: string;
}

export const MAX_CONCURRENT: number = config.max_concurrent;
export const AGENTS: AgentEntry[] = config.agents;
export const MAX_STEPS = 10; // loop guard per run

export function getAgent(id: string): AgentEntry | undefined {
  return AGENTS.find((a) => a.id === id);
}

/** Deterministic hook token for an agent's sleeping listener. */
export function wakeToken(agentId: string): string {
  return `orch:agent:${agentId}`;
}
