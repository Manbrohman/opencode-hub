import { useEffect, useRef, useState } from 'react'
import type { ProjectInfo, ProjectOpenTarget } from '@shared/types'
import { announcePopover, onOtherPopover } from '../lib/popover'

interface Props {
  root: string
  projects: ProjectInfo[]
  activePath: string | null
  collapsed: boolean
  onToggleCollapse: () => void
  onSelect: (p: ProjectInfo) => void
  onSelectRoot: () => void
  onRefresh: () => void
}

function fileStatusTone(status: string): string {
  if (status === '??' || status === 'A?' || status.includes('?')) return 'text-lcars-teal'
  if (status.includes('D')) return 'text-danger'
  if (status.includes('A')) return 'text-lcars-green'
  if (status.includes('R')) return 'text-lcars-violet'
  if (status.includes('M')) return 'text-warn'
  return 'text-ink-2'
}

const ICON = { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

function IconButton({
  title,
  onClick,
  children
}: {
  title: string
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex h-[21px] w-[21px] shrink-0 items-center justify-center rounded border border-line bg-panel text-ink-3 transition-colors hover:border-line-strong hover:text-ink"
    >
      {children}
    </button>
  )
}

interface GitPopover {
  path: string
  left: number
  top: number
}

export default function ProjectsSidebar({
  root,
  projects,
  activePath,
  collapsed,
  onToggleCollapse,
  onSelect,
  onSelectRoot,
  onRefresh
}: Props): React.JSX.Element {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null)
  const [gitPopover, setGitPopover] = useState<GitPopover | null>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => onOtherPopover('git', () => setGitPopover(null)), [])

  useEffect(() => {
    if (!gitPopover) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setGitPopover(null)
    }
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (popoverRef.current && popoverRef.current.contains(target)) return
      if ((target as HTMLElement).closest?.('[data-git-badge]')) return
      setGitPopover(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [gitPopover])

  // Close the popover if its project disappeared after a refresh.
  useEffect(() => {
    if (gitPopover && !projects.some((p) => p.path === gitPopover.path)) setGitPopover(null)
  }, [projects, gitPopover])

  const createProject = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed) return
    setError('')
    try {
      await window.api.projects.create(trimmed)
      setName('')
      setCreating(false)
      onRefresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const openQuick = async (p: ProjectInfo, target: ProjectOpenTarget): Promise<void> => {
    try {
      const res = await window.api.projects.open(p.path, target)
      if (!res.ok) setNotice({ text: `${p.name}: ${res.message}`, tone: 'err' })
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), tone: 'err' })
    }
  }

  const toggleGitPopover = (e: React.MouseEvent<HTMLButtonElement>, p: ProjectInfo): void => {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    if (gitPopover?.path === p.path) {
      setGitPopover(null)
      return
    }
    const width = 268
    const estHeight = Math.min(320, 118 + Math.min(p.git.files.length, 9) * 20)
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.right - width))
    let top = rect.bottom + 6
    if (top + estHeight > window.innerHeight - 8) top = Math.max(8, rect.top - estHeight - 6)
    announcePopover('git')
    setGitPopover({ path: p.path, left, top })
    // Refresh project data so the file list is current.
    onRefresh()
  }

  const popProject = gitPopover ? projects.find((p) => p.path === gitPopover.path) ?? null : null

  return (
    <aside
      className={`relative flex shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 ${
        collapsed ? 'w-12 items-center' : 'w-[280px]'
      }`}
    >
      {collapsed ? (
        <>
          <button
            onClick={onToggleCollapse}
            className="mt-3 flex h-6 w-6 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            title="Expand projects"
          >
            ▸
          </button>
          <div className="mt-3 flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto px-1.5 pb-3">
            {projects.map((p) => (
              <button
                key={p.path}
                onClick={() => onSelect(p)}
                title={`${p.name}\n${p.path}`}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold uppercase transition-colors ${
                  activePath === p.path
                    ? 'bg-lcars-amber/15 text-lcars-amber'
                    : 'text-ink-3 hover:bg-hover hover:text-ink'
                }`}
              >
                {p.name.charAt(0)}
              </button>
            ))}
            {projects.length === 0 && <div className="text-[9px] text-ink-4">—</div>}
          </div>
          <div className="pb-3 font-mono text-[9px] text-ink-4">{projects.length}</div>
        </>
      ) : (
        <>
          <div className="absolute left-0 top-0 h-[74px] w-[3px] rounded-br-[3px] bg-lcars-blue" />
          <button
            onClick={onToggleCollapse}
            className="absolute -right-[11px] top-1/2 z-10 flex h-[22px] w-[22px] -translate-y-1/2 items-center justify-center rounded-full border border-line bg-elevated text-[10px] leading-none text-ink-3 transition-colors hover:text-ink"
            title="Collapse projects"
          >
            ◂
          </button>

          <div className="border-b border-line-subtle px-4 pb-3.5 pt-[18px]">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-3">
              Projects Root
            </div>
            <div className="mt-[7px] flex items-center gap-[7px] font-mono text-[13px] text-ink">
              <span className="text-lcars-amber">▣</span>
              <span className="truncate" title={root}>
                {root || '—'}
              </span>
            </div>
            <div className="mt-[14px] flex gap-1.5">
              <button onClick={onSelectRoot} className="btn btn-sm">
                Select Root
              </button>
              <button onClick={onRefresh} className="btn btn-sm">
                Refresh
              </button>
              <button
                onClick={() => {
                  setCreating((v) => !v)
                  setError('')
                }}
                className="btn btn-sm"
              >
                New
              </button>
            </div>

            {creating && (
              <div className="mt-2.5">
                <div className="flex gap-1.5">
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') createProject()
                      if (e.key === 'Escape') {
                        setCreating(false)
                        setName('')
                      }
                    }}
                    placeholder="folder name"
                    className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-2.5 py-1.5 font-mono text-xs text-ink outline-none placeholder:text-ink-4 focus:border-line-strong"
                  />
                  <button
                    onClick={createProject}
                    className="rounded-md bg-lcars-amber px-2.5 py-1.5 text-xs font-medium text-black transition hover:brightness-110"
                  >
                    Create
                  </button>
                </div>
                {error && <div className="mt-1.5 text-[11px] text-danger">{error}</div>}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between px-4 pb-2 pt-[11px] font-mono text-[10px] text-ink-3">
            <span>LOCAL FOLDERS</span>
            <span>{String(projects.length).padStart(2, '0')}</span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {projects.length === 0 && (
              <div className="px-3 py-3 text-xs text-ink-3">
                No folders found. Pick a projects root or create one.
              </div>
            )}
            {projects.map((p) => (
              <div
                key={p.path}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(p)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect(p)
                  }
                }}
                className={`group relative mb-2 block w-full cursor-pointer overflow-hidden rounded-[5px] border px-3 pb-0 pt-2.5 text-left transition-colors ${
                  activePath === p.path
                    ? 'border-line-strong bg-active'
                    : 'border-line-subtle bg-elevated/60 hover:border-line hover:bg-elevated'
                }`}
              >
                {activePath === p.path && (
                  <span className="absolute bottom-0 left-0 top-0 w-[3px] bg-lcars-amber" />
                )}
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex min-w-0 items-center gap-[7px] text-[13px] font-semibold text-ink">
                    <span
                      className={`font-mono text-xs ${activePath === p.path ? 'text-lcars-amber' : 'text-ink-3'}`}
                    >
                      ▸
                    </span>
                    <span className="truncate">{p.name}</span>
                  </span>
                  {p.hasAgentsMd && (
                    <span className="shrink-0 rounded-[3px] border border-lcars-amber/35 bg-lcars-amber/10 px-[5px] py-[1px] font-mono text-[9px] font-semibold tracking-[0.05em] text-lcars-amber">
                      AGENTS
                    </span>
                  )}
                </div>
                <div className="ml-5 mt-1 truncate font-mono text-[10.5px] text-ink-3" title={p.path}>
                  {p.path}
                </div>
                <div className="-mx-3 mt-2 flex items-center gap-[5px] border-t border-line-subtle bg-panel/40 px-3 py-1.5">
                  {p.git.isRepo ? (
                    <button
                      type="button"
                      data-git-badge
                      onClick={(e) => toggleGitPopover(e, p)}
                      title="Show working tree"
                      className={`min-w-0 truncate rounded border px-1.5 py-px font-mono text-[10px] transition-colors ${
                        p.git.dirty
                          ? 'border-warn/25 bg-warn/[0.07] text-warn hover:border-warn/60'
                          : 'border-ok/25 bg-ok/[0.06] text-ok hover:border-ok/60'
                      }`}
                    >
                      ⎇ {p.git.branch ?? 'HEAD'} · {p.git.dirty ? `${p.git.changed} change${p.git.changed === 1 ? '' : 's'}` : 'clean'}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded border border-line px-1.5 py-px font-mono text-[10px] text-ink-4">
                      not a repo
                    </span>
                  )}
                  <span className="ml-auto flex shrink-0 items-center gap-[3px] opacity-70 transition-opacity group-hover:opacity-100">
                    <IconButton
                      title="Open in Explorer"
                      onClick={(e) => {
                        e.stopPropagation()
                        void openQuick(p, 'explorer')
                      }}
                    >
                      <svg {...ICON}>
                        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      </svg>
                    </IconButton>
                    <IconButton
                      title="Open in VS Code"
                      onClick={(e) => {
                        e.stopPropagation()
                        void openQuick(p, 'vscode')
                      }}
                    >
                      <svg {...ICON}>
                        <polyline points="16 18 22 12 16 6" />
                        <polyline points="8 6 2 12 8 18" />
                      </svg>
                    </IconButton>
                    <IconButton
                      title="Open in Windows Terminal"
                      onClick={(e) => {
                        e.stopPropagation()
                        void openQuick(p, 'terminal')
                      }}
                    >
                      <svg {...ICON}>
                        <polyline points="4 17 10 11 4 5" />
                        <line x1="12" y1="19" x2="20" y2="19" />
                      </svg>
                    </IconButton>
                    {p.git.webUrl && (
                      <IconButton
                        title={`Open ${p.git.webUrl}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          void openQuick(p, 'github')
                        }}
                      >
                        <svg {...ICON}>
                          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                        </svg>
                      </IconButton>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {notice && (
            <div
              className={`mx-3 mb-2 rounded-md border px-2.5 py-1.5 font-mono text-[10px] leading-[1.5] ${
                notice.tone === 'err'
                  ? 'border-danger/40 bg-danger/10 text-danger'
                  : 'border-ok/40 bg-ok/10 text-ok'
              }`}
            >
              {notice.text}
            </div>
          )}

          <div className="flex justify-between border-t border-line-subtle px-4 py-2.5 font-mono text-[10px] text-ink-3">
            <span>git watcher: live</span>
            <span>v0.1.0</span>
          </div>
        </>
      )}

      {gitPopover && popProject && (
        <div
          ref={popoverRef}
          className="fixed z-50 rounded-lg border border-line-strong bg-panel p-3 shadow-2xl"
          style={{ left: gitPopover.left, top: gitPopover.top, width: 268 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-[9.5px] tracking-[0.08em] text-ink-3">
              <span className="h-[8px] w-[16px] rounded-[4px] bg-lcars-blue" />
              WORKING TREE
            </div>
            <button
              type="button"
              onClick={() => setGitPopover(null)}
              aria-label="Close working tree"
              className="rounded px-1 text-sm leading-none text-ink-3 hover:text-ink"
            >
              ✕
            </button>
          </div>
          <div className="mt-1.5 truncate text-[12px] font-semibold text-ink">{popProject.name}</div>
          <div className="mt-0.5 font-mono text-[10px] text-ink-2">
            ⎇ {popProject.git.branch ?? 'HEAD'} ·{' '}
            {popProject.git.dirty
              ? `${popProject.git.changed} change${popProject.git.changed === 1 ? '' : 's'}`
              : 'working tree clean'}
          </div>

          {popProject.git.files.length > 0 ? (
            <div className="mt-2 max-h-[170px] space-y-0.5 overflow-y-auto pr-1">
              {popProject.git.files.map((f, i) => (
                <div key={i} className="flex items-center gap-2 font-mono text-[10px]" title={`${f.status} ${f.path}`}>
                  <span className={`w-[20px] shrink-0 text-center ${fileStatusTone(f.status)}`}>{f.status}</span>
                  <span className="truncate text-ink-2">{f.path}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-2 font-mono text-[10px] text-ink-3">No modified or untracked files.</div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line-subtle pt-2">
            <button type="button" onClick={() => void openQuick(popProject, 'explorer')} className="btn btn-sm">
              Explorer
            </button>
            <button type="button" onClick={() => void openQuick(popProject, 'vscode')} className="btn btn-sm">
              VS Code
            </button>
            {popProject.git.webUrl && (
              <button type="button" onClick={() => void openQuick(popProject, 'github')} className="btn btn-sm">
                Open on GitHub
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  )
}
