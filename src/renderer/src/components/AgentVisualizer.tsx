import { useEffect, useState } from 'react'
import type { AgentEvent, AgentRosterEntry, AgentStatus, BridgeStatus } from '@shared/types'
import { makeSimulatedEvent } from '../lib/simulate'
import AgentGraph, { type AgentCard } from './AgentGraph'

const STATUS_COLOR: Record<AgentStatus, string> = {
  thinking: 'var(--color-warn)',
  reading: 'var(--color-lcars-blue)',
  editing: 'var(--color-lcars-pink)',
  running_cmd: 'var(--color-ok)',
  waiting: 'var(--color-ink-3)',
  done: 'var(--color-ink-3)'
}

const WORKING: ReadonlySet<AgentStatus> = new Set(['thinking', 'reading', 'editing', 'running_cmd'])

const AGENT_ACCENT: Record<string, string> = {
  orchestrator: 'var(--color-lcars-amber)',
  explorer: 'var(--color-lcars-blue)',
  oracle: 'var(--color-lcars-violet)',
  designer: 'var(--color-lcars-pink)',
  fixer: 'var(--color-lcars-teal)',
  observer: 'var(--color-lcars-green)'
}
const FALLBACK_ACCENTS = [
  'var(--color-lcars-amber)',
  'var(--color-lcars-blue)',
  'var(--color-lcars-violet)',
  'var(--color-lcars-pink)',
  'var(--color-lcars-teal)',
  'var(--color-lcars-green)'
]

function accentFor(name: string): string {
  if (AGENT_ACCENT[name]) return AGENT_ACCENT[name]
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return FALLBACK_ACCENTS[Math.abs(h) % FALLBACK_ACCENTS.length]
}

const BRIDGE_LABEL: Record<BridgeStatus['state'], string> = {
  disconnected: 'not connected',
  connecting: 'connecting…',
  connected: 'connected',
  error: 'error'
}

export default function AgentVisualizer({
  projectPath,
  onClose
}: {
  projectPath: string | null
  onClose: () => void
}): React.JSX.Element {
  const [events, setEvents] = useState<AgentEvent[]>([])
  const [roster, setRoster] = useState<AgentRosterEntry[]>([])
  const [simRunning, setSimRunning] = useState(false)
  const [bridge, setBridge] = useState<BridgeStatus>({ state: 'disconnected', message: '' })
  const [view, setView] = useState<'cards' | 'graph'>('cards')

  useEffect(() => {
    const offEvent = window.api.events.onAgentEvent((e) => {
      setEvents((prev) => [...prev.slice(-199), e])
    })
    const offStatus = window.api.events.onBridgeStatus((s) => setBridge(s))
    window.api.events.getBridgeStatus().then(setBridge)
    return () => {
      offEvent()
      offStatus()
    }
  }, [])

  useEffect(() => {
    if (!projectPath) {
      setRoster([])
      return
    }
    if (bridge.state !== 'connected') return
    window.api.events.listAgents(projectPath).then(setRoster).catch(() => setRoster([]))
  }, [projectPath, bridge.state])

  useEffect(() => {
    if (!simRunning) return
    let i = 0
    const timer = setInterval(() => {
      setEvents((prev) => [...prev.slice(-199), makeSimulatedEvent(i++)])
    }, 700)
    return () => clearInterval(timer)
  }, [simRunning])

  const reconnect = async (): Promise<void> => {
    setBridge({ state: 'connecting', message: '' })
    await window.api.events.startBridge()
  }

  const live = new Map<string, AgentEvent>()
  for (const e of events) live.set(e.agentName, e)

  const cards = new Map<string, AgentCard>()
  for (const a of roster) {
    const ev = live.get(a.name)
    cards.set(a.name, {
      name: a.name,
      model: ev?.model ?? a.model ?? 'unknown',
      status: ev?.status ?? 'idle',
      accent: accentFor(a.name)
    })
  }
  for (const [name, ev] of live) {
    if (name === 'unknown') continue
    if (!cards.has(name)) cards.set(name, { name, model: ev.model, status: ev.status, accent: accentFor(name) })
  }

  const cardList = [...cards.values()]
  const runningCount = cardList.filter((c) => c.status !== 'idle' && WORKING.has(c.status as AgentStatus)).length

  return (
    <aside className="relative flex w-[360px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="absolute right-0 top-0 h-1 w-[42px] rounded-bl-[4px] bg-lcars-violet" />

      <div className="flex items-center justify-between px-4 pb-2.5 pt-[15px]">
        <div className="flex items-center gap-2.5 text-[13px] font-semibold tracking-[0.08em] text-ink">
          <span className="h-[9px] w-[22px] rounded-[5px] bg-lcars-violet" />
          AGENTS
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-line bg-elevated p-0.5">
            <button
              onClick={() => setView('cards')}
              className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                view === 'cards' ? 'bg-active text-ink' : 'text-ink-3 hover:text-ink'
              }`}
            >
              Cards
            </button>
            <button
              onClick={() => setView('graph')}
              className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                view === 'graph' ? 'bg-active text-ink' : 'text-ink-3 hover:text-ink'
              }`}
            >
              Graph
            </button>
          </div>
          <button
            onClick={onClose}
            className="rounded px-1.5 py-0.5 text-base leading-none text-ink-3 hover:bg-hover hover:text-ink"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-line-subtle px-4 pb-[14px]">
        <button onClick={() => setSimRunning((v) => !v)} className="btn btn-sm">
          {simRunning ? 'Stop Simulate' : 'Simulate Events'}
        </button>
        <button onClick={reconnect} className="btn btn-sm">
          Reconnect
        </button>
        <span
          className={`ml-auto inline-flex items-center gap-1.5 rounded-full border px-2 py-1 font-mono text-[10.5px] ${
            bridge.state === 'connected'
              ? 'border-lcars-green/25 bg-lcars-green/[0.07] text-lcars-green'
              : bridge.state === 'connecting'
                ? 'border-lcars-amber/25 bg-lcars-amber/[0.07] text-lcars-amber'
                : bridge.state === 'error'
                  ? 'border-lcars-red/25 bg-lcars-red/[0.07] text-lcars-red'
                  : 'border-line bg-elevated text-ink-3'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              bridge.state === 'connected' ? 'bg-lcars-green' : 'bg-current'
            }`}
            style={
              bridge.state === 'connected'
                ? {
                    animation: 'softPulse 1.4s cubic-bezier(0.4,0,0.2,1) infinite',
                    boxShadow: '0 0 8px rgba(34,197,94,.65)'
                  }
                : undefined
            }
          />
          {BRIDGE_LABEL[bridge.state]}
        </span>
      </div>

      <div className="flex justify-between px-4 pb-2 pt-[11px] font-mono text-[10px] tracking-[0.06em] text-ink-3">
        <span>ACTIVE SWARM · {cards.size}</span>
        <span>{runningCount} running</span>
      </div>

      {view === 'graph' ? (
        <div className="border-b border-line-subtle px-2 pb-2">
          <AgentGraph cards={cardList} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 px-3.5 pb-3">
          {cardList.map((c) => {
            const active = WORKING.has(c.status as AgentStatus)
            const dotColor = active ? STATUS_COLOR[c.status as AgentStatus] : 'var(--color-ink-3)'
            return (
              <div
                key={c.name}
                className={`relative overflow-hidden rounded-[9px] border bg-elevated px-[11px] pb-[9px] pt-2.5 ${
                  active ? 'border-lcars-amber/30' : 'border-line'
                }`}
              >
                <span
                  className="absolute right-0 top-0 h-[5px] w-[18px] rounded-bl-[5px] opacity-85"
                  style={{ background: c.accent }}
                />
                <div className="flex items-center gap-[7px]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      background: dotColor,
                      ...(active
                        ? {
                            animation: 'softPulse 1.4s cubic-bezier(0.4,0,0.2,1) infinite',
                            boxShadow: `0 0 10px ${dotColor}`
                          }
                        : { opacity: 0.42 })
                    }}
                  />
                  <span className="text-[12.5px] font-semibold text-ink">{c.name}</span>
                </div>
                <div className="ml-[15px] mt-1.5 truncate font-mono text-[9.8px] text-ink-3">{c.model}</div>
                <span
                  className="ml-[15px] mt-2 inline-flex items-center rounded-[3px_8px_8px_3px] border-l-2 px-2 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    borderColor: dotColor,
                    color: active ? dotColor : 'var(--color-ink-2)',
                    background: active ? 'rgba(245,166,35,.07)' : 'rgba(255,255,255,.04)'
                  }}
                >
                  {c.status}
                </span>
              </div>
            )
          })}
          {cardList.length === 0 && <div className="col-span-2 px-1 py-3 text-xs text-ink-3">No agents.</div>}
        </div>
      )}

      <div className="flex min-h-[120px] flex-1 flex-col border-t border-line bg-terminal">
        <div className="flex items-center justify-between px-4 pb-2 pt-2.5 font-mono text-[10px] tracking-[0.08em] text-ink-3">
          <span>ACTIVITY FEED</span>
          <span className="text-lcars-teal">● live</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3.5 font-mono text-[10.5px] leading-[1.75]">
          {events.map((e, i) => (
            <div key={i} className="flex gap-[7px] whitespace-nowrap text-ink-2">
              <span className="text-ink-4">{new Date(e.timestamp).toLocaleTimeString()}</span>
              <span className="text-ink">{e.agentName}</span>
              <span style={{ color: STATUS_COLOR[e.status] }}>[{e.status}]</span>
              <span className="overflow-hidden text-ellipsis text-ink-3">{e.detail}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}
