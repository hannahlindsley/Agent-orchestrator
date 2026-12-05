// Bakes agents.yaml and the role files into one JSON file the Vercel app imports.
// Runs before `next dev` and `next build`, so editing agents.yaml is still the only step.
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadConfig, roleText } from '../src/config.ts';

const cfg = loadConfig('agents.yaml');
const out = {
  max_concurrent: cfg.max_concurrent,
  agents: cfg.agents.map((a) => ({
    id: a.id, description: a.description, harness: a.harness,
    timeout_s: a.timeout_s ?? 300, role_text: roleText(cfg, a),
  })),
};
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/agents.json', JSON.stringify(out, null, 2) + '\n');
console.log(`agents: ${out.agents.map((a) => a.id).join(', ')} (max ${out.max_concurrent} at once)`);
