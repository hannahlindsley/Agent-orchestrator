// Runs one agent: a brand-new Claude Code process with only its prompt.
// On Vercel: a fresh Vercel Sandbox per wake. Locally (ORCH_RUNNER=local): a local process.
import type { HarnessResult } from '../src/harness.ts';

const GATEWAY_HOST = 'ai-gateway.vercel.sh';
const GATEWAY_URL = process.env.ORCH_GATEWAY_URL ?? `https://${GATEWAY_HOST}/claude-code`;

export async function runAgentProcess(prompt: string, timeoutS: number): Promise<HarnessResult & { where: string }> {
  if (process.env.ORCH_RUNNER === 'local') {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { runHarness } = await import('../src/harness.ts');
    const cwd = mkdtempSync(join(tmpdir(), 'orch-agent-'));
    const r = await runHarness({ id: 'x', description: '', role: '', harness: 'claude-code', timeout_s: timeoutS }, prompt, cwd);
    return { ...r, where: `local process in ${cwd}` };
  }
  return runInSandbox(prompt, timeoutS);
}

/** The AI Gateway credential stays outside the sandbox: the sandbox's network
 *  policy adds it to requests bound for the gateway. Inside, the token is a placeholder. */
async function gatewayCredential(): Promise<string> {
  if (process.env.AI_GATEWAY_API_KEY) return process.env.AI_GATEWAY_API_KEY;
  const { getVercelOidcToken } = await import('@vercel/oidc');
  return getVercelOidcToken();
}

async function runInSandbox(prompt: string, timeoutS: number): Promise<HarnessResult & { where: string }> {
  const { Sandbox } = await import('@vercel/sandbox');
  const credential = await gatewayCredential();
  const sandbox = await Sandbox.create({
    persistent: false, // fresh start: nothing kept after this wake
    timeout: (timeoutS + 240) * 1000,
    networkPolicy: {
      allow: {
        [GATEWAY_HOST]: [{ transform: [{ headers: { authorization: `Bearer ${credential}` } }] }],
        'registry.npmjs.org': [],
      },
    },
  });
  const where = `sandbox ${sandbox.name}`;
  try {
    const has = await sandbox.runCommand('bash', ['-lc', 'command -v claude']);
    if (has.exitCode !== 0) {
      const inst = await sandbox.runCommand({ cmd: 'npm', args: ['install', '-g', '@anthropic-ai/claude-code'], sudo: true });
      if (inst.exitCode !== 0) return { ok: false, text: '', exitCode: inst.exitCode, error: `installing Claude Code failed: ${(await inst.stderr()).slice(-400)}`, where };
    }
    await sandbox.mkDir('work');
    const res = await sandbox.runCommand({
      cmd: 'claude',
      args: ['-p', prompt, '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json'],
      cwd: '/vercel/sandbox/work',
      env: { ANTHROPIC_BASE_URL: GATEWAY_URL, ANTHROPIC_AUTH_TOKEN: 'injected-by-network-policy', ANTHROPIC_API_KEY: '' },
      timeoutMs: timeoutS * 1000,
    });
    const out = await res.stdout();
    if (res.exitCode !== 0) return { ok: false, text: out, exitCode: res.exitCode, error: (await res.stderr()).slice(-500) || out.slice(-500), where };
    try {
      const j = JSON.parse(out);
      if (j.is_error) return { ok: false, text: String(j.result ?? ''), exitCode: 0, error: String(j.result), where };
      return { ok: true, text: String(j.result ?? ''), exitCode: 0, cost_usd: j.total_cost_usd, where };
    } catch {
      return { ok: false, text: out, exitCode: 0, error: 'could not parse Claude Code output', where };
    }
  } finally {
    await sandbox.stop().catch(() => {});
  }
}
