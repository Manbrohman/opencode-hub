import { useEffect, useState } from 'react'
import ProjectsSidebar from './components/ProjectsSidebar'
import TerminalPane from './components/TerminalPane'
import EmulatorPanel from './components/EmulatorPanel'
import AgentVisualizer from './components/AgentVisualizer'
import GoUsageMeters from './components/GoUsageMeters'
import SettingsMenu, { applyTheme } from './components/SettingsMenu'
import RunTimer from './components/RunTimer'
import type { ProjectInfo } from '@shared/types'

export default function App(): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [root, setRoot] = useState<string>('')
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null)
  const [showVisualizer, setShowVisualizer] = useState(true)
  const [projectsCollapsed, setProjectsCollapsed] = useState(false)

  const refresh = async (): Promise<void> => {
    const [r, p] = await Promise.all([window.api.projects.getRoot(), window.api.projects.scan()])
    setRoot(r)
    setProjects(p)
  }

  useEffect(() => {
    refresh()
    let alive = true
    window.api.settings
      .get()
      .then((s) => {
        if (alive) applyTheme(s.theme)
      })
      .catch(() => {
        /* keep default theme */
      })
    const off = window.api.settings.onChanged((s) => applyTheme(s.theme))
    return () => {
      alive = false
      off()
    }
  }, [])

  return (
    <div className="flex h-full flex-col bg-void text-ink">
      <header className="relative z-10 flex h-[46px] shrink-0 items-center justify-between border-b border-line bg-panel pr-3.5">
        <div className="flex h-full items-center gap-3">
          <div className="relative h-full w-[22px] shrink-0 rounded-tr-[14px] bg-lcars-amber">
            <div className="absolute -right-2 bottom-[9px] top-[9px] w-1 rounded-sm bg-lcars-blue opacity-85" />
          </div>
          <div className="ml-2.5 grid h-6 w-6 place-items-center rounded-md border-[1.5px] border-lcars-amber font-mono text-xs font-semibold text-lcars-amber">
            ⌘
          </div>
          <div className="text-sm font-semibold tracking-wide text-ink">OpenCode Hub</div>
          <GoUsageMeters />
          <RunTimer />
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-2 font-mono text-[10px] text-ink-3 xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-lcars-teal" />
            {projects.length} folders indexed
          </div>
          <SettingsMenu />
          <button onClick={() => setProjectsCollapsed((v) => !v)} className="btn">
            {projectsCollapsed ? 'Show Projects' : 'Hide Projects'}
          </button>
          <button onClick={() => setShowVisualizer((v) => !v)} className="btn btn-amber">
            {showVisualizer ? 'Hide Agents' : 'Show Agents'}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <ProjectsSidebar
          root={root}
          projects={projects}
          activePath={activeProject?.path ?? null}
          collapsed={projectsCollapsed}
          onToggleCollapse={() => setProjectsCollapsed((v) => !v)}
          onSelect={setActiveProject}
          onSelectRoot={async () => {
            await window.api.projects.selectRoot()
            await refresh()
          }}
          onRefresh={refresh}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          <TerminalPane project={activeProject} />
        </main>

        <EmulatorPanel projectPath={activeProject?.path ?? null} />

        {showVisualizer && (
          <AgentVisualizer
            projectPath={activeProject?.path ?? null}
            onClose={() => setShowVisualizer(false)}
          />
        )}
      </div>
    </div>
  )
}
