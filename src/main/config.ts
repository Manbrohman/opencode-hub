import { app } from 'electron'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppSettings, PhoneNotifySettings, ThemeId } from '@shared/types'

interface AppConfig {
  projectsRoot: string
  theme?: ThemeId
  startWithWindows?: boolean
  minimizeToTray?: boolean
  phoneNotify?: Partial<PhoneNotifySettings>
}

const DEFAULT_CONFIG: AppConfig = {
  projectsRoot: 'C:\\Projects'
}

const THEMES: ThemeId[] = ['nebula', 'voyager', 'emerald', 'nova']

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'nebula',
  startWithWindows: false,
  minimizeToTray: true
}

const DEFAULT_NOTIFY: PhoneNotifySettings = {
  enabled: false,
  server: 'https://ntfy.sh',
  topic: '',
  token: '',
  thresholdMinutes: 10,
  usageLimitAlert: true,
  usageResetAlert: true
}

let cached: AppConfig | null = null

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

export function getConfig(): AppConfig {
  if (cached) return cached
  const p = configPath()
  try {
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, 'utf-8')) as Partial<AppConfig>
      cached = { ...DEFAULT_CONFIG, ...raw }
    } else {
      cached = { ...DEFAULT_CONFIG }
    }
  } catch {
    cached = { ...DEFAULT_CONFIG }
  }
  return cached
}

function saveConfig(cfg: AppConfig): void {
  cached = cfg
  try {
    writeFileSync(configPath(), JSON.stringify(cfg, null, 2), 'utf-8')
  } catch {
    // best-effort persistence; never block the UI on it
  }
}

export function setProjectsRoot(root: string): AppConfig {
  const cfg: AppConfig = { ...getConfig(), projectsRoot: root }
  saveConfig(cfg)
  return cfg
}

// ---------------------------------------------------------------------------
// App settings (theme, startup / tray)
// ---------------------------------------------------------------------------

export function getAppSettings(): AppSettings {
  const cfg = getConfig()
  return {
    theme: THEMES.includes(cfg.theme as ThemeId) ? (cfg.theme as ThemeId) : DEFAULT_SETTINGS.theme,
    startWithWindows: cfg.startWithWindows === true,
    minimizeToTray: cfg.minimizeToTray !== false
  }
}

export function setAppSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getAppSettings(), ...patch }
  const clean: AppSettings = {
    theme: THEMES.includes(next.theme) ? next.theme : DEFAULT_SETTINGS.theme,
    startWithWindows: next.startWithWindows === true,
    minimizeToTray: next.minimizeToTray !== false
  }
  saveConfig({ ...getConfig(), ...clean })
  return clean
}

// ---------------------------------------------------------------------------
// Phone pings (ntfy)
// ---------------------------------------------------------------------------

// base64url chars (A-Z a-z 0-9 - _) are all valid ntfy topic characters;
// 12 random chars ≈ 72 bits so the public topic is effectively a secret.
export function generateNtfyTopic(): string {
  return `ochub-${randomBytes(9).toString('base64url')}`
}

function sanitizeTopic(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)
}

function sanitizeServer(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_NOTIFY.server
  const trimmed = value.trim().replace(/\/+$/, '')
  return /^https?:\/\/[^\s/]+/i.test(trimmed) ? trimmed : DEFAULT_NOTIFY.server
}

function clampThreshold(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_NOTIFY.thresholdMinutes
  return Math.min(720, Math.max(1, Math.round(n)))
}

function normalizeNotify(raw: Partial<PhoneNotifySettings> | undefined): PhoneNotifySettings {
  const src = raw ?? {}
  return {
    enabled: src.enabled === true,
    server: sanitizeServer(src.server ?? DEFAULT_NOTIFY.server),
    topic: sanitizeTopic(src.topic) || generateNtfyTopic(),
    token: typeof src.token === 'string' ? src.token.trim() : '',
    thresholdMinutes: clampThreshold(src.thresholdMinutes ?? DEFAULT_NOTIFY.thresholdMinutes),
    usageLimitAlert: src.usageLimitAlert !== false,
    usageResetAlert: src.usageResetAlert !== false
  }
}

export function getPhoneNotifySettings(): PhoneNotifySettings {
  const cfg = getConfig()
  const settings = normalizeNotify(cfg.phoneNotify)
  if (!cfg.phoneNotify?.topic) {
    // First run: mint a random topic and persist it so the phone can subscribe to it.
    saveConfig({ ...cfg, phoneNotify: settings })
  }
  return settings
}

export function setPhoneNotifySettings(next: PhoneNotifySettings): PhoneNotifySettings {
  const clean = normalizeNotify(next)
  saveConfig({ ...getConfig(), phoneNotify: clean })
  return clean
}
