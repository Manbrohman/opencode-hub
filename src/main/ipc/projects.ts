import { ipcMain, dialog, shell, BrowserWindow } from 'electron'
import { readdirSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { join, basename } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { getConfig, setProjectsRoot } from '../config'
import { IPC } from '@shared/types'
import type {
  GitFileChange,
  GitInfo,
  ProjectInfo,
  ProjectOpenResult,
  ProjectOpenTarget
} from '@shared/types'

const execFileAsync = promisify(execFile)

function toWebUrl(remote: string): string | null {
  const r = String(remote ?? '').trim()
  if (!r) return null
  let url: string
  // git@github.com:owner/repo.git  /  ssh://git@host/owner/repo.git
  const scp = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+?)(?:\.git)?\/?$/i.exec(r)
  if (scp) {
    url = `https://${scp[1]}/${scp[2]}`
  } else if (/^https?:\/\//i.test(r)) {
    url = r.replace(/\.git\/?$/i, '').replace(/\/+$/, '')
  } else if (/^git:\/\//i.test(r)) {
    url = r.replace(/^git:\/\//i, 'https://').replace(/\.git\/?$/i, '').replace(/\/+$/, '')
  } else {
    return null
  }
  return /^https?:\/\/[^\s/]+/i.test(url) ? url : null
}

async function gitStatus(dir: string): Promise<GitInfo> {
  const isRepo = existsSync(join(dir, '.git'))
  if (!isRepo) return { isRepo: false, branch: null, dirty: false, changed: 0, files: [], webUrl: null }
  try {
    const [branchRes, statusRes] = await Promise.all([
      execFileAsync('git', ['-C', dir, 'branch', '--show-current'], { timeout: 5000 }),
      execFileAsync('git', ['-C', dir, 'status', '--porcelain'], { timeout: 5000 })
    ])
    let remote = ''
    try {
      remote = (await execFileAsync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { timeout: 5000 })).stdout
    } catch {
      // no origin remote
    }
    const branch = branchRes.stdout.trim() || null
    const files: GitFileChange[] = statusRes.stdout
      .split(/\r?\n/)
      .filter((line) => line.length > 2)
      .map((line) => {
        const status = line.slice(0, 2).trim() || '?'
        let path = line.slice(3).trim()
        if (path.includes(' -> ')) path = path.split(' -> ').pop() ?? path
        if (path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1)
        return { status, path }
      })
    return {
      isRepo: true,
      branch,
      dirty: files.length > 0,
      changed: files.length,
      files,
      webUrl: toWebUrl(remote)
    }
  } catch {
    return { isRepo: true, branch: null, dirty: false, changed: 0, files: [], webUrl: null }
  }
}

// Cache / tool folders that live inside a projects root but are never projects
// themselves. Dot- and double-underscore-prefixed folders are skipped too.
const IGNORED_DIR_NAMES = new Set([
  'node_modules',
  'venv',
  'system volume information',
  '$recycle.bin',
  'thumbs.db'
])

function isProjectDirName(name: string): boolean {
  if (!name) return false
  if (name.startsWith('.') || name.startsWith('__')) return false
  return !IGNORED_DIR_NAMES.has(name.toLowerCase())
}

export async function scanProjects(root: string): Promise<ProjectInfo[]> {
  let dirs: string[] = []
  try {
    dirs = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && isProjectDirName(d.name))
      .map((d) => join(root, d.name))
  } catch {
    return []
  }

  const sorted = dirs.sort((a, b) => basename(a).localeCompare(basename(b)))

  return Promise.all(
    sorted.map(async (p) => {
      let mtime = 0
      try {
        mtime = statSync(p).mtimeMs
      } catch {
        // ignore
      }
      const git = await gitStatus(p)
      return {
        name: basename(p),
        path: p,
        mtime,
        hasAgentsMd: existsSync(join(p, 'AGENTS.md')),
        git
      }
    })
  )
}

// ---------------------------------------------------------------------------
// Quick actions: open a project folder in Explorer / VS Code / a terminal / its
// remote repository in the browser.
// ---------------------------------------------------------------------------

function vscodeCandidates(): string[] {
  const out: string[] = []
  if (process.env.LOCALAPPDATA) out.push(join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'))
  if (process.env.ProgramFiles) out.push(join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe'))
  if (process.env['ProgramFiles(x86)']) {
    out.push(join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'Code.exe'))
  }
  return out
}

export async function openProjectPath(projectPath: string, target: ProjectOpenTarget): Promise<ProjectOpenResult> {
  if (!projectPath || !existsSync(projectPath)) return { ok: false, message: 'Folder no longer exists' }
  try {
    switch (target) {
      case 'explorer': {
        const err = await shell.openPath(projectPath)
        return err ? { ok: false, message: err } : { ok: true, message: '' }
      }
      case 'vscode': {
        const exe = vscodeCandidates().find((p) => existsSync(p))
        if (exe) {
          spawn(exe, [projectPath], { detached: true, stdio: 'ignore' }).unref()
          return { ok: true, message: '' }
        }
        const uri = 'vscode://file/' + encodeURI(projectPath.replace(/\\/g, '/'))
        await shell.openExternal(uri)
        return { ok: true, message: '' }
      }
      case 'terminal': {
        const wtOk = await new Promise<boolean>((resolve) => {
          try {
            const child = spawn('wt.exe', ['-d', projectPath], { detached: true, stdio: 'ignore' })
            child.once('error', () => resolve(false))
            child.once('spawn', () => {
              child.unref()
              resolve(true)
            })
          } catch {
            resolve(false)
          }
        })
        if (wtOk) return { ok: true, message: '' }
        const quoted = projectPath.replace(/'/g, "''")
        spawn('powershell.exe', ['-NoExit', '-Command', `Set-Location -LiteralPath '${quoted}'`], {
          detached: true,
          stdio: 'ignore',
          cwd: projectPath
        }).unref()
        return { ok: true, message: '' }
      }
      case 'github': {
        let remote = ''
        try {
          remote = (await execFileAsync('git', ['-C', projectPath, 'remote', 'get-url', 'origin'], { timeout: 5000 })).stdout
        } catch {
          // no remote
        }
        const url = toWebUrl(remote)
        if (!url) return { ok: false, message: 'No origin remote found' }
        await shell.openExternal(url)
        return { ok: true, message: '' }
      }
      default:
        return { ok: false, message: 'Unknown open target' }
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}

export function registerProjectHandlers(): void {
  ipcMain.handle(IPC.projectsGetRoot, () => getConfig().projectsRoot)

  ipcMain.handle(IPC.projectsScan, () => scanProjects(getConfig().projectsRoot))

  ipcMain.handle(IPC.projectsCreate, (_e, name: string) => {
    const root = getConfig().projectsRoot
    const safe = String(name ?? '').trim()
    if (!safe) throw new Error('Project name is required')
    if (safe.includes('..') || /[<>:"/\\|?*]/.test(safe)) {
      throw new Error('Invalid project name')
    }
    const target = join(root, safe)
    if (existsSync(target)) throw new Error(`"${safe}" already exists`)
    mkdirSync(target)
    return scanProjects(root)
  })

  ipcMain.handle(IPC.projectsSelectRoot, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = await dialog.showOpenDialog(win!, {
      title: 'Select Projects Root Folder',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const root = result.filePaths[0]
    setProjectsRoot(root)
    return root
  })

  ipcMain.handle(IPC.projectsOpen, (_e, projectPath: string, target: ProjectOpenTarget) =>
    openProjectPath(String(projectPath ?? ''), target)
  )
}
