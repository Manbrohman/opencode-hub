import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/types'
import type {
  ActiveAgentRun,
  AgentEvent,
  AppSettings,
  BridgeStatus,
  NotifyActivity,
  OpenCodeHubApi,
  PhoneNotifySettings,
  ProjectOpenTarget,
  TerminalCreateOptions
} from '@shared/types'

const api: OpenCodeHubApi = {
  projects: {
    getRoot: () => ipcRenderer.invoke(IPC.projectsGetRoot),
    scan: () => ipcRenderer.invoke(IPC.projectsScan),
    selectRoot: () => ipcRenderer.invoke(IPC.projectsSelectRoot),
    create: (name: string) => ipcRenderer.invoke(IPC.projectsCreate, name),
    open: (path: string, target: ProjectOpenTarget) => ipcRenderer.invoke(IPC.projectsOpen, path, target)
  },
  terminal: {
    create: (opts: TerminalCreateOptions) => ipcRenderer.invoke(IPC.terminalCreate, opts),
    write: (id: string, data: string) => ipcRenderer.send(IPC.terminalWrite, { id, data }),
    resize: (id: string, cols: number, rows: number) => ipcRenderer.send(IPC.terminalResize, { id, cols, rows }),
    kill: (id: string) => ipcRenderer.send(IPC.terminalKill, { id }),
    onData: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, data: { id: string; data: string }) => cb(data)
      ipcRenderer.on(IPC.terminalData, handler)
      return () => ipcRenderer.removeListener(IPC.terminalData, handler)
    },
    onExit: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, data: { id: string; exitCode: number }) => cb(data)
      ipcRenderer.on(IPC.terminalExit, handler)
      return () => ipcRenderer.removeListener(IPC.terminalExit, handler)
    }
  },
  events: {
    startBridge: () => ipcRenderer.invoke(IPC.agentStartBridge),
    stopBridge: () => ipcRenderer.invoke(IPC.agentStopBridge),
    getBridgeStatus: () => ipcRenderer.invoke(IPC.agentGetBridgeStatus),
    onAgentEvent: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, event: AgentEvent) => cb(event)
      ipcRenderer.on(IPC.agentEvent, handler)
      return () => ipcRenderer.removeListener(IPC.agentEvent, handler)
    },
    onBridgeStatus: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, status: BridgeStatus) => cb(status)
      ipcRenderer.on(IPC.agentBridgeStatus, handler)
      return () => ipcRenderer.removeListener(IPC.agentBridgeStatus, handler)
    },
    listAgents: (directory: string) => ipcRenderer.invoke(IPC.agentList, directory)
  },
  runs: {
    getActive: () => ipcRenderer.invoke(IPC.runsGetActive),
    onState: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, runs: ActiveAgentRun[]) => cb(runs)
      ipcRenderer.on(IPC.runsState, handler)
      return () => ipcRenderer.removeListener(IPC.runsState, handler)
    }
  },
  emulator: {
    status: (projectPath: string) => ipcRenderer.invoke(IPC.emulatorStatus, projectPath),
    launch: (avd: string) => ipcRenderer.invoke(IPC.emulatorLaunch, avd),
    startStream: (device: string) => ipcRenderer.invoke(IPC.emulatorStartStream, device),
    stopStream: () => ipcRenderer.invoke(IPC.emulatorStopStream),
    input: (device: string, subcommand: string, ...args: string[]) =>
      ipcRenderer.send(IPC.emulatorInput, { device, subcommand, args }),
    onFrame: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, data: Uint8Array) => cb(data)
      ipcRenderer.on(IPC.emulatorFrame, handler)
      return () => ipcRenderer.removeListener(IPC.emulatorFrame, handler)
    }
  },
  usage: {
    get: () => ipcRenderer.invoke(IPC.usageGet)
  },
  notify: {
    getState: () => ipcRenderer.invoke(IPC.notifyGetState),
    setSettings: (settings: PhoneNotifySettings) => ipcRenderer.invoke(IPC.notifySetSettings, settings),
    test: () => ipcRenderer.invoke(IPC.notifyTest),
    onActivity: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, activity: NotifyActivity) => cb(activity)
      ipcRenderer.on(IPC.notifyActivity, handler)
      return () => ipcRenderer.removeListener(IPC.notifyActivity, handler)
    },
    onStateChanged: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, settings: PhoneNotifySettings) => cb(settings)
      ipcRenderer.on(IPC.notifyStateChanged, handler)
      return () => ipcRenderer.removeListener(IPC.notifyStateChanged, handler)
    }
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    set: (patch: Partial<AppSettings>) => ipcRenderer.invoke(IPC.settingsSet, patch),
    onChanged: (cb) => {
      const handler = (_e: Electron.IpcRendererEvent, settings: AppSettings) => cb(settings)
      ipcRenderer.on(IPC.settingsChanged, handler)
      return () => ipcRenderer.removeListener(IPC.settingsChanged, handler)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
