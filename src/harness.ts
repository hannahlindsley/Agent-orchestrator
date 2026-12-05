import { spawn } from 'node:child_process';
import type { AgentDef } from './types.ts';
export { buildPrompt, parseHandoff } from './core.ts';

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
    const child = spawn(/*turbopackIgnore: true*/ cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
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

