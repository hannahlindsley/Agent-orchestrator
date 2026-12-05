// Steps: ordinary Node code, run outside the workflow sandbox. Their results are
// saved, so a crash replays the workflow without redoing finished steps.
// Imports happen inside each step so the workflow bundle never loads Node-only modules.
import type { Packet } from '../src/types.ts';

export type WokenBy = 'listener' | 'new-run';

/** How many agents are running right now (claimed tasks on Board). */
export async function runningCount(): Promise<number> {
  'use step';
  const { claimedCount } = await import('../lib/board.ts');
  return claimedCount();
}

export interface StepResult { next?: { agent: string; taskId: string }; outcome: 'handed-off' | 'finished' | 'rejected' | 'failed'; reason?: string }

/** Claim the task, run the agent fresh, settle the task, and create the next task if the agent handed off. */
export async function runAgentTask(taskId: string, agentId: string, wokenBy: WokenBy, wakerRunId: string): Promise<StepResult> {
  'use step';
  const { team, note, packetFromText, createHandoffTask } = await import('../lib/board.ts');
  const { getAgent, AGENTS, MAX_STEPS } = await import('../lib/agents.ts');
  const { buildPrompt, parseHandoff } = await import('../src/core.ts');
  const { runAgentProcess } = await import('../lib/runner.ts');

  const t = await team();
  const agent = getAgent(agentId);
  if (!agent) throw new Error(`"${agentId}" is not a defined agent`);
  const claim = await t.as(agentId).tasks.claim(taskId, { lease: 300 });
  const renew = setInterval(() => { claim.renew(300).catch(() => {}); }, 120_000);
  try {
    const packet: Packet = packetFromText(claim.task.text ?? '');
    const prompt = buildPrompt(packet, agent.role_text, AGENTS.filter((a) => a.id !== agentId));
    await note(taskId, `▶ **${agentId}** woke (${wokenBy === 'listener' ? 'sleeping listener' : 'new run'} \`${wakerRunId}\`), fresh start`,
      { event: 'woken', agent: agentId, step: packet.step, from: packet.from, woken_by: wokenBy, waker_run: wakerRunId });

    const res = await runAgentProcess(prompt, agent.timeout_s);
    await note(taskId, `■ **${agentId}** exited (${res.where})`, { event: 'exited', agent: agentId, step: packet.step, ok: res.ok, cost_usd: res.cost_usd });
    if (!res.ok) { await claim.fail(`agent error: ${res.error}`.slice(0, 900)); return { outcome: 'failed', reason: res.error }; }

    let handoff;
    try { handoff = parseHandoff(res.text); }
    catch (e: any) { await note(taskId, `Reply was not valid handoff JSON:\n\n${res.text.slice(0, 4000)}`); await claim.fail(`bad handoff: ${e.message}`.slice(0, 900)); return { outcome: 'failed', reason: e.message }; }

    await note(taskId, `**Output**\n\n\`\`\`json\n${JSON.stringify(handoff.output, null, 2).slice(0, 8000)}\n\`\`\``,
      { event: 'output', agent: agentId, step: packet.step, output: handoff.output });

    if (handoff.next === 'finish') {
      await note(taskId, '✅ Run complete.', { event: 'run_complete', agent: agentId, step: packet.step });
      await claim.complete('finished the run');
      return { outcome: 'finished' };
    }
    const to = handoff.next.agent;
    if (!getAgent(to)) {
      const reason = `handoff rejected: "${to}" is not a defined agent`;
      await note(taskId, `⛔ ${reason}`, { event: 'rejected', agent: agentId, step: packet.step, to });
      await claim.fail(reason);
      return { outcome: 'rejected', reason };
    }
    if (packet.step >= MAX_STEPS) { await claim.fail(`loop guard: ${MAX_STEPS} steps`); return { outcome: 'rejected', reason: 'loop guard' }; }

    const next: Packet = { run_id: packet.run_id, step: packet.step + 1, agent: to, from: agentId, task: handoff.next.task, when_done: handoff.next.when_done };
    const nextTaskId = await createHandoffTask(next);
    await note(taskId, `➡ handed off to **${to}**`, { event: 'handoff', agent: agentId, step: packet.step, to, next_task: nextTaskId });
    await claim.complete(`handed off to ${to}`);
    return { outcome: 'handed-off', next: { agent: to, taskId: nextTaskId } };
  } catch (e) {
    await claim.release().catch(() => {});
    throw e;
  } finally {
    clearInterval(renew);
  }
}
runAgentTask.maxRetries = 0; // an agent run is not safely repeatable: fail visibly instead

/** Handoff instructions are the wake event: resume the agent's sleeping listener, or start a new run for it. */
export async function wake(agentId: string, taskId: string): Promise<{ woke: WokenBy; runId?: string }> {
  'use step';
  const { resumeHook, start } = await import('workflow/api');
  const { HookNotFoundError } = await import('workflow/errors');
  const { wakeToken } = await import('../lib/agents.ts');
  try {
    await resumeHook(wakeToken(agentId), { taskId });
    return { woke: 'listener' };
  } catch (e) {
    if (!(e instanceof HookNotFoundError)) throw e;
    const { closedAgent } = await import('./agents.ts');
    const run = await start(closedAgent, [taskId, agentId]);
    return { woke: 'new-run', runId: run.runId };
  }
}

export async function markBroken(taskId: string, reason: string): Promise<void> {
  'use step';
  const b = await import('../lib/board.ts');
  await b.markBroken(taskId, reason);
}

export async function announceSleeping(agentId: string, runId: string): Promise<void> {
  'use step';
  console.log(`[orch] ${agentId} is sleeping (listener ${runId})`);
}
