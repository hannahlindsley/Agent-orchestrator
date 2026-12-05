// Milestone 0 acceptance test, with real Claude Code agents in separate OS processes.
// Runs twice: once with the answerer CLOSED (no process), once SLEEPING (idle listener).
//   node test/acceptance.ts [topic]
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Store, pidAlive } from '../src/store.ts';

const ROOT = resolve(import.meta.dirname, '..');
const CLI = join(ROOT, 'src/cli.ts');
const TOPIC = process.argv[2] ?? 'how bees communicate';
const CODEWORD = 'BLUE-HERON';
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);

const orch = (state: string, ...args: string[]) =>
  execFileSync(process.execPath, [CLI, ...args, '--state', state], { cwd: ROOT, encoding: 'utf8' }).trim();
const bg = (state: string, ...args: string[]): ChildProcess =>
  spawn(process.execPath, [CLI, ...args, '--state', state], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitEnd(store: Store, run: string, ms = 600_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const log = store.readLog(run);
    if (log.some((e) => e.event === 'run_complete' || e.event === 'run_failed')) return log;
    await sleep(500);
  }
  throw new Error(`run ${run} did not end in time`);
}

function count(x: any): number {
  if (Array.isArray(x)) return x.length;
  if (typeof x === 'string') { try { return count(JSON.parse(x)); } catch { return NaN; } }
  if (x && typeof x === 'object') {
    const arr = Object.values(x).find(Array.isArray);
    return arr ? arr.length : Object.keys(x).length;
  }
  return NaN;
}

async function runMode(mode: 'closed' | 'sleeping') {
  const state = join(ROOT, 'state', `acceptance-${stamp}-${mode}`);
  mkdirSync(state, { recursive: true });
  const store = new Store(state);
  const checks: Array<[string, boolean, string?]> = [];
  const check = (name: string, ok: boolean, detail?: string) => checks.push([name, ok, detail]);

  const dispatcher = bg(state, 'dispatch');
  const listener = mode === 'sleeping' ? bg(state, 'listen', 'answerer') : null;
  try {
    await sleep(1000);

    // 0. Make the answerer exist first: one throwaway task.
    console.log(`[${mode}] warm-up: answerer runs once on a throwaway task`);
    const warm = orch(state, 'start', 'answerer', '--task', `Your output is the codeword ${CODEWORD}.`, '--when-done', 'Finish.');
    const warmLog = await waitEnd(store, warm);
    check('warm-up: answerer ran and finished', warmLog.some((e) => e.event === 'run_complete'));

    // Now the answerer is closed (no process) or sleeping (idle listener).
    await sleep(1000);
    const lpid = store.listenerPid('answerer');
    if (mode === 'closed') {
      check('answerer is closed before the handoff (no process, no listener)', lpid === null && store.runningCount() === 0);
    } else {
      check('answerer is sleeping before the handoff (listener alive, idle)', lpid === listener!.pid && pidAlive(lpid!) && store.runningCount() === 0, `listener pid ${lpid}`);
    }

    // 1. Start agent A by hand. Nothing else is done by a human after this.
    console.log(`[${mode}] starting question-writer on "${TOPIC}"`);
    const run = orch(state, 'start', 'question-writer',
      '--task', `Write three questions about ${TOPIC}. Your output must be a JSON array of 3 question strings.`,
      '--done-when', 'Exactly 3 distinct questions.',
      '--when-done', 'Hand the questions off to an agent that can answer them. You choose which agent.');
    const log = await waitEnd(store, run);
    const ev = (name: string, agent?: string) => log.find((e) => e.event === name && (!agent || e.agent === agent));
    const dir = store.runDir(run);
    const read = (f: string) => { try { return readFileSync(join(dir, f), 'utf8'); } catch { return ''; } };

    const handoff = ev('handoff');
    const wA = ev('woken', 'question-writer'), xA = ev('exited', 'question-writer');
    const wB = ev('woken', 'answerer');
    check('run completed', !!ev('run_complete'), log.filter((e) => /error|rejected|failed/.test(e.event)).map((e) => e.reason ?? e.event).join('; '));
    check('A (question-writer) chose to hand off to B (answerer)', handoff?.from === 'question-writer' && handoff?.to === 'answerer');
    check('B was woken by A\'s handoff', wB?.from === 'question-writer' && wB?.step === 2);
    check('only the first step came from a human', log.filter((e) => e.from === 'human').every((e) => e.step === 1 || e.event === 'run_started'));
    check('B started only after A exited (limit 1)', !!(wB && xA && wB.t >= xA.t));
    if (mode === 'closed') check('B was woken by the dispatcher (it had no process)', wB?.woken_by === 'dispatcher');
    else check('B was woken by its own sleeping listener (same pid as before)', wB?.woken_by === 'listener' && wB?.waker_pid === lpid, `waker ${wB?.waker_pid}, listener ${lpid}`);

    const hA = JSON.parse(read('step-01-question-writer.handoff.json') || '{}');
    const hB = JSON.parse(read('step-02-answerer.handoff.json') || '{}');
    const nQ = count(hA.output), nA = count(hB.output);
    check('A wrote 3 questions', nQ === 3, `got ${nQ}`);
    check('B answered all 3', nA === 3, `got ${nA}`);
    check('B finished the run', hB.next === 'finish');
    const bPrompt = read('step-02-answerer.prompt.md');
    check('B got A\'s questions in its packet', JSON.stringify(hA.output ?? '').length > 2 && bPrompt.includes('?'));
    check('B started fresh: no trace of its earlier task', !bPrompt.includes(CODEWORD) && !read('step-02-answerer.reply.txt').includes(CODEWORD));
    check('A's prompt holds only its own packet', !!wA && !read('step-01-question-writer.prompt.md').includes(CODEWORD));

    const out = { mode, run, state, checks, questions: hA.output, answers: hB.output, cost_usd: log.reduce((s, e) => s + (e.cost_usd ?? 0), 0) };
    writeFileSync(join(state, 'result.json'), JSON.stringify(out, null, 2));
    return out;
  } finally {
    dispatcher.kill('SIGTERM');
    listener?.kill('SIGTERM');
    await sleep(500);
  }
}

const results = [];
for (const mode of ['closed', 'sleeping'] as const) results.push(await runMode(mode));

let allOk = true;
const lines: string[] = [`# Milestone 0 acceptance: ${new Date().toISOString()}`, '', `Topic: ${TOPIC}`, ''];
for (const r of results) {
  lines.push(`## ${r.mode.toUpperCase()}  (run ${r.run}, cost $${r.cost_usd.toFixed(3)})`, '');
  for (const [name, ok, detail] of r.checks) {
    allOk &&= ok;
    lines.push(`- ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  }
  lines.push('', '**Questions (A):**', '```json', JSON.stringify(r.questions, null, 2), '```', '**Answers (B):**', '```json', JSON.stringify(r.answers, null, 2), '```', '');
}
lines.push(allOk ? '**RESULT: PASS**' : '**RESULT: FAIL**');
const report = lines.join('\n');
console.log('\n' + report);
writeFileSync(join(ROOT, 'state', `acceptance-${stamp}.md`), report);
process.exit(allOk ? 0 : 1);
