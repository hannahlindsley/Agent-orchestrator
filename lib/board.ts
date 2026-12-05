// Board is the inbox and the record: every handoff is a Board task, kept for one agent.
import { board } from '@vercel/board';
import type { Packet } from '../src/types.ts';

export const CHANNEL = process.env.ORCH_CHANNEL ?? 'orch';

type Team = ReturnType<typeof board>;
let cached: Promise<Team> | undefined;

/** Vercel's board in production (the deployment's OIDC token); a local SQLite board when ORCH_BOARD=local. */
export function team(): Promise<Team> {
  cached ??= (async () => {
    const name = process.env.ORCH_BOARD_NAME || undefined;
    if (process.env.ORCH_BOARD === 'local') {
      const { local } = await import('@vercel/board/backend-local');
      return board({ backend: local({ dir: process.env.ORCH_BOARD_DIR ?? '.board' }), name });
    }
    return board({ name });
  })();
  return cached;
}

const PACKET_FENCE = /```json orch-packet\n([\s\S]*?)\n```/;

/** The task text: readable on a phone, with the full packet in a fenced block. */
function taskText(p: Packet): string {
  const head = `**${p.from} → ${p.agent}** · run \`${p.run_id}\` · step ${p.step}`;
  return `${head}\n\n${p.task.instruction}\n\n\`\`\`json orch-packet\n${JSON.stringify(p, null, 2)}\n\`\`\``;
}

let principal: Promise<string> | undefined;
/** Who may claim an agent's task: `<this deployment's principal>+<agent id>`.
 *  The local board names profiles differently (`board:client:<id>`), so there tasks aren't reserved. */
async function agentActor(agentId: string): Promise<string | undefined> {
  if (process.env.ORCH_BOARD === 'local') return undefined;
  principal ??= team().then((t) => t.me()).then((m) => m.principal);
  return `${await principal}+${agentId}`;
}

export async function createHandoffTask(p: Packet): Promise<string> {
  const t = await team();
  const { task } = await t.tasks.create(CHANNEL, {
    text: taskText(p),
    labels: { run: p.run_id, step: String(p.step), agent: p.agent, from: p.from },
    for: await agentActor(p.agent), // only this agent can claim it
    id: `${p.run_id}-${p.step}`, // idempotent: a retried delivery doesn't make a second task
  });
  return task.id;
}

export function packetFromText(text: string): Packet {
  const m = PACKET_FENCE.exec(text);
  if (!m) throw new Error('task has no orch-packet block');
  return JSON.parse(m[1]);
}

/** Note on a task's thread, plus a machine-readable event line for status checks. */
export async function note(taskId: string, text: string, event?: Record<string, unknown>) {
  const t = await team();
  const body = event ? `${text}\n\n\`orch:event ${JSON.stringify({ ts: Date.now(), ...event })}\`` : text;
  await t.reply(taskId, body.slice(0, 10_000));
}

export async function claimedCount(): Promise<number> {
  const t = await team();
  const { tasks } = await t.tasks.list({ channel: CHANNEL, state: 'claimed', limit: 100 });
  return tasks.length;
}

const EVENT = /`orch:event (\{.*\})`/;

/** Everything Board knows about one run: its tasks in step order, with states and events. */
export async function runReport(runId: string) {
  const t = await team();
  const { tasks } = await t.tasks.list({ channel: CHANNEL, label: { run: runId }, state: 'all', limit: 100 });
  const out = [];
  for (const s of tasks) {
    const th = await t.thread(s.message.id);
    const labels = (th.message.labels ?? {}) as Record<string, string>;
    const events = th.replies
      .map((r) => EVENT.exec(r.text ?? '')?.[1])
      .filter(Boolean)
      .map((j) => JSON.parse(j!));
    out.push({
      task_id: s.message.id,
      step: Number(labels.step),
      agent: labels.agent,
      from: labels.from,
      state: th.message.task?.state,
      events,
    });
  }
  return out.sort((a, b) => a.step - b.step);
}

/** Kill switch helper: cancel every unfinished task in the channel. */
export async function cancelOpenTasks(reason: string): Promise<number> {
  const t = await team();
  let n = 0;
  for (const state of ['ready', 'waiting', 'claimed', 'blocked'] as const) {
    const { tasks } = await t.tasks.list({ channel: CHANNEL, state, limit: 100 });
    for (const s of tasks) { try { await t.tasks.cancel(s.message.id, reason); n++; } catch { /* already settled */ } }
  }
  return n;
}

/** A runtime error outside the agent (e.g. a claim that failed): make it visible on the task. */
export async function markBroken(taskId: string, reason: string) {
  const t = await team();
  await note(taskId, `⚠ runtime error: ${reason}`.slice(0, 2000), { event: 'runtime_error', reason: reason.slice(0, 500) }).catch(() => {});
  await t.tasks.cancel(taskId, `runtime error: ${reason}`.slice(0, 900)).catch(() => {});
}
