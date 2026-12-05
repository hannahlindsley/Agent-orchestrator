#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.ts';
import { dispatch, listen, startRun } from './runtime.ts';
import { Store } from './store.ts';

const USAGE = `orch: agents wake agents

  orch dispatch                       Wake closed agents when handoffs arrive (keep running)
  orch listen <agent>                 Keep <agent> sleeping, ready to wake on a handoff
  orch start <agent> --task "..."     Start a run by handing <agent> its first task
        [--done-when "..."] [--when-done "..."] [--inputs '<json>']
  orch status <run-id>                Show a run's log

Options: --config agents.yaml  --state ./state`;

const { values: o, positionals: [cmd, arg] } = parseArgs({
  allowPositionals: true,
  options: {
    config: { type: 'string', default: 'agents.yaml' },
    state: { type: 'string', default: process.env.ORCH_STATE ?? 'state' },
    task: { type: 'string' },
    'done-when': { type: 'string' },
    'when-done': { type: 'string', default: 'Decide whether to finish or hand off.' },
    inputs: { type: 'string' },
  },
});

const cfg = loadConfig(o.config!);
const store = new Store(resolve(o.state!));
const ac = new AbortController();
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => ac.abort());

switch (cmd) {
  case 'dispatch':
    console.error(`dispatcher ${process.pid} watching inboxes in ${store.root}`);
    await dispatch(store, cfg, ac.signal);
    break;
  case 'listen':
    if (!arg) fail('which agent?');
    console.error(`listener ${process.pid}: "${arg}" is sleeping, waiting for a handoff`);
    await listen(store, cfg, arg, ac.signal);
    break;
  case 'start': {
    if (!arg || !o.task) fail('usage: orch start <agent> --task "..."');
    const run = startRun(store, cfg, arg, {
      instruction: o.task!,
      done_when: o['done-when'],
      inputs: o.inputs ? JSON.parse(o.inputs) : undefined,
    }, o['when-done']!);
    console.log(run);
    break;
  }
  case 'status': {
    if (!arg) fail('which run?');
    for (const e of store.readLog(arg)) {
      const { ts, t, event, ...rest } = e;
      console.log(`${ts.slice(11, 19)}  ${event.padEnd(13)} ${Object.entries(rest).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    }
    break;
  }
  default:
    console.log(USAGE);
}

function fail(msg: string): never { console.error(msg); process.exit(1); }
