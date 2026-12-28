import { ReactFlow, Background, Controls, Handle, Position, MarkerType } from '@xyflow/react'
import type { Node, Edge, NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { AgentStatus } from '@shared/types'

export interface AgentCard {
  name: string
  model: string
  status: AgentStatus | 'idle'
  accent: string
}

const STATUS_COLOR: Record<AgentStatus, string> = {
  thinking: 'var(--color-warn)',
  reading: 'var(--color-lcars-blue)',
  editing: 'var(--color-lcars-pink)',
  running_cmd: 'var(--color-ok)',
  waiting: 'var(--color-ink-3)',
  done: 'var(--color-ink-3)'
}
const WORKING = new Set<AgentStatus>(['thinking', 'reading', 'editing', 'running_cmd'])

function AgentNode({ data }: NodeProps): React.JSX.Element {
  const d = data as unknown as AgentCard
  const active = WORKING.has(d.status as AgentStatus)
  const dot = active ? STATUS_COLOR[d.status as AgentStatus] : 'var(--color-ink-3)'
  return (
    <div
      className={`rounded-lg border bg-elevated px-3 py-2 shadow-lg ${
        active ? 'border-lcars-amber/30' : 'border-line'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !min-h-0 !min-w-0 !border-line !bg-line-strong"
      />
      <div className="flex items-center gap-2">
        <span
          className="h-2 w-2 rounded-full"
          style={{
            background: dot,
            ...(active
              ? {
                  animation: 'softPulse 1.4s cubic-bezier(0.4,0,0.2,1) infinite',
                  boxShadow: `0 0 8px ${dot}`
                }
              : { opacity: 0.42 })
          }}
        />
        <span className="text-xs font-semibold text-ink">{d.name}</span>
      </div>
      <div className="mt-1 font-mono text-[9px] text-ink-3">{d.model}</div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !min-h-0 !min-w-0 !border-line !bg-line-strong"
      />
    </div>
  )
}

const nodeTypes = { agent: AgentNode }

export default function AgentGraph({ cards }: { cards: AgentCard[] }): React.JSX.Element {
  const orchestrator =
    cards.find((c) => c.name === 'orchestrator') ?? cards.find((c) => c.name === 'build') ?? cards[0]
  const subagents = cards.filter((c) => c !== orchestrator)

  const nodes: Node[] = []
  const edges: Edge[] = []

  if (orchestrator) {
    nodes.push({
      id: orchestrator.name,
      type: 'agent',
      position: { x: 0, y: Math.max(20, (subagents.length - 1) * 45) },
      data: orchestrator as unknown as Record<string, unknown>
    })
    subagents.forEach((sa, i) => {
      nodes.push({
        id: sa.name,
        type: 'agent',
        position: { x: 320, y: i * 90 },
        data: sa as unknown as Record<string, unknown>
      })
      edges.push({
        id: `e-${orchestrator.name}-${sa.name}`,
        source: orchestrator.name,
        target: sa.name,
        type: 'smoothstep',
        animated: true,
        style: { stroke: sa.accent, strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: sa.accent }
      })
    })
  }

  return (
    <div className="h-[340px] w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        nodesDraggable
        panOnDrag
        zoomOnScroll
        proOptions={{ hideAttribution: true }}
      >
        <Background color="var(--color-line)" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
