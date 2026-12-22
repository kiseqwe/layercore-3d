import { useState } from 'react'
import { CheckCircle2, ClipboardCheck, Trash2 } from 'lucide-react'
import type { BugReport, BugSeverity, BugStatus } from '../types'

interface BugTrackerViewProps {
  bugs: BugReport[]
  onCreateBug: (payload: {
    title: string
    module: string
    severity: BugSeverity
    description: string
    reporter: string
  }) => Promise<BugReport>
  onChangeStatus: (bugId: string, status: BugStatus) => Promise<void>
  onClaimBug: (bugId: string) => Promise<void>
  onDeleteBug: (bugId: string) => Promise<void>
}

const STATUS_STYLE: Record<BugStatus, { color: string; bg: string }> = {
  Новий: { color: 'var(--lc-status-info)', bg: 'var(--lc-status-info-bg)' },
  'В роботі': { color: 'var(--lc-status-warn)', bg: 'var(--lc-status-warn-bg)' },
  Вирішено: { color: 'var(--lc-status-ok)', bg: 'var(--lc-status-ok-bg)' },
}

const SEVERITY_COLOR: Record<BugSeverity, string> = {
  Висока: 'var(--lc-status-err)',
  Середня: 'var(--lc-status-warn)',
  Низька: 'var(--lc-text-subtle)',
}

export function BugTrackerView({
  bugs,
  onCreateBug,
  onChangeStatus,
  onClaimBug,
  onDeleteBug,
}: BugTrackerViewProps) {
  const [title, setTitle] = useState('')
  const [module, setModule] = useState('Форма замовлень')
  const [severity, setSeverity] = useState<BugSeverity>('Середня')
  const [reporter, setReporter] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const created = await onCreateBug({
        title: title.trim(),
        module,
        severity,
        description: description.trim(),
        reporter: reporter.trim() || 'Користувач',
      })

      setNotice(`Помилку ${created.id} збережено.`)
      setTitle('')
      setDescription('')
      setTimeout(() => setNotice(null), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти помилку.')
    } finally {
      setSubmitting(false)
    }
  }

  const openCount = bugs.filter((b) => b.status !== 'Вирішено').length

  return (
    <div className="space-y-5">
      {/* Issue Tracker Header Strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--lc-border)] pb-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-2xl font-semibold text-[var(--lc-text)]">
            Трекер помилок ПЗ
          </h1>
          <span className="font-mono text-xs text-[var(--lc-text-subtle)] tabular-nums">
            Відкрито: {openCount} · Усього: {bugs.length}
          </span>
        </div>
      </div>

      {notice && (
        <div
          className="flex items-center gap-2 border px-3.5 py-2.5 text-xs font-medium animate-pop-in"
          style={{
            borderColor: 'var(--lc-status-ok)',
            backgroundColor: 'var(--lc-status-ok-bg)',
            color: 'var(--lc-status-ok)',
            borderRadius: '2px',
          }}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {notice}
        </div>
      )}

      {error && (
        <div
          className="border px-3.5 py-2.5 text-xs font-medium animate-pop-in"
          style={{
            borderColor: 'var(--lc-status-err)',
            backgroundColor: 'var(--lc-status-err-bg)',
            color: 'var(--lc-status-err)',
            borderRadius: '2px',
          }}
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left: Compact Issue Entry Form */}
        <form onSubmit={handleSubmit} className="lc-panel lg:col-span-4 overflow-hidden">
          <div className="border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              Новий інцидент
            </h2>
          </div>

          <div className="p-4 space-y-3.5">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                Суть помилки *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Не відкривається форма замовлення"
                className="lc-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                  Модуль ПЗ
                </label>
                <select
                  value={module}
                  onChange={(e) => setModule(e.target.value)}
                  className="lc-input w-full px-2 py-2 text-xs"
                >
                  <option value="Форма замовлень">Форма замовлень</option>
                  <option value="Підбір пластику">Підбір пластику</option>
                  <option value="Слайсер / Завантаження">Слайсер / Завантаження</option>
                  <option value="Бот-помічник">Бот-помічник</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                  Важливість
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as BugSeverity)}
                  className="lc-input w-full px-2 py-2 text-xs"
                >
                  <option value="Висока">Висока</option>
                  <option value="Середня">Середня</option>
                  <option value="Низька">Низька</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                Автор
              </label>
              <input
                type="text"
                value={reporter}
                onChange={(e) => setReporter(e.target.value)}
                placeholder="Опціонально"
                className="lc-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                Опис *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Кроки відтворення та фактична поведінка..."
                className="lc-input w-full px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="lc-btn-primary w-full py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Збереження...' : 'Зберегти помилку'}
            </button>
          </div>
        </form>

        {/* Right: Dense Linear-style Issue Register */}
        <section className="lc-panel lg:col-span-8 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              Черга інцидентів
            </h2>
            <span className="font-mono text-[11px] text-[var(--lc-text-subtle)] tabular-nums">
              {bugs.length % 100 >= 11 && bugs.length % 100 <= 14
                ? `${bugs.length} записів`
                : bugs.length % 10 === 1
                  ? `${bugs.length} запис`
                  : bugs.length % 10 >= 2 && bugs.length % 10 <= 4
                    ? `${bugs.length} записи`
                    : `${bugs.length} записів`}
            </span>
          </div>

          {bugs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--lc-text-muted)]">
              Відкритих помилок немає.
            </div>
          ) : (
            <div className="divide-y divide-[var(--lc-border)]">
              {bugs.map((bug) => {
                const st = STATUS_STYLE[bug.status]
                return (
                  <article
                    key={bug.id}
                    className="p-4 transition-colors hover:bg-[var(--lc-surface-2)]/50 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0"
                            style={{ backgroundColor: SEVERITY_COLOR[bug.severity] }}
                            title={`Важливість: ${bug.severity}`}
                          />
                          <span className="font-mono text-xs font-bold text-[var(--lc-text)] tabular-nums">
                            {bug.id}
                          </span>
                          <span
                            className="px-2 py-0.5 font-mono text-[10px] font-semibold rounded-[2px]"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {bug.status}
                          </span>
                          <span className="border border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--lc-text-muted)] rounded-[2px]">
                            {bug.module}
                          </span>
                          <span
                            className="font-mono text-[10px] font-semibold"
                            style={{ color: SEVERITY_COLOR[bug.severity] }}
                          >
                            {bug.severity}
                          </span>
                          {bug.assignedTo && (
                            <span
                              className="px-1.5 py-0.5 font-mono text-[10px] font-medium rounded-[2px]"
                              style={{
                                backgroundColor: 'var(--lc-status-ok-bg)',
                                color: 'var(--lc-status-ok)',
                              }}
                            >
                              Взяв: {bug.assignedTo}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-[var(--lc-text)]">{bug.title}</h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onClaimBug(bug.id)}
                          className="lc-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Взяти собі
                        </button>
                        <select
                          value={bug.status}
                          onChange={(e) => void onChangeStatus(bug.id, e.target.value as BugStatus)}
                          className="lc-input px-2 py-1 text-[11px]"
                        >
                          <option value="Новий">Новий</option>
                          <option value="В роботі">В роботі</option>
                          <option value="Вирішено">Вирішено</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void onDeleteBug(bug.id)}
                          className="lc-btn-danger inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Забрати
                        </button>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--lc-text-muted)]">
                      {bug.description}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--lc-text-subtle)] tabular-nums">
                      Автор: {bug.reporter} · {bug.createdAt}
                    </p>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
