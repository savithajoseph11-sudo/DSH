import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(
  '@deepseek-ai/dsh-experimental-agent-status-monitor',
  ['lib/types/index.js'],
  { hostPhase: true },
)
