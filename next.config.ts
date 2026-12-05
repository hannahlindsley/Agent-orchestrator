import type { NextConfig } from 'next';
import { withWorkflow } from 'workflow/next';

const nextConfig: NextConfig = {
  // This repo is the runtime: agents never write here, so don't generate agent instructions.
  agentRules: false,
  experimental: { agentUpgrade: false },
} as NextConfig;
export default withWorkflow(nextConfig);
