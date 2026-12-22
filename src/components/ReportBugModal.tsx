import { useState } from 'react'
import { Bug, CheckCircle2, X } from 'lucide-react'
import type { BugReport, BugSeverity } from '../types'

interface ReportBugModalProps {
  defaultReporter: string
  onSubmitBug: (payload: {
    title: string
    module: string
    severity: BugSeverity
    description: string
    reporter: string
  }) => Promise<BugReport>
  onClose: () => void
}

export function ReportBugModal({
  defaultReporter,
  onSubmitBug,
  onClose,
}: ReportBugModalProps) {
  const [title, setTitle] = useState('')
  const [module, setModule] = useState('Форма замовлень')
  const [severity, setSeverity] = useState<BugSeverity>('Середня')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const created = await onSubmitBug({
        title: title.trim(),
        module,
        severity,
        description: description.trim(),
        reporter: defaultReporter,
      })
      setCreatedId(created.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося надіслати помилку.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="lc-panel animate-pop-in w-full max-w-md border-[var(--lc-border-strong)]">
        <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[var(--lc-text)] flex items-center gap-2">
            <Bug className="h-4 w-4 text-[var(--lc-accent)]" />
            Повідомити про помилку в ПЗ
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="lc-btn-ghost flex h-7 w-7 items-center justify-center cursor-pointer"
            aria-label="Закрити"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-5">
          {createdId ? (
            <div className="space-y-4 py-2 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9" style={{ color: 'var(--lc-status-ok)' }} />
              <div className="space-y-1">
                <p className="font-mono text-sm font-bold text-[var(--lc-text)]">
                  Заявку {createdId} зареєстровано
                </p>
                <p className="text-xs text-[var(--lc-text-muted)]">
                  Повідомлення передано адміністратору на опрацювання.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="lc-btn-primary px-5 py-2 text-xs font-semibold cursor-pointer"
              >
                Закрити
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {error && (
                <div
                  className="border px-3 py-2 text-xs"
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
                    className="lc-input w-full px-2.5 py-2 text-xs"
                  >
                    <option value="Форма замовлень">Форма замовлень</option>
                    <option value="Підбір пластику">Підбір пластику</option>
                    <option value="Слайсер / Завантаження">Слайсер / Завантаження</option>
                    <option value="Чат-помічник">Чат-помічник</option>
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Важливість
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as BugSeverity)}
                    className="lc-input w-full px-2.5 py-2 text-xs"
                  >
                    <option value="Висока">Висока</option>
                    <option value="Середня">Середня</option>
                    <option value="Низька">Низька</option>
                  </select>
                </div>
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
                  placeholder="Опишіть, що саме працює неправильно..."
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="lc-btn-primary w-full py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Надсилання...' : 'Надіслати адміністратору'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
