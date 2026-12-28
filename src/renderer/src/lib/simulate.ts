import type { AgentEvent, AgentStatus } from '@shared/types'

const AGENTS = [
  { agentName: 'orchestrator', model: 'deepseek-v4-pro' },
  { agentName: 'explorer', model: 'deepseek-v4-pro' },
  { agentName: 'fixer', model: 'deepseek-v4-pro' },
  { agentName: 'designer', model: 'deepseek-v4-pro' }
]

const STATUSES: AgentStatus[] = ['thinking', 'reading', 'editing', 'running_cmd', 'waiting', 'done']

const DETAILS: Record<AgentStatus, string[]> = {
  thinking: ['Analyzing the request…', 'Planning the implementation…', 'Evaluating trade-offs…'],
  reading: ['Reading src/main/index.ts', 'Reading package.json', 'Reading electron.vite.config.ts'],
  editing: ['Editing src/main/ipc/projects.ts', 'Editing src/renderer/src/App.tsx', 'Editing tailwind config'],
  running_cmd: ['npm run build', 'git status', 'npx tsc --noEmit'],
  waiting: ['Waiting for user input…', 'Waiting for tool result…'],
  done: ['Completed task', 'Finished step', 'Done']
}

export function makeSimulatedEvent(seq: number): AgentEvent {
  const agent = AGENTS[seq % AGENTS.length]
  const status = STATUSES[seq % STATUSES.length]
  const pool = DETAILS[status]
  const detail = pool[seq % pool.length]
  return {
    sessionId: `sim-${(seq % 3) + 1}`,
    agentName: agent.agentName,
    model: agent.model,
    status,
    detail,
    timestamp: Date.now()
  }
}
