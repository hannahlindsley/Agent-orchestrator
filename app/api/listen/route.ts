// Put an agent to sleep: a paused workflow that a handoff resumes. Body: { agent }
import { getHookByToken, start } from 'workflow/api';
import { sleepingAgent } from '../../../workflows/agents.ts';
import { getAgent, wakeToken } from '../../../lib/agents.ts';
import { authorized } from '../../../lib/auth.ts';

export async function POST(req: Request) {
  const denied = authorized(req); if (denied) return denied;
  const { agent } = await req.json().catch(() => ({}));
  if (!getAgent(agent)) return Response.json({ error: `"${agent}" is not a defined agent` }, { status: 400 });
  const existing = await getHookByToken(wakeToken(agent)).catch(() => null);
  if (existing) return Response.json({ agent, sleeping: true, already: true, workflow_run: existing.runId });
  const run = await start(sleepingAgent, [agent]);
  return Response.json({ agent, sleeping: true, workflow_run: run.runId });
}
