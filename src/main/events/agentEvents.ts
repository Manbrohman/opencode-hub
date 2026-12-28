import { BrowserWindow, ipcMain } from 'electron'
import { IPC } from '@shared/types'
import type { AgentEvent, AgentRosterEntry, AgentStatus, BridgeStatus } from '@shared/types'
import { onSessionIdle } from '../notifications/phoneNotify'
import {
  getActiveRuns,
  onExecutionEnded,
  onExecutionStarted,
  setRunTrackerClient,
  syncActiveRuns
} from '../agentRuns'

function broadcast(e: AgentEvent): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.agentEvent, e)
  }
}

// Exposed for future extension (e.g. a plugin/HTTP forwarding path).
export function emitAgentEvent(e: AgentEvent): void {
  broadcast(e)
}

// ---------------------------------------------------------------------------
// @opencode/client bridge. The package is ESM-only while the main process is
// bundled as CJS, so it is loaded at runtime via dynamic import (the string
// form survives bundling). API verified against @opencode/client@2.6.7.
// ---------------------------------------------------------------------------
const dynamicImport = new Function('m', 'return import(m)') as (m: string) => Promise<any>

let abortController: AbortController | null = null
let client: any = null
let bridgeState: BridgeStatus = { state: 'disconnected', message: '' }

function setStatus(state: BridgeStatus['state'], message: string): void {
  bridgeState = { state, message }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.agentBridgeStatus, bridgeState)
  }
}

export function getBridgeStatus(): BridgeStatus {
  return bridgeState
}

export async function listAgents(directory: string): Promise<AgentRosterEntry[]> {
  if (!client) return []
  try {
    const res = await client.agent.list({ location: { directory } })
    const data: any[] = res?.data ?? []
    return data
      .filter((a) => !a.hidden && a.model != null)
      .map((a) => ({
        id: String(a.id),
        name: a.name ?? a.id,
        mode: a.mode,
        model: modelString(a.model)
      }))
  } catch {
    return []
  }
}

// Track the latest agent/model per session (they arrive as separate events).
const sessionState = new Map<string, { agent: string; model: string }>()

function modelString(model: unknown): string {
  if (!model) return 'unknown'
  if (typeof model === 'string') return model
  if (typeof model === 'object') {
    const m = model as { id?: unknown; modelID?: unknown }
    if (typeof m.id === 'string') return m.id
    if (typeof m.modelID === 'string') return m.modelID
  }
  return 'unknown'
}

function toolStatus(name: string): AgentStatus {
  const n = name.toLowerCase()
  const includes = (...keys: string[]): boolean => keys.some((k) => n.includes(k))
  if (includes('read', 'grep', 'glob', 'list', 'find', 'cat', 'ls', 'webfetch', 'websearch', 'search')) {
    return 'reading'
  }
  if (includes('edit', 'write', 'patch', 'apply', 'update', 'multiedit')) {
    return 'editing'
  }
  if (includes('bash', 'exec', 'shell', 'run', 'cmd', 'execute')) {
    return 'running_cmd'
  }
  if (includes('todo', 'task', 'plan', 'subagent')) {
    return 'thinking'
  }
  return 'thinking'
}

function toAgentEvent(sessionID: string, status: AgentStatus, detail: string): AgentEvent {
  const state = sessionState.get(sessionID)
  return {
    sessionId: sessionID,
    agentName: state?.agent ?? 'unknown',
    model: state?.model ?? 'unknown',
    status,
    detail,
    timestamp: Date.now()
  }
}

function rememberSession(sessionID: string, agent?: unknown, model?: unknown): void {
  const prev = sessionState.get(sessionID) ?? { agent: 'unknown', model: 'unknown' }
  const nextAgent = agent != null ? String(agent) : prev.agent
  const nextModel = model != null ? modelString(model) : prev.model
  sessionState.set(sessionID, { agent: nextAgent, model: nextModel })
}

// Collapse consecutive identical events per session (e.g. per-token reasoning
// deltas) so the activity feed stays readable.
const lastEmit = new Map<string, { status: AgentStatus; detail: string }>()

function emitSession(sessionID: string, status: AgentStatus, detail: string): void {
  const state = sessionState.get(sessionID)
  if (!state || state.agent === 'unknown') return
  const last = lastEmit.get(sessionID)
  if (last && last.status === status && last.detail === detail) return
  lastEmit.set(sessionID, { status, detail })
  broadcast(toAgentEvent(sessionID, status, detail))
}

// ---------------------------------------------------------------------------
// Resolve the agent/model for a session when the events don't carry them (the
// session falls back to the project's default agent). Deduplicated per session.
// ---------------------------------------------------------------------------
const enrichmentPromises = new Map<string, Promise<void>>()

function enrichSession(sessionID: string): Promise<void> {
  const cur = sessionState.get(sessionID)
  if (cur && cur.agent !== 'unknown' && cur.model !== 'unknown') return Promise.resolve()
  const existing = enrichmentPromises.get(sessionID)
  if (existing) return existing
  const p = doEnrich(sessionID).finally(() => enrichmentPromises.delete(sessionID))
  enrichmentPromises.set(sessionID, p)
  return p
}

async function doEnrich(sessionID: string): Promise<void> {
  if (!client) return
  const cur = sessionState.get(sessionID) ?? { agent: 'unknown', model: 'unknown' }
  try {
    const info = await client.session.get({ sessionID })
    let agent = cur.agent
    let model = cur.model

    if (agent === 'unknown' && info?.agent) agent = String(info.agent)
    if (model === 'unknown' && info?.model) model = modelString(info.model)

    const dir = info?.location?.directory as string | undefined

    if (agent === 'unknown' && dir) {
      const agents = await client.agent.list({ location: { directory: dir } })
      const primary = agents?.data?.find((a: any) => a.mode === 'primary' && !a.hidden)
      if (primary) {
        agent = primary.name ?? primary.id
        if (model === 'unknown' && primary.model) model = modelString(primary.model)
      }
    }

    if (model === 'unknown' && dir) {
      const md = await client.model.default({ location: { directory: dir } })
      if (md?.data?.id) model = String(md.data.id)
    }

    sessionState.set(sessionID, { agent, model })
  } catch {
    // keep defaults on any error
  }
}

async function handleEvent(event: any): Promise<void> {
  const type: string = event?.type ?? ''
  const data: any = event?.data ?? {}
  const sessionID: string | undefined = typeof data.sessionID === 'string' ? data.sessionID : undefined

  // For any session-scoped event whose agent/model are still unknown, start a
  // background enrichment (covers sessions created before the bridge connected).
  if (sessionID) void enrichSession(sessionID)

  switch (type) {
    case 'session.created': {
      if (!sessionID) break
      rememberSession(sessionID, data.agent, data.model)
      await enrichSession(sessionID)
      const s = sessionState.get(sessionID)!
      if (s.agent === 'unknown') break
      broadcast({
        sessionId: sessionID,
        agentName: s.agent,
        model: s.model,
        status: 'waiting',
        detail: 'session created',
        timestamp: Date.now()
      })
      break
    }
    case 'session.agent.selected': {
      if (!sessionID) break
      rememberSession(sessionID, data.agent)
      const s = sessionState.get(sessionID)!
      if (s.agent === 'unknown') break
      broadcast({
        sessionId: sessionID,
        agentName: s.agent,
        model: s.model,
        status: 'waiting',
        detail: `agent → ${s.agent}`,
        timestamp: Date.now()
      })
      break
    }
    case 'session.model.selected': {
      if (!sessionID) break
      rememberSession(sessionID, undefined, data.model)
      break
    }
    case 'session.reasoning.started':
      if (sessionID) emitSession(sessionID, 'thinking', 'reasoning')
      break
    case 'session.text.started':
      if (sessionID) emitSession(sessionID, 'thinking', 'responding')
      break
    case 'session.tool.input.started': {
      if (!sessionID) break
      const name = String(data.name ?? 'tool')
      emitSession(sessionID, toolStatus(name), name)
      break
    }
    case 'session.tool.success':
      if (sessionID) emitSession(sessionID, 'done', 'tool completed')
      break
    case 'session.tool.failed':
      if (sessionID) emitSession(sessionID, 'waiting', 'tool failed')
      break
    case 'session.step.ended':
      if (sessionID) emitSession(sessionID, 'done', 'step complete')
      break
    case 'session.idle':
      if (sessionID) {
        emitSession(sessionID, 'done', 'idle')
        onSessionIdle(sessionID, () => client)
        onExecutionEnded(sessionID)
      }
      break
    case 'session.status': {
      if (!sessionID) break
      if (data.status?.type === 'idle') {
        emitSession(sessionID, 'done', 'idle')
        onSessionIdle(sessionID, () => client)
        onExecutionEnded(sessionID)
      }
      break
    }
    case 'session.execution.started':
      if (sessionID) {
        emitSession(sessionID, 'thinking', 'execution started')
        onExecutionStarted(sessionID, () => client)
      }
      break
    // In this OpenCode version a finished turn ends with session.execution.*
    // (session.idle/session.status idle are not emitted), so these are the
    // end-of-run signals the phone notifier and run tracker listen to.
    case 'session.execution.succeeded':
      if (sessionID) {
        emitSession(sessionID, 'done', 'execution succeeded')
        onSessionIdle(sessionID, () => client)
        onExecutionEnded(sessionID)
      }
      break
    case 'session.execution.failed':
      if (sessionID) {
        emitSession(sessionID, 'waiting', 'execution failed')
        onSessionIdle(sessionID, () => client)
        onExecutionEnded(sessionID)
      }
      break
    case 'session.execution.interrupted':
      if (sessionID) {
        emitSession(sessionID, 'waiting', 'execution interrupted')
        onSessionIdle(sessionID, () => client)
        onExecutionEnded(sessionID)
      }
      break
    default:
      break
  }
}

export async function startBridge(): Promise<{ ok: boolean; message: string }> {
  if (abortController) return { ok: true, message: 'bridge already running' }
  const controller = new AbortController()
  abortController = controller
  setStatus('connecting', '')

  try {
    const clientMod = await dynamicImport('@opencode/client')
    const serviceMod = await dynamicImport('@opencode/client/service')
    const OpenCode = clientMod.OpenCode
    const Service = serviceMod.Service

    const endpoint = await Service.ensure()
    client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })
    setRunTrackerClient(client)
    void syncActiveRuns(client)

    void (async () => {
      try {
        for await (const event of client.event.subscribe({ signal: controller.signal })) {
          await handleEvent(event)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('[agentEvents] stream ended:', err instanceof Error ? err.message : err)
        }
      } finally {
        if (abortController === controller) {
          abortController = null
          setRunTrackerClient(null)
        }
      }
    })()

    setStatus('connected', `connected to ${endpoint.url}`)
    return { ok: true, message: `connected to ${endpoint.url}` }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    abortController = null
    setStatus('error', message)
    return { ok: false, message }
  }
}

export function stopBridge(): void {
  if (abortController) {
    abortController.abort()
    abortController = null
  }
  setRunTrackerClient(null)
  setStatus('disconnected', '')
}

export function registerEventHandlers(): void {
  ipcMain.handle(IPC.agentStartBridge, () => startBridge())
  ipcMain.handle(IPC.agentStopBridge, () => {
    stopBridge()
    return undefined
  })
  ipcMain.handle(IPC.agentGetBridgeStatus, () => getBridgeStatus())
  ipcMain.handle(IPC.agentList, (_e, directory: string) => listAgents(directory))
  ipcMain.handle(IPC.runsGetActive, () => getActiveRuns())
}
