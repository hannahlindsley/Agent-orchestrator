// Kill switch: cancel every running or sleeping workflow run and every open handoff task.
import { getRun } from 'workflow/api';
import { getWorld } from 'workflow/runtime';
import { cancelOpenTasks } from '../../../lib/board.ts';
import { authorized } from '../../../lib/auth.ts';

export async function POST(req: Request) {
  const denied = authorized(req); if (denied) return denied;
  const world = await getWorld();
  const cancelled: string[] = [];
  for (const status of ['pending', 'running'] as const) {
    let cursor: string | undefined;
    do {
      const page: any = await world.runs.list({ status, pagination: { cursor }, resolveData: 'none' } as any);
      for (const r of page.data ?? []) {
        await getRun(r.runId).cancel({ cancelReason: 'kill switch' }).catch(() => {});
        cancelled.push(r.runId);
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  }
  const tasks = await cancelOpenTasks('kill switch');
  return Response.json({ cancelled_runs: cancelled.length, cancelled_tasks: tasks });
}
