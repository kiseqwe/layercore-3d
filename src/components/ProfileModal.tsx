import { useState } from 'react'
import { CheckCircle2, KeyRound, Shield, User, X } from 'lucide-react'
import { api } from '../api/client'
import type { AuthUser } from '../types'

interface ProfileModalProps {
  user: AuthUser
  onUpdated: (user: AuthUser) => void
  onClose: () => void
}

export function ProfileModal({ user, onUpdated, onClose }: ProfileModalProps) {
  const [name, setName] = useState(user.name)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setSavedNotice(null)
    try {
      const res = await api.updateProfile({
        name: name.trim(),
        ...(newPassword ? { currentPassword, newPassword } : {}),
      })
      onUpdated(res.user)
      setCurrentPassword('')
      setNewPassword('')
      setSavedNotice('Профіль оновлено.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося оновити профіль.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="lc-panel animate-pop-in w-full max-w-md border-[var(--lc-border-strong)]">
        <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--lc-border)] bg-[var(--lc-surface)] text-[var(--lc-accent)]">
              {user.role === 'admin' ? <Shield className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
            </span>
            <div>
              <h3 className="text-sm font-semibold text-[var(--lc-text)]">Профіль акаунта</h3>
              <p className="font-mono text-[10px] text-[var(--lc-text-muted)]">
                @{user.username} · {user.role === 'admin' ? 'Адміністратор' : 'Користувач'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lc-btn-ghost flex h-7 w-7 items-center justify-center cursor-pointer"
            aria-label="Закрити"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {savedNotice && (
            <div
              className="flex items-center gap-2 border px-3 py-2 text-xs font-medium animate-pop-in"
              style={{
                borderColor: 'var(--lc-status-ok)',
                backgroundColor: 'var(--lc-status-ok-bg)',
                color: 'var(--lc-status-ok)',
                borderRadius: '2px',
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {savedNotice}
            </div>
          )}

          {error && (
            <div
              className="border px-3 py-2 text-xs font-medium animate-pop-in"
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                Відображуване ім’я
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="lc-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div className="border-t border-[var(--lc-border)] pt-4 space-y-3">
              <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-text-muted)]">
                <KeyRound className="h-3.5 w-3.5 text-[var(--lc-accent)]" />
                Зміна пароля (опціонально)
              </p>
              <div>
                <label className="block text-xs text-[var(--lc-text-muted)] mb-1">
                  Поточний пароль
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Введіть поточний пароль"
                  autoComplete="current-password"
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--lc-text-muted)] mb-1">
                  Новий пароль
                </label>
                <input
                  type="password"
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Мінімум 4 символи"
                  autoComplete="new-password"
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="lc-btn-ghost flex-1 py-2 text-xs font-semibold cursor-pointer"
              >
                Закрити
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="lc-btn-primary flex-1 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Збереження...' : 'Зберегти'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
