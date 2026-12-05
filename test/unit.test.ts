// Fast, deterministic tests of the handoff logic, using "stub" agents:
// real separate processes that print a canned reply. No Claude calls.
import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { loadConfig } from '../src/config.ts';
import { parseHandoff } from '../src/harness.ts';
import { dispatch, listen, startRun } from '../src/runtime.ts';
import { Store } from '../src/store.ts';

function setup(agents: any[], max = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'orch-'));
  writeFileSync(join(dir, 'role.md'), 'Test agent.');
  writeFileSync(join(dir, 'agents.yaml'), stringify({
    max_concurrent: max,
    agents: agents.map((a) => ({ description: 'test', role: 'role.md', harness: 'stub', ...a })),
  }));
  return { cfg: loadConfig(join(dir, 'agents.yaml')), store: new Store(join(dir, 'state')) };
}
const handTo = (agent: string) => ({ output: 'a-out', next: { agent, task: { instruction: 'do it' }, when_done: 'Finish.' } });
const finish = { output: 'b-out', next: 'finish' };

async function until(store: Store, run: string, pred: (e: any[]) => boolean, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const log = store.readLog(run);
    if (pred(log)) return log;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`timed out; log: ${JSON.stringify(store.readLog(run), null, 1)}`);
}
const ended = (l: any[]) => l.some((e) => e.event === 'run_complete' || e.event === 'run_failed');

test('closed agent: dispatcher wakes B from A\'s handoff; B starts only after A exits', async () => {
  const { cfg, store } = setup([
    { id: 'a', stub_reply: handTo('b'), stub_delay_ms: 300 },
    { id: 'b', stub_reply: finish },
  ]);
  const ac = new AbortController();
  const d = dispatch(store, cfg, ac.signal, 20);
  const run = startRun(store, cfg, 'a', { instruction: 'go' }, 'Hand off to b.');
  const log = await until(store, run, ended);
  ac.abort(); await d;

  const ev = (name: string, agent?: string) => log.find((e) => e.event === name && (!agent || e.agent === agent));
  assert.ok(ev('run_complete'));
  assert.deepEqual({ ...ev('handoff'), ts: 0, t: 0 }, { ts: 0, t: 0, event: 'handoff', step: 1, from: 'a', to: 'b' });
  assert.equal(ev('woken', 'b').woken_by, 'dispatcher');
  assert.equal(ev('woken', 'b').from, 'a');
  assert.ok(ev('woken', 'b').t >= ev('exited', 'a').t, 'B woke before A exited');
});

test('sleeping agent: B\'s listener (already running) is woken by A\'s handoff', async () => {
  const { cfg, store } = setup([
    { id: 'a', stub_reply: handTo('b') },
    { id: 'b', stub_reply: finish },
  ]);
  const ac = new AbortController();
  const l = listen(store, cfg, 'b', ac.signal, 20);
  const d = dispatch(store, cfg, ac.signal, 20);
  const run = startRun(store, cfg, 'a', { instruction: 'go' }, 'Hand off to b.');
  const log = await until(store, run, ended);
  ac.abort(); await Promise.all([l, d]);

  const wb = log.find((e) => e.event === 'woken' && e.agent === 'b');
  assert.ok(log.some((e) => e.event === 'run_complete'));
  assert.equal(wb.woken_by, 'listener');
  assert.equal(log.find((e) => e.event === 'woken' && e.agent === 'a').woken_by, 'dispatcher');
});

test('handoff to an undefined agent is rejected and the run stops', async () => {
  const { cfg, store } = setup([{ id: 'a', stub_reply: handTo('ghost') }]);
  const ac = new AbortController();
  const d = dispatch(store, cfg, ac.signal, 20);
  const run = startRun(store, cfg, 'a', { instruction: 'go' }, 'Hand off.');
  const log = await until(store, run, ended);
  ac.abort(); await d;
  const rej = log.find((e) => e.event === 'rejected');
  assert.equal(rej.to, 'ghost');
  assert.ok(log.some((e) => e.event === 'run_failed'));
  assert.equal(store.pending('ghost').length, 0);
});

test('starting a run with an undefined agent is refused', () => {
  const { cfg, store } = setup([{ id: 'a', stub_reply: finish }]);
  assert.throws(() => startRun(store, cfg, 'ghost', { instruction: 'x' }, 'Finish.'), /not a defined agent/);
});

test('concurrency limit 1: a second handoff waits until the first agent exits', async () => {
  const { cfg, store } = setup([{ id: 'slow', stub_reply: finish, stub_delay_ms: 400 }], 1);
  const ac = new AbortController();
  const d = dispatch(store, cfg, ac.signal, 20);
  const r1 = startRun(store, cfg, 'slow', { instruction: '1' }, 'Finish.');
  const r2 = startRun(store, cfg, 'slow', { instruction: '2' }, 'Finish.');
  const l1 = await until(store, r1, ended);
  const l2 = await until(store, r2, ended);
  ac.abort(); await d;
  const exit1 = l1.find((e) => e.event === 'exited').t;
  const wake2 = l2.find((e) => e.event === 'woken').t;
  assert.ok(l2.some((e) => e.event === 'queued'), 'second run should have been queued');
  assert.ok(wake2 >= exit1, 'second agent started before the first exited');
});

test('concurrency limit 2: two agents run at the same time', async () => {
  const { cfg, store } = setup([{ id: 'slow', stub_reply: finish, stub_delay_ms: 400 }], 2);
  const ac = new AbortController();
  const d = dispatch(store, cfg, ac.signal, 20);
  const r1 = startRun(store, cfg, 'slow', { instruction: '1' }, 'Finish.');
  const r2 = startRun(store, cfg, 'slow', { instruction: '2' }, 'Finish.');
  const l1 = await until(store, r1, ended);
  const l2 = await until(store, r2, ended);
  ac.abort(); await d;
  assert.ok(l2.find((e) => e.event === 'woken').t < l1.find((e) => e.event === 'exited').t);
});

test('parseHandoff accepts fenced JSON and rejects bad shapes', () => {
  assert.equal(parseHandoff('```json\n{"output":1,"next":"finish"}\n```').next, 'finish');
  assert.equal((parseHandoff('Sure! {"output":1,"next":{"agent":"b","task":{"instruction":"x"},"when_done":"y"}}').next as any).agent, 'b');
  assert.throws(() => parseHandoff('no json here'), /no JSON/);
  assert.throws(() => parseHandoff('{"output":1,"next":{"task":{"instruction":"x"}}}'), /next.agent/);
  assert.throws(() => parseHandoff('{"next":"finish"}'), /output/);
});
