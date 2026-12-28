export const IPC = {
  projectsGetRoot: 'projects:get-root',
  projectsScan: 'projects:scan',
  projectsSelectRoot: 'projects:select-root',
  projectsCreate: 'projects:create',
  projectsOpen: 'projects:open',
  terminalCreate: 'terminal:create',
  terminalWrite: 'terminal:write',
  terminalResize: 'terminal:resize',
  terminalKill: 'terminal:kill',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',
  agentEvent: 'agent:event',
  agentStartBridge: 'agent:start-bridge',
  agentStopBridge: 'agent:stop-bridge',
  agentBridgeStatus: 'agent:bridge-status',
  agentGetBridgeStatus: 'agent:get-bridge-status',
  agentList: 'agent:list',
  runsGetActive: 'runs:get-active',
  runsState: 'runs:state',
  emulatorStatus: 'emulator:status',
  emulatorLaunch: 'emulator:launch',
  emulatorStartStream: 'emulator:start-stream',
  emulatorStopStream: 'emulator:stop-stream',
  emulatorInput: 'emulator:input',
  emulatorFrame: 'emulator:frame',
  usageGet: 'usage:get-go',
  notifyGetState: 'notify:get-state',
  notifySetSettings: 'notify:set-settings',
  notifyTest: 'notify:test',
  notifyActivity: 'notify:activity',
  notifyStateChanged: 'notify:state-changed',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed'
} as const

export type AgentStatus =
  | 'thinking'
  | 'reading'
  | 'editing'
  | 'running_cmd'
  | 'waiting'
  | 'done'

export interface AgentEvent {
  sessionId: string
  agentName: string
  model: string
  status: AgentStatus
  detail: string
  timestamp: number
}

export interface BridgeStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'error'
  message: string
}

export interface AgentRosterEntry {
  id: string
  name: string
  mode: 'subagent' | 'primary' | 'all'
  model: string
}

/** A root orchestrator run that is currently executing a prompt. */
export interface ActiveAgentRun {
  sessionId: string
  agent: string
  title: string
  project: string
  directory: string
  /** Epoch ms when the run started (session.time.busy). */
  startedAt: number
}

export interface EmulatorStatus {
  sdkRoot: string | null
  isAndroidProject: boolean
  devices: string[]
  avds: string[]
  running: boolean
  adbAvailable: boolean
}

export interface EmulatorStreamInfo {
  ok: boolean
  message: string
  /** WebCodecs codec string derived from the stream's SPS, e.g. "avc1.42C032". */
  codec?: string
  /** Device screen size in pixels (from `adb shell wm size`). */
  width?: number
  height?: number
}

export interface UsageMeter {
  /** Percentage of the window's allowance already used (0–100). */
  percent: number
  /** True when the window is exhausted or the provider did not report status "ok". */
  limited: boolean
  /** Epoch milliseconds when the window resets. */
  resetsAt: number
}

export interface GoUsageWindows {
  rolling: UsageMeter
  weekly: UsageMeter
  monthly: UsageMeter
}

export interface UsagePace {
  /** Recent burn rate in percent per minute. */
  perMinute: number
  /** Minutes until the window hits 100% at the current rate (null when flat or if the window resets first). */
  minutesToLimit: number | null
  /** Minutes until the window resets. */
  minutesToReset: number
}

export interface UsagePaceMap {
  rolling: UsagePace | null
  weekly: UsagePace | null
  monthly: UsagePace | null
}

export interface GoUsageResult {
  ok: boolean
  message: string
  fetchedAt: number
  usage?: GoUsageWindows
  pace?: UsagePaceMap
}

export interface PhoneNotifySettings {
  /** Send pings when an orchestrator run finishes. */
  enabled: boolean
  /** ntfy server base URL, e.g. https://ntfy.sh */
  server: string
  /** ntfy topic the phone subscribes to (acts as the shared secret on ntfy.sh). */
  topic: string
  /** Optional ntfy access token for protected topics ('' = none). */
  token: string
  /** Minimum run duration in minutes before a finished orchestrator run pings. */
  thresholdMinutes: number
  /** Also ping when a Go usage window reaches 90% (or is exhausted). */
  usageLimitAlert: boolean
  /** Also ping when a Go usage window resets and starts a fresh period. */
  usageResetAlert: boolean
}

export interface NotifyActivity {
  at: number
  ok: boolean
  /** 'auto' = an orchestrator run finished, 'test' = Test ping, 'usage' = Go usage alert. */
  kind: 'auto' | 'test' | 'usage'
  /** Error detail when ok is false. */
  message: string
  /** Human-readable ping content, e.g. "orchestrator finished in 14m · opencode-hub". */
  summary: string
}

export interface NotifyState {
  settings: PhoneNotifySettings
  lastActivity: NotifyActivity | null
}

export type ThemeId = 'nebula' | 'voyager' | 'emerald' | 'nova'

export interface AppSettings {
  theme: ThemeId
  /** Register a login item that starts the app hidden in the tray. */
  startWithWindows: boolean
  /** Closing the window hides it to the tray instead of quitting. */
  minimizeToTray: boolean
}

export interface GitFileChange {
  /** Porcelain status code, e.g. "M", "A", "D", "??", "R". */
  status: string
  path: string
}

export interface GitInfo {
  isRepo: boolean
  branch: string | null
  dirty: boolean
  changed: number
  files: GitFileChange[]
  /** https URL of origin when it can be derived (GitHub/GitLab/...), else null. */
  webUrl: string | null
}

export interface ProjectInfo {
  name: string
  path: string
  mtime: number
  hasAgentsMd: boolean
  git: GitInfo
}

export type ProjectOpenTarget = 'explorer' | 'vscode' | 'terminal' | 'github'

export interface ProjectOpenResult {
  ok: boolean
  message: string
}

export type ShellKind = 'powershell' | 'cmd'

export interface TerminalCreateOptions {
  cwd: string
  shell: ShellKind
  autoRunOpenCode: boolean
  cols: number
  rows: number
}

export interface OpenCodeHubApi {
  projects: {
    getRoot(): Promise<string>
    scan(): Promise<ProjectInfo[]>
    selectRoot(): Promise<string | null>
    create(name: string): Promise<ProjectInfo[]>
    open(path: string, target: ProjectOpenTarget): Promise<ProjectOpenResult>
  }
  terminal: {
    create(opts: TerminalCreateOptions): Promise<string>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    kill(id: string): void
    onData(cb: (data: { id: string; data: string }) => void): () => void
    onExit(cb: (data: { id: string; exitCode: number }) => void): () => void
  }
  events: {
    startBridge(): Promise<{ ok: boolean; message: string }>
    stopBridge(): Promise<void>
    getBridgeStatus(): Promise<BridgeStatus>
    onAgentEvent(cb: (e: AgentEvent) => void): () => void
    onBridgeStatus(cb: (s: BridgeStatus) => void): () => void
    listAgents(directory: string): Promise<AgentRosterEntry[]>
  }
  runs: {
    getActive(): Promise<ActiveAgentRun[]>
    onState(cb: (runs: ActiveAgentRun[]) => void): () => void
  }
  emulator: {
    status(projectPath: string): Promise<EmulatorStatus>
    launch(avd: string): Promise<{ ok: boolean; message: string }>
    startStream(device: string): Promise<EmulatorStreamInfo>
    stopStream(): Promise<void>
    input(device: string, subcommand: string, ...args: string[]): void
    onFrame(cb: (data: Uint8Array) => void): () => void
  }
  usage: {
    get(): Promise<GoUsageResult>
  }
  notify: {
    getState(): Promise<NotifyState>
    setSettings(settings: PhoneNotifySettings): Promise<NotifyState>
    test(): Promise<NotifyActivity>
    onActivity(cb: (a: NotifyActivity) => void): () => void
    onStateChanged(cb: (settings: PhoneNotifySettings) => void): () => void
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
    onChanged(cb: (s: AppSettings) => void): () => void
  }
}
