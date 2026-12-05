import { AGENTS, MAX_CONCURRENT } from '../lib/agents.ts';

export default function Home() {
  return (
    <main>
      <h1>agent-orchestrator</h1>
      <p>Agents wake agents. Handoffs are tasks on Board; runs are durable workflows.</p>
      <h2>Agents (max {MAX_CONCURRENT} at once)</h2>
      <ul>{AGENTS.map((a) => <li key={a.id}><b>{a.id}</b>: {a.description}</li>)}</ul>
    </main>
  );
}
