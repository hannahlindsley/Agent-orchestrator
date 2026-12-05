// Control the deployed app from a terminal.
//   export ORCH_URL=https://<your-app>.vercel.app ORCH_ADMIN_KEY=<your key>
//   node scripts/remote.ts start question-writer --task "..." [--when-done "..."] [--done-when "..."]
//   node scripts/remote.ts listen answerer        # put an agent to sleep (wakes on handoff)
//   node scripts/remote.ts status [run-id]
//   node scripts/remote.ts kill                   # cancel everything
import { parseArgs } from 'node:util';

const { values: o, positionals: [cmd, arg] } = parseArgs({
  allowPositionals: true,
  options: { task: { type: 'string' }, 'when-done': { type: 'string' }, 'done-when': { type: 'string' } },
});
const URL_ = process.env.ORCH_URL?.replace(/\/$/, '');
if (!URL_) { console.error('Set ORCH_URL to your deployment, e.g. https://agent-orchestrator.vercel.app'); process.exit(1); }

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(URL_ + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.ORCH_ADMIN_KEY ?? ''}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  try { console.log(JSON.stringify(JSON.parse(text), null, 2)); } catch { console.log(r.status, text.slice(0, 500)); }
  if (!r.ok) process.exit(1);
}

switch (cmd) {
  case 'start':
    if (!arg || !o.task) { console.error('usage: start <agent> --task "..."'); process.exit(1); }
    await call('POST', '/api/start', { agent: arg, task: o.task, when_done: o['when-done'], done_when: o['done-when'] });
    break;
  case 'listen': await call('POST', '/api/listen', { agent: arg }); break;
  case 'status': await call('GET', `/api/status${arg ? `?run=${arg}` : ''}`); break;
  case 'kill': await call('POST', '/api/kill'); break;
  default: console.log('commands: start <agent> --task "...", listen <agent>, status [run-id], kill');
}
