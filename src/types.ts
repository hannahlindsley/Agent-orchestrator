export type HarnessKind = 'claude-code' | 'stub';

export interface AgentDef {
  id: string;
  description: string;
  role: string; // path to role file, relative to agents.yaml
  harness: HarnessKind;
  timeout_s?: number;
  /** stub harness only: the reply the fake agent prints, and how long it "works" */
  stub_reply?: unknown;
  stub_delay_ms?: number;
}

export interface Config {
  max_concurrent: number;
  agents: AgentDef[];
  dir: string; // directory containing agents.yaml
}

export interface Task {
  instruction: string;
  inputs?: unknown;
  done_when?: string;
}

/** What gets delivered to an agent's inbox. The runtime adds who_you_are and
 *  the list of available agents at wake time, so a sender can't change them. */
export interface Packet {
  run_id: string;
  step: number;
  agent: string;
  from: string; // 'human' or the sending agent's id
  task: Task;
  when_done: string;
}

export interface NextAgent {
  agent: string;
  task: Task;
  when_done: string;
}

/** What an agent writes when it's done. */
export interface Handoff {
  output: unknown;
  next: 'finish' | NextAgent;
}

export type WokenBy = 'listener' | 'dispatcher';
