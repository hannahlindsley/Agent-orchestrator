// Workflows: durable, replayable orchestration. No Node APIs here, only steps, sleep and hooks.
import { createHook, getWorkflowMetadata, sleep } from 'workflow';
import { announceSleeping, markBroken, runAgentTask, runningCount, wake, type WokenBy } from './steps.ts';
import { MAX_CONCURRENT, wakeToken } from '../lib/agents.ts';

/** A closed agent: started fresh by a handoff, does one task, then the run ends. */
export async function closedAgent(taskId: string, agentId: string) {
  'use workflow';
  return handle(taskId, agentId, 'new-run', getWorkflowMetadata().workflowRunId);
}

/** A sleeping agent: waits (using no compute) until a handoff resumes it.
 *  Each task still gets a fresh agent process; then it goes back to sleep. */
export async function sleepingAgent(agentId: string) {
  'use workflow';
  const runId = getWorkflowMetadata().workflowRunId;
  const hook = createHook<{ taskId: string }>({ token: wakeToken(agentId) });
  await announceSleeping(agentId, runId);
  for await (const { taskId } of hook) {
    await handle(taskId, agentId, 'listener', runId);
    await announceSleeping(agentId, runId);
  }
}

async function handle(taskId: string, agentId: string, wokenBy: WokenBy, runId: string) {
  // Concurrency limit: wait for a free slot (checked again every 10 seconds).
  while ((await runningCount()) >= MAX_CONCURRENT) await sleep('10s');
  try {
    const result = await runAgentTask(taskId, agentId, wokenBy, runId);
    if (result.next) await wake(result.next.agent, result.next.taskId);
    return result;
  } catch (e: any) {
    // Never fail silently: put the error on the task in Board. A sleeping agent keeps listening.
    await markBroken(taskId, String(e?.message ?? e));
    return { outcome: 'failed' as const, reason: String(e?.message ?? e) };
  }
}
