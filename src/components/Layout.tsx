import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { EXAM_LIST } from '../content/exams'
import type { ExamConfig } from '../content/types'
import { useOptionalExam } from '../lib/examContext'
import { dueKeys } from '../lib/srs'
import { setSettings, type Theme, useExamState, useSettings } from '../lib/store'

const NAV = [
  { to: '', label: 'Dashboard', end: true },
  { to: '/study', label: 'Study' },
  { to: '/practice', label: 'Practice' },
  { to: '/exam', label: 'Mock exam' },
  { to: '/review', label: 'Review' },
  { to: '/traps', label: 'Trap Radar' },
  { to: '/labs', label: 'Labs' },
  { to: '/strategy', label: 'Strategy' },
  { to: '/about', label: 'About' },
]

function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSettings().theme ?? 'system'
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && !!mq?.matches)
      document.documentElement.classList.toggle('dark', dark)
    }
    apply()
    mq?.addEventListener?.('change', apply)
    return () => mq?.removeEventListener?.('change', apply)
  }, [theme])
  return [theme, (t) => setSettings((s) => ({ ...s, theme: t }))]
}

/** Same section in the other exam: /p/practice → /f/practice; ids that differ per exam fall back to the list. */
export function switchPath(pathname: string, to: ExamConfig['key']): string {
  const section = pathname.split('/')[2]
  return section ? `/${to}/${section}` : `/${to}`
}

function ExamSwitcher({ current }: { current: ExamConfig }) {
  const location = useLocation()
  return (
    <div className="flex rounded-md border border-line p-0.5 text-xs font-semibold" role="group" aria-label="Exam">
      {EXAM_LIST.map((e) => (
        <Link
          key={e.key}
          to={switchPath(location.pathname, e.key)}
          aria-current={e.key === current.key ? 'page' : undefined}
          title={`${e.meta.name} (${e.meta.code})`}
          className={`rounded px-2 py-1 ${e.key === current.key ? 'bg-accent text-white dark:text-[#10202c]' : 'text-muted hover:text-ink'}`}
        >
          {e.meta.code}
        </Link>
      ))}
    </div>
  )
}

export function Layout() {
  const exam = useOptionalExam()
  const [theme, setTheme] = useTheme()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const due = useExamState(exam?.key ?? 'p', (s) => dueKeys(s.srs).length)
  const inExam = useExamState(exam?.key ?? 'p', (s) => !!s.currentExam && !s.currentExam.submittedAt)
  const nav = exam ? NAV.map((n) => ({ ...n, to: `/${exam.key}${n.to}` })) : []

  useEffect(() => {
    setOpen(false)
    window.scrollTo?.(0, 0)
  }, [location.pathname])

  const nextTheme: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-xs font-bold text-white dark:text-[#10202c]">
              CA
            </span>
            <span className="hidden sm:inline">Claude Architect Study</span>
          </NavLink>
          {exam && <ExamSwitcher current={exam} />}
          <nav className="ml-2 hidden flex-wrap gap-1 xl:flex" aria-label="Main">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>
                {n.label}
                {n.label === 'Review' && due > 0 && <span className="ml-1.5 rounded-full bg-accent px-1.5 text-xs text-white dark:text-[#10202c]">{due}</span>}
                {n.label === 'Mock exam' && inExam && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-warn" title="Exam in progress" />}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button className="btn px-3" onClick={() => setTheme(nextTheme[theme])} aria-label={`Theme: ${theme}. Change theme`} title={`Theme: ${theme}`}>
              {theme === 'dark' ? '☾' : theme === 'light' ? '☀' : '◐'}
            </button>
            {exam && <button className="btn px-3 xl:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
              ☰
            </button>}
          </div>
        </div>
        {open && (
          <nav className="flex flex-col gap-1 border-t border-line px-4 py-2 xl:hidden" aria-label="Mobile">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>
                {n.label}
                {n.label === 'Review' && due > 0 && <span className="ml-1.5 text-accent">({due} due)</span>}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-muted">
        Unofficial study aid. Not affiliated with or endorsed by Anthropic. All questions are original practice items, not exam content.
      </footer>
    </div>
  )
}
