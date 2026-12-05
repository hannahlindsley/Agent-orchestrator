import {
  appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Packet } from './types.ts';

/** All runtime state lives on disk under one folder, so separate processes
 *  (dispatcher, listeners, the `start` command) can coordinate through it. */
export class Store {
  readonly root: string;
  constructor(root: string) {
    this.root = root;
    for (const d of ['inbox', 'processing', 'runs', 'slots', 'listeners']) mkdirSync(join(root, d), { recursive: true });
  }

  inbox(agent: string) { const d = join(this.root, 'inbox', agent); mkdirSync(d, { recursive: true }); return d; }
  processing(agent: string) { const d = join(this.root, 'processing', agent); mkdirSync(d, { recursive: true }); return d; }
  runDir(run: string) { const d = join(this.root, 'runs', run); mkdirSync(d, { recursive: true }); return d; }

  // ---- log ----
  log(run: string, event: string, data: Record<string, unknown> = {}) {
    const line = JSON.stringify({ ts: new Date().toISOString(), t: performance.timeOrigin + performance.now(), event, ...data });
    appendFileSync(join(this.runDir(run), 'log.jsonl'), line + '\n');
  }
  readLog(run: string): Array<Record<string, any>> {
    const f = join(this.root, 'runs', run, 'log.jsonl');
    if (!existsSync(f)) return [];
    return readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }

  // ---- inbox ----
  /** A handoff is delivered by dropping a packet file in the agent's inbox. */
  deliver(packet: Packet): string {
    // arrival time first, so the inbox is first-in, first-out
    const name = `${String(Date.now()).padStart(15, '0')}${String(seq++).padStart(4, '0')}--${packet.run_id}--${String(packet.step).padStart(3, '0')}.json`;
    const tmp = join(this.inbox(packet.agent), `.${name}.tmp`);
    writeFileSync(tmp, JSON.stringify(packet, null, 2));
    const final = join(this.inbox(packet.agent), name);
    renameSync(tmp, final); // atomic: watchers never see a half-written packet
    return final;
  }
  pending(agent: string): string[] {
    return readdirSync(this.inbox(agent)).filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort();
  }
  /** Atomically take the oldest packet. Returns null if another process got it first. */
  claim(agent: string, name: string): { packet: Packet; path: string } | null {
    const dest = join(this.processing(agent), name);
    try { renameSync(join(this.inbox(agent), name), dest); } catch { return null; }
    return { packet: JSON.parse(readFileSync(dest, 'utf8')), path: dest };
  }
  done(path: string) { rmSync(path, { force: true }); }

  // ---- concurrency slots (shared across processes) ----
  acquireSlot(max: number): number | null {
    for (let i = 0; i < max; i++) {
      const d = join(this.root, 'slots', String(i));
      try {
        mkdirSync(d);
        writeFileSync(join(d, 'pid'), String(process.pid));
        return i;
      } catch {
        // taken: reclaim it if its holder died
        const pid = Number(readFileSafe(join(d, 'pid')));
        if (pid && !pidAlive(pid)) { rmSync(d, { recursive: true, force: true }); i--; }
      }
    }
    return null;
  }
  releaseSlot(i: number) { rmSync(join(this.root, 'slots', String(i)), { recursive: true, force: true }); }
  runningCount(): number { return readdirSync(join(this.root, 'slots')).length; }

  // ---- listeners (sleeping agents) ----
  registerListener(agent: string) { writeFileSync(join(this.root, 'listeners', agent), String(process.pid)); }
  unregisterListener(agent: string) {
    const f = join(this.root, 'listeners', agent);
    if (Number(readFileSafe(f)) === process.pid) rmSync(f, { force: true });
  }
  listenerPid(agent: string): number | null {
    const pid = Number(readFileSafe(join(this.root, 'listeners', agent)));
    return pid && pidAlive(pid) ? pid : null;
  }
}

let seq = 0;

function readFileSafe(f: string): string { try { return readFileSync(f, 'utf8'); } catch { return ''; } }

export function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e: any) { return e.code === 'EPERM'; }
}
