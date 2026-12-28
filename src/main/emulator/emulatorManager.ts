import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { BrowserWindow } from 'electron'
import { IPC } from '@shared/types'
import type { EmulatorStatus, EmulatorStreamInfo } from '@shared/types'
import { AccessUnitAssembler, AnnexBParser, codecStringFromSps, nalType } from './h264'

const execFileAsync = promisify(execFile)

function findSdkRoot(): string | null {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
    'C:\\Android\\Sdk'
  ].filter((c): c is string => !!c)
  for (const c of candidates) {
    if (existsSync(join(c, 'platform-tools', 'adb.exe'))) return c
  }
  return null
}

function adbPath(sdk: string): string {
  return join(sdk, 'platform-tools', 'adb.exe')
}
function emulatorPath(sdk: string): string {
  return join(sdk, 'emulator', 'emulator.exe')
}

const ANDROID_MARKERS = [
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  'gradlew',
  'gradlew.bat',
  'local.properties',
  'android',
  'app'
]

function isAndroidProject(dir: string): boolean {
  if (!dir) return false
  for (const m of ANDROID_MARKERS) {
    if (existsSync(join(dir, m))) return true
  }
  if (existsSync(join(dir, 'app', 'build.gradle')) || existsSync(join(dir, 'app', 'build.gradle.kts'))) {
    return true
  }
  return false
}

async function listDevices(sdk: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(adbPath(sdk), ['devices'], { timeout: 5000 })
    return stdout
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('*'))
      .map((l) => l.split(/\s+/)[0])
      .filter(Boolean)
  } catch {
    return []
  }
}

async function listAvds(sdk: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(emulatorPath(sdk), ['-list-avds'], { timeout: 5000 })
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

export async function getEmulatorStatus(projectPath: string): Promise<EmulatorStatus> {
  const sdkRoot = findSdkRoot()
  if (!sdkRoot) {
    return {
      sdkRoot: null,
      isAndroidProject: false,
      devices: [],
      avds: [],
      running: false,
      adbAvailable: false
    }
  }
  const adbAvailable = existsSync(adbPath(sdkRoot))
  const [devices, avds] = await Promise.all([listDevices(sdkRoot), listAvds(sdkRoot)])
  return {
    sdkRoot,
    isAndroidProject: isAndroidProject(projectPath),
    devices,
    avds,
    running: devices.length > 0,
    adbAvailable
  }
}

export function launchEmulator(avd: string): { ok: boolean; message: string } {
  const sdkRoot = findSdkRoot()
  if (!sdkRoot) return { ok: false, message: 'Android SDK not found' }
  const emu = emulatorPath(sdkRoot)
  if (!existsSync(emu)) return { ok: false, message: 'Emulator binary not found' }
  try {
    const child = spawn(emu, ['-avd', avd], { detached: true, stdio: 'ignore' })
    child.unref()
    return { ok: true, message: `Launching ${avd}…` }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}

// --- screen streaming (adb screenrecord H.264 → WebCodecs in the renderer) ---

const STREAM_START_TIMEOUT_MS = 30000
const STREAM_BIT_RATE = '4000000'
const FALLBACK_SIZE = { width: 1080, height: 2400 }

let screenStreaming = false
let streamProc: ChildProcess | null = null
let streamRestartTimer: NodeJS.Timeout | null = null
let streamGen = 0
let pendingCancel: ((message: string) => void) | null = null

function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload)
  }
}

function devicePrefix(device: string): string[] {
  return device ? ['-s', device] : []
}

async function getDeviceSize(
  adb: string,
  device: string
): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await execFileAsync(adb, [...devicePrefix(device), 'shell', 'wm', 'size'], {
      timeout: 5000
    })
    const override = /Override size:\s*(\d+)x(\d+)/.exec(stdout)
    const physical = /Physical size:\s*(\d+)x(\d+)/.exec(stdout)
    const m = override ?? physical
    if (!m) return null
    return { width: parseInt(m[1], 10), height: parseInt(m[2], 10) }
  } catch {
    return null
  }
}

export async function startScreenStream(device: string): Promise<EmulatorStreamInfo> {
  stopScreenStream()
  const sdkRoot = findSdkRoot()
  if (!sdkRoot) return { ok: false, message: 'Android SDK not found' }
  const adb = adbPath(sdkRoot)
  if (!existsSync(adb)) return { ok: false, message: 'adb not found' }

  const gen = ++streamGen
  screenStreaming = true

  let resolveSps!: (sps: Uint8Array) => void
  let rejectWait!: (err: Error) => void
  const firstSps = new Promise<Uint8Array>((resolve, reject) => {
    resolveSps = resolve
    rejectWait = reject
  })
  firstSps.catch(() => undefined) // settled after cancellation must not go unhandled
  pendingCancel = (message) => rejectWait(new Error(message))

  const timer = setTimeout(
    () => rejectWait(new Error('Timed out waiting for H.264 video from device')),
    STREAM_START_TIMEOUT_MS
  )
  const sizePromise = getDeviceSize(adb, device)

  const launchProc = (): void => {
    if (!screenStreaming || gen !== streamGen) return
    const args = [
      ...devicePrefix(device),
      'exec-out',
      'screenrecord',
      '--output-format=h264',
      '--bit-rate',
      STREAM_BIT_RATE,
      '-'
    ]
    const child = spawn(adb, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const startedAt = Date.now()
    streamProc = child

    const parser = new AnnexBParser()
    const assembler = new AccessUnitAssembler()

    child.stdout?.on('data', (chunk: Buffer) => {
      if (gen !== streamGen) return
      for (const nal of parser.push(chunk)) {
        const type = nalType(nal)
        if (type === 7) {
          resolveSps(nal)
        }
        for (const au of assembler.push(nal)) {
          broadcast(IPC.emulatorFrame, au.data)
        }
      }
    })
    child.stderr?.on('data', (d: Buffer) => {
      const msg = d.toString().trim()
      if (msg) console.warn('[emulator] screenrecord:', msg)
    })

    let gone = false
    const onGone = (): void => {
      if (gone) return
      gone = true
      if (streamProc === child) streamProc = null
      if (!screenStreaming || gen !== streamGen) return
      // screenrecord stops after its ~3 minute limit; relaunch to keep streaming.
      // Back off if it exits immediately (e.g. the device went away).
      const quickExit = Date.now() - startedAt < 2000
      streamRestartTimer = setTimeout(() => {
        streamRestartTimer = null
        launchProc()
      }, quickExit ? 2000 : 300)
    }
    child.on('exit', onGone)
    child.on('error', (err) => {
      console.error('[emulator] screenrecord failed:', err.message)
      onGone()
    })
  }

  launchProc()

  try {
    const sps = await firstSps
    const codec = codecStringFromSps(sps)
    if (!codec) throw new Error('Could not derive H.264 codec from SPS')
    const size = await sizePromise
    if (gen !== streamGen) return { ok: false, message: 'stream stopped' }
    const { width, height } = size ?? FALLBACK_SIZE
    return { ok: true, message: 'stream started', codec, width, height }
  } catch (err) {
    if (gen === streamGen) {
      pendingCancel = null
      stopScreenStream()
    }
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
    if (gen === streamGen) pendingCancel = null
  }
}

export function stopScreenStream(): void {
  screenStreaming = false
  streamGen++
  if (pendingCancel) {
    const cancel = pendingCancel
    pendingCancel = null
    cancel('stream stopped')
  }
  if (streamRestartTimer) {
    clearTimeout(streamRestartTimer)
    streamRestartTimer = null
  }
  if (streamProc) {
    const child = streamProc
    streamProc = null
    try {
      child.kill()
    } catch {
      // already gone
    }
  }
}

export function sendInput(device: string, subcommand: string, ...args: string[]): void {
  const sdkRoot = findSdkRoot()
  if (!sdkRoot) return
  const adb = adbPath(sdkRoot)
  const fullArgs = device
    ? ['-s', device, 'shell', 'input', subcommand, ...args]
    : ['shell', 'input', subcommand, ...args]
  spawn(adb, fullArgs, { stdio: 'ignore' })
}
