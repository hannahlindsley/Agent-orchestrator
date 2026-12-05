// Start a run: hand the first task to an agent. Body: { agent, task, done_when?, when_done?, inputs? }
import { resumeHook, start } from 'workflow/api';
import { HookNotFoundError } from 'workflow/errors';
import { closedAgent } from '../../../workflows/agents.ts';
import { getAgent, AGENTS, wakeToken } from '../../../lib/agents.ts';
import { createHandoffTask } from '../../../lib/board.ts';
import { authorized } from '../../../lib/auth.ts';
import { newRunId } from '../../../src/runtime-ids.ts';

export async function POST(req: Request) {
  const denied = authorized(req); if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (!b.agent || !b.task) return Response.json({ error: 'need "agent" and "task"' }, { status: 400 });
  if (!getAgent(b.agent)) return Response.json({ error: `"${b.agent}" is not a defined agent`, defined: AGENTS.map((a) => a.id) }, { status: 400 });

  const run_id = newRunId();
  const taskId = await createHandoffTask({
    run_id, step: 1, agent: b.agent, from: 'human',
    task: { instruction: b.task, done_when: b.done_when, inputs: b.inputs },
    when_done: b.when_done ?? 'Decide whether to finish or hand off.',
  });
  // Wake the first agent: its sleeping listener if it has one, otherwise a new run.
  let woke: string, workflow_run: string | undefined;
  try { await resumeHook(wakeToken(b.agent), { taskId }); woke = 'listener'; }
  catch (e) {
    if (!(e instanceof HookNotFoundError)) throw e;
    workflow_run = (await start(closedAgent, [taskId, b.agent])).runId; woke = 'new-run';
  }
  return Response.json({ run_id, task_id: taskId, woke, workflow_run });
}
