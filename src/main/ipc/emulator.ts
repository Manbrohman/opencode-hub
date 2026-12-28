import { ipcMain } from 'electron'
import { IPC } from '@shared/types'
import {
  getEmulatorStatus,
  launchEmulator,
  startScreenStream,
  stopScreenStream,
  sendInput
} from '../emulator/emulatorManager'

export function registerEmulatorHandlers(): void {
  ipcMain.handle(IPC.emulatorStatus, (_e, projectPath: string) => getEmulatorStatus(projectPath))
  ipcMain.handle(IPC.emulatorLaunch, (_e, avd: string) => launchEmulator(avd))
  ipcMain.handle(IPC.emulatorStartStream, (_e, device: string) => startScreenStream(device))
  ipcMain.handle(IPC.emulatorStopStream, () => {
    stopScreenStream()
    return undefined
  })
  ipcMain.on(
    IPC.emulatorInput,
    (_e, { device, subcommand, args }: { device: string; subcommand: string; args: string[] }) => {
      sendInput(device, subcommand, ...args)
    }
  )
}
