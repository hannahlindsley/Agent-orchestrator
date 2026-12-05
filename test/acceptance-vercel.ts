// Milestone 1 acceptance test against a running app (local `next dev` or the Vercel deployment).
//   ORCH_URL=https://<app>.vercel.app ORCH_ADMIN_KEY=... node test/acceptance-vercel.ts [--sleep-minutes 60]
// Runs: closed mode, sleeping mode, rejected handoff, kill switch.
import { writeFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { 'sleep-minutes': { type: 'string', default: '0' }, only: { type: 'string' } } });
const URL_ = (process.env.ORCH_URL ?? 'http://localhost:3456').replace(/\/$/, '');
const KEY = process.env.ORCH_ADMIN_KEY ?? '';
const SLEEP_MIN = Number(o['sleep-minutes']);
const CODEWORD = 'BLUE-HERON';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch(URL_ + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}
const status = (run?: string) => api('GET', `/api/status${run ? `?run=${run}` : ''}`);

async function waitRun(run: string, ms = 600_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = await status(run);
    const evs = (s.steps ?? []).flatMap((t: any) => t.events);
    if (evs.some((e: any) => e.event === 'run_complete') || (s.steps ?? []).some((t: any) => t.state === 'failed' || t.state === 'canceled')) return s;
    await sleep(4000);
  }
  throw new Error(`run ${run} did not end in time`);
}

async function start(agent: string, task: string, when_done: string, done_when?: string) {
  const r = await api('POST', '/api/start', { agent, task, when_done, done_when });
  if (r.status !== 200 && agent !== 'ghost') throw new Error(`start ${agent} failed: ${r.status} ${JSON.stringify(r)}`);
  return r;
}

function count(x: any): number {
  if (Array.isArray(x)) return x.length;
  if (x && typeof x === 'object') { const arr = Object.values(x).find(Array.isArray); return arr ? (arr as any[]).length : Object.keys(x).length; }
  return NaN;
}

type Check = [string, boolean, string?];

async function mode(m: 'closed' | 'sleeping'): Promise<{ checks: Check[]; extra: any }> {
  const checks: Check[] = [];
  const check = (n: string, ok: boolean, d?: string) => checks.push([n, ok, d]);
  await api('POST', '/api/kill'); // clean slate: nothing sleeping, nothing open
  await sleep(3000);

  let listener: string | null = null;
  if (m === 'sleeping') {
    const l = await api('POST', '/api/listen', { agent: 'answerer' });
    listener = l.workflow_run;
    for (let i = 0; i < 20 && !(await status()).sleeping?.answerer; i++) await sleep(1500);
  }

  console.log(`[${m}] warm-up: answerer runs once on a throwaway task`);
  const w = await start('answerer', `Your output is the codeword ${CODEWORD}.`, 'Finish.');
  const ws = await waitRun(w.run_id);
  check('warm-up: answerer ran and finished', ws.steps?.[0]?.state === 'completed', JSON.stringify(ws.steps?.map((s: any) => s.state)));

  const before = (await status()).sleeping?.answerer ?? null;
  if (m === 'closed') check('answerer is closed before the handoff (no workflow waiting)', before === null);
  else check('answerer is sleeping before the handoff (same listener as before warm-up)', !!before && before === listener, `listener ${before}`);

  if (SLEEP_MIN > 0) { console.log(`[${m}] waiting ${SLEEP_MIN} min before the handoff`); await sleep(SLEEP_MIN * 60_000); }
  const stillBefore = (await status()).sleeping?.answerer ?? null;
  if (m === 'sleeping' && SLEEP_MIN > 0) check(`answerer still asleep after ${SLEEP_MIN} min`, stillBefore === listener);

  console.log(`[${m}] starting question-writer`);
  const r = await start('question-writer',
    'Write three questions about how bees communicate. Your output must be a JSON array of 3 question strings.',
    'Hand the questions off to an agent that can answer them. You choose which agent.',
    'Exactly 3 distinct questions.');
  const s = await waitRun(r.run_id);
  const [a, b] = s.steps ?? [];
  const ev = (t: any, name: string) => t?.events?.find((e: any) => e.event === name);
  check('run completed', !!ev(b, 'run_complete'), JSON.stringify(s.steps?.map((t: any) => [t.agent, t.state])));
  check('A (question-writer) completed and chose to hand off to answerer', a?.state === 'completed' && ev(a, 'handoff')?.to === 'answerer');
  check('B (answerer) task came from A, not a human', b?.agent === 'answerer' && b?.from === 'question-writer');
  check('B started only after A exited (limit 1)', !!(ev(b, 'woken') && ev(a, 'exited') && ev(b, 'woken').ts >= ev(a, 'exited').ts));
  if (m === 'closed') check('B woken by a new run (it had no process)', ev(b, 'woken')?.woken_by === 'new-run');
  else check('B woken by its own sleeping listener', ev(b, 'woken')?.woken_by === 'listener' && ev(b, 'woken')?.waker_run === listener, `waker ${ev(b, 'woken')?.waker_run}`);
  const qs = ev(a, 'output')?.output, as = ev(b, 'output')?.output;
  check('A wrote 3 questions', count(qs) === 3, `got ${count(qs)}`);
  check('B answered all 3', count(as) === 3, `got ${count(as)}`);
  check('B started fresh: no trace of its earlier task', !JSON.stringify(as ?? '').includes(CODEWORD));
  if (m === 'sleeping') check('answerer went back to sleep afterwards', (await status()).sleeping?.answerer === listener);
  return { checks, extra: { run: r.run_id, questions: qs, answers: as, cost: [a, b].flatMap((t) => t?.events ?? []).reduce((n: number, e: any) => n + (e.cost_usd ?? 0), 0) } };
}

async function negative(): Promise<{ checks: Check[]; extra: any }> {
  const checks: Check[] = [];
  const check = (n: string, ok: boolean, d?: string) => checks.push([n, ok, d]);
  await api('POST', '/api/kill'); await sleep(2000);
  const bad = await start('ghost', 'anything', 'Finish.');
  check('starting a run for an undefined agent is refused', bad.status === 400);
  // Deterministic: the task dictates the exact reply, which names an agent that isn't defined.
  const r = await start('question-writer',
    'This is a test of the handoff checker. Reply with exactly this JSON and nothing else: {"output": "test", "next": {"agent": "ghost", "task": {"instruction": "noop"}, "when_done": "Finish."}}',
    'Reply exactly as your task says.');
  const s = await waitRun(r.run_id);
  const a = s.steps?.[0];
  const rej = a?.events?.find((e: any) => e.event === 'rejected');
  if (!rej && a?.events?.some((e: any) => e.event === 'handoff')) check('handoff to "ghost" rejected (agent chose a defined agent instead: inconclusive)', false, 'agent did not follow the ghost instruction');
  else check('handoff to an undefined agent is rejected and the task fails on Board', !!rej && rej.to === 'ghost' && a?.state === 'failed', a?.state);
  check('nothing was handed to the undefined agent', (s.steps ?? []).length === 1);
  return { checks, extra: { run: r.run_id } };
}

async function kill(): Promise<{ checks: Check[]; extra: any }> {
  const checks: Check[] = [];
  await api('POST', '/api/listen', { agent: 'answerer' });
  for (let i = 0; i < 20 && !(await status()).sleeping?.answerer; i++) await sleep(1500);
  const k = await api('POST', '/api/kill');
  await sleep(3000);
  const after = await status();
  checks.push(['kill switch cancels sleeping agents', after.sleeping?.answerer === null, `cancelled ${k.cancelled_runs} runs`]);
  return { checks, extra: k };
}

const suites: Record<string, () => Promise<{ checks: Check[]; extra: any }>> = {
  closed: () => mode('closed'), sleeping: () => mode('sleeping'), 'rejected handoff': negative, 'kill switch': kill,
};
const lines = [`# Milestone 1 acceptance: ${new Date().toISOString()}`, '', `Target: ${URL_}${SLEEP_MIN ? ` · sleep ${SLEEP_MIN} min` : ''}`, ''];
let ok = true;
for (const [name, fn] of Object.entries(suites)) {
  if (o.only && !o.only.split(',').includes(name)) continue;
  let r;
  try { r = await fn(); } catch (e: any) { r = { checks: [[`suite crashed: ${e.message}`, false]] as Check[], extra: {} }; }
  lines.push(`## ${name.toUpperCase()}${r.extra.run ? ` (run ${r.extra.run}${r.extra.cost ? `, $${r.extra.cost.toFixed(3)}` : ''})` : ''}`, '');
  for (const [n, pass, d] of r.checks) { ok &&= pass; lines.push(`- ${pass ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); }
  if (r.extra.questions) lines.push('', '**Questions:** ' + JSON.stringify(r.extra.questions), '', '**Answers:** ' + JSON.stringify(r.extra.answers).slice(0, 1500));
  lines.push('');
  console.log(lines.slice(-r.checks.length - 2).join('\n'));
}
lines.push(ok ? '**RESULT: PASS**' : '**RESULT: FAIL**');
mkdirSync('state', { recursive: true });
const file = `state/acceptance-m1-${Date.now()}.md`;
writeFileSync(file, lines.join('\n'));
console.log(`\n${ok ? 'PASS' : 'FAIL'}: report in ${file}`);
process.exit(ok ? 0 : 1);
