import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parse } from 'yaml';
import type { AgentDef, Config } from './types.ts';

const ID = /^[a-z][a-z0-9-]*$/;

export function loadConfig(path: string): Config {
  const abs = resolve(path);
  const raw = parse(readFileSync(abs, 'utf8')) ?? {};
  const errors: string[] = [];

  const max = raw.max_concurrent ?? 1;
  if (!Number.isInteger(max) || max < 1) errors.push('max_concurrent must be a whole number of 1 or more');

  const agents: AgentDef[] = Array.isArray(raw.agents) ? raw.agents : [];
  if (agents.length === 0) errors.push('define at least one agent under "agents"');
  const seen = new Set<string>();
  for (const [i, a] of agents.entries()) {
    const where = `agent #${i + 1}${a?.id ? ` (${a.id})` : ''}`;
    if (!a?.id || !ID.test(a.id)) errors.push(`${where}: id must be lowercase letters, digits and dashes`);
    else if (seen.has(a.id)) errors.push(`${where}: id is used twice`);
    else seen.add(a.id);
    if (!a?.description) errors.push(`${where}: needs a one-line description`);
    if (!a?.role) errors.push(`${where}: needs a role file`);
    if (a?.harness !== 'claude-code' && a?.harness !== 'stub') errors.push(`${where}: harness must be claude-code or stub`);
  }
  if (errors.length) throw new Error(`agents.yaml has problems:\n- ${errors.join('\n- ')}`);

  return { max_concurrent: max, agents, dir: dirname(abs) };
}

export function getAgent(cfg: Config, id: string): AgentDef | undefined {
  return cfg.agents.find((a) => a.id === id);
}

export function roleText(cfg: Config, agent: AgentDef): string {
  return readFileSync(resolve(cfg.dir, agent.role), 'utf8').trim();
}
