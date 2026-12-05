// A run's handoffs as Board recorded them. GET ?run=<run-id>
import { getHookByToken } from 'workflow/api';
import { runReport } from '../../../lib/board.ts';
import { AGENTS, wakeToken } from '../../../lib/agents.ts';
import { authorized } from '../../../lib/auth.ts';

export async function GET(req: Request) {
  const denied = authorized(req); if (denied) return denied;
  const run = new URL(req.url).searchParams.get('run');
  const sleeping: Record<string, string | null> = {};
  for (const a of AGENTS) sleeping[a.id] = (await getHookByToken(wakeToken(a.id)).catch(() => null))?.runId ?? null;
  if (!run) return Response.json({ sleeping });
  return Response.json({ run, sleeping, steps: await runReport(run) });
}
