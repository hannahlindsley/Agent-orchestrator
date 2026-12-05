import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAgent, roleText } from './config.ts';
import { buildPrompt, parseHandoff, runHarness } from './harness.ts';
import type { Store } from './store.ts';
import type { Config, Handoff, Packet, Task, WokenBy } from './types.ts';

export const MAX_STEPS = 10; // loop guard per run

export function newRunId(): string {
  const d = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `${d}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Human-started run: deliver the first packet to an agent's inbox. Whoever is
 *  responsible for that agent (its listener, or the dispatcher) wakes it. */
export function startRun(store: Store, cfg: Config, agent: string, task: Task, when_done: string): string {
  if (!getAgent(cfg, agent)) throw new Error(`"${agent}" is not a defined agent. Defined: ${cfg.agents.map((a) => a.id).join(', ')}`);
  const run_id = newRunId();
  store.log(run_id, 'run_started', { agent, from: 'human' });
  store.deliver({ run_id, step: 1, agent, from: 'human', task, when_done });
  store.log(run_id, 'delivered', { to: agent, step: 1, from: 'human' });
  return run_id;
}

/** Try to wake one waiting agent. Takes a concurrency slot first; if none is
 *  free the packet stays in the inbox (queued). Returns the work promise, or null. */
export function tryWake(store: Store, cfg: Config, agentId: string, wokenBy: WokenBy, queued: Set<string>): Promise<void> | null {
  const names = store.pending(agentId);
  if (!names.length) return null;
  const slot = store.acquireSlot(cfg.max_concurrent);
  if (slot === null) {
    const n = names[0];
    if (!queued.has(n)) {
      queued.add(n);
      const [, run, step] = n.replace('.json', '').split('--');
      store.log(run, 'queued', { agent: agentId, step: Number(step), running: store.runningCount(), max: cfg.max_concurrent });
    }
    return null;
  }
  const claimed = store.claim(agentId, names[0]);
  if (!claimed) { store.releaseSlot(slot); return null; }
  queued.delete(names[0]);
  return runStep(store, cfg, claimed.packet, wokenBy, slot).finally(() => store.done(claimed.path));
}

async function runStep(store: Store, cfg: Config, packet: Packet, wokenBy: WokenBy, slot: number): Promise<void> {
  const { run_id, step, agent: id } = packet;
  const agent = getAgent(cfg, id);
  if (!agent) { store.releaseSlot(slot); store.log(run_id, 'rejected', { step, agent: id, reason: 'not a defined agent' }); store.log(run_id, 'run_failed'); return; }

  const tag = `step-${String(step).padStart(2, '0')}-${id}`;
  const dir = store.runDir(run_id);
  const workdir = join(dir, `${tag}.workdir`); // empty folder: the agent's only surroundings
  mkdirSync(workdir, { recursive: true });
  const others = cfg.agents.filter((a) => a.id !== id);
  const prompt = buildPrompt(packet, roleText(cfg, agent), others);
  writeFileSync(join(dir, `${tag}.packet.json`), JSON.stringify(packet, null, 2));
  writeFileSync(join(dir, `${tag}.prompt.md`), prompt);

  store.log(run_id, 'woken', { step, agent: id, from: packet.from, woken_by: wokenBy, waker_pid: process.pid, slot });
  let res;
  try { res = await runHarness(agent, prompt, workdir); }
  finally { store.releaseSlot(slot); } // agent process has exited: free its slot
  store.log(run_id, 'exited', { step, agent: id, exit_code: res.exitCode, cost_usd: res.cost_usd });
  writeFileSync(join(dir, `${tag}.reply.txt`), res.text);

  if (!res.ok) { store.log(run_id, 'error', { step, agent: id, reason: res.error }); store.log(run_id, 'run_failed'); return; }
  let handoff: Handoff;
  try { handoff = parseHandoff(res.text); }
  catch (e: any) { store.log(run_id, 'error', { step, agent: id, reason: e.message }); store.log(run_id, 'run_failed'); return; }
  writeFileSync(join(dir, `${tag}.handoff.json`), JSON.stringify(handoff, null, 2));
  store.log(run_id, 'finished', { step, agent: id, next: handoff.next === 'finish' ? 'finish' : handoff.next.agent });
  route(store, cfg, packet, handoff);
}

/** The agent chose what happens next; the runtime only checks and carries it out. */
export function route(store: Store, cfg: Config, packet: Packet, handoff: Handoff) {
  const { run_id, step, agent } = packet;
  if (handoff.next === 'finish') { store.log(run_id, 'run_complete', { last_agent: agent, steps: step }); return; }
  const to = handoff.next.agent;
  if (!getAgent(cfg, to)) {
    store.log(run_id, 'rejected', { step, from: agent, to, reason: `"${to}" is not a defined agent` });
    store.log(run_id, 'run_failed');
    return;
  }
  if (step >= MAX_STEPS) { store.log(run_id, 'rejected', { step, from: agent, to, reason: `loop guard: ${MAX_STEPS} steps` }); store.log(run_id, 'run_failed'); return; }
  store.deliver({ run_id, step: step + 1, agent: to, from: agent, task: handoff.next.task, when_done: handoff.next.when_done });
  store.log(run_id, 'handoff', { step, from: agent, to });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sleeping agent: a long-lived process watching one agent's inbox. Each packet
 *  gets a fresh agent process; the listener then goes back to waiting. */
export async function listen(store: Store, cfg: Config, agentId: string, signal: AbortSignal, pollMs = 250) {
  if (!getAgent(cfg, agentId)) throw new Error(`"${agentId}" is not a defined agent`);
  store.registerListener(agentId);
  const queued = new Set<string>();
  try {
    while (!signal.aborted) {
      const work = tryWake(store, cfg, agentId, 'listener', queued);
      if (work) await work; else await sleep(pollMs);
    }
  } finally { store.unregisterListener(agentId); }
}

/** Wakes closed agents: any agent with no live listener gets a fresh process per packet. */
export async function dispatch(store: Store, cfg: Config, signal: AbortSignal, pollMs = 250) {
  const queued = new Set<string>();
  const inflight = new Set<Promise<void>>();
  while (!signal.aborted) {
    for (const a of cfg.agents) {
      if (store.listenerPid(a.id)) continue; // sleeping agents wake themselves
      let w;
      while ((w = tryWake(store, cfg, a.id, 'dispatcher', queued))) {
        const p = w.finally(() => inflight.delete(p));
        inflight.add(p);
      }
    }
    await sleep(pollMs);
  }
  await Promise.allSettled(inflight);
}
