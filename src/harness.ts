import { spawn } from 'node:child_process';
import type { AgentDef, Handoff, Packet } from './types.ts';

/** Build the agent's entire context: who it is, its task now, what to do when done. */
export function buildPrompt(packet: Packet, role: string, others: AgentDef[]): string {
  const t = packet.task;
  const roster = others.length
    ? others.map((a) => `- ${a.id}: ${a.description}`).join('\n')
    : '(none: you can only finish)';
  return `# Who you are
You are the agent "${packet.agent}". ${role}

# Your task right now
${t.instruction}
${t.inputs !== undefined ? `\nInputs:\n${JSON.stringify(t.inputs, null, 2)}\n` : ''}${t.done_when ? `\nDone when: ${t.done_when}\n` : ''}
# When you're done
${packet.when_done}

You decide what happens next: either finish, or hand off to exactly one of these agents. No other agents exist.
${roster}

# How to reply
You have no tools. Do the task, then reply with ONLY one JSON object: no prose, no code fences.
To finish:
{"output": <your work>, "next": "finish"}
To hand off:
{"output": <your work>, "next": {"agent": "<id>", "task": {"instruction": "...", "inputs": <everything the next agent needs>, "done_when": "..."}, "when_done": "..."}}
The next agent sees only what you put in "next", nothing else from you.`;
}

export interface HarnessResult { ok: boolean; text: string; exitCode: number | null; error?: string; cost_usd?: number }

/** Start the agent as a brand-new process (fresh start: no session, no memory). */
export function runHarness(agent: AgentDef, prompt: string, cwd: string): Promise<HarnessResult> {
  const timeoutMs = (agent.timeout_s ?? 300) * 1000;
  let cmd: string, args: string[];
  const env = { ...process.env };
  delete env.CLAUDECODE; // allow a nested Claude Code process

  if (agent.harness === 'claude-code') {
    cmd = 'claude';
    args = ['-p', prompt,
      '--tools', '',                // no tools: only the packet is available
      '--setting-sources', '',      // ignore user/project settings and memory
      '--strict-mcp-config',        // no MCP servers
      '--no-session-persistence',   // nothing saved to resume later
      '--output-format', 'json'];
  } else {
    const reply = typeof agent.stub_reply === 'string' ? agent.stub_reply : JSON.stringify(agent.stub_reply ?? {});
    cmd = process.execPath;
    args = ['-e', `setTimeout(() => process.stdout.write(${JSON.stringify(reply)}), ${agent.stub_delay_ms ?? 0})`];
  }

  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); done({ ok: false, text: '', exitCode: null, error: e.message }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) return done({ ok: false, text: out, exitCode: code, error: signal ? `killed (${signal}), likely timeout` : err.trim().slice(-500) });
      if (agent.harness !== 'claude-code') return done({ ok: true, text: out, exitCode: code });
      try {
        const j = JSON.parse(out);
        if (j.is_error) return done({ ok: false, text: j.result ?? '', exitCode: code, error: String(j.result ?? 'claude reported an error') });
        done({ ok: true, text: String(j.result ?? ''), exitCode: code, cost_usd: j.total_cost_usd });
      } catch {
        done({ ok: false, text: out, exitCode: code, error: 'could not parse claude JSON output' });
      }
    });
  });
}

/** Pull the handoff JSON out of the agent's reply and check its shape. */
export function parseHandoff(text: string): Handoff {
  let s = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('reply contained no JSON object');
  let h: any;
  try { h = JSON.parse(s.slice(a, b + 1)); } catch (e: any) { throw new Error(`reply JSON is invalid: ${e.message}`); }
  if (!('output' in h)) throw new Error('handoff is missing "output"');
  if (h.next === 'finish') return h;
  const n = h.next;
  if (!n || typeof n !== 'object') throw new Error('"next" must be "finish" or an object');
  if (typeof n.agent !== 'string' || !n.agent) throw new Error('"next.agent" must name an agent');
  if (!n.task || typeof n.task.instruction !== 'string') throw new Error('"next.task.instruction" is required');
  if (typeof n.when_done !== 'string') throw new Error('"next.when_done" is required');
  return h;
}
