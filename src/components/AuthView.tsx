import { useState } from 'react'
import { ArrowRight, Box, Lock, LogIn, Moon, Sun, User, UserPlus } from 'lucide-react'
import { api, setAuthToken } from '../api/client'
import type { AuthUser } from '../types'
import { PrinterHeroVisual } from './PrinterHeroVisual'

interface AuthViewProps {
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onAuthenticated: (user: AuthUser) => void
}

export function AuthView({ theme, onToggleTheme, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const res =
        mode === 'login'
          ? await api.login(username.trim(), password)
          : await api.register({
              username: username.trim(),
              name: name.trim(),
              password,
            })
      setAuthToken(res.token)
      onAuthenticated(res.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка авторизації.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[var(--lc-bg)]">
      {/* Left Industrial Engineering Showcase (clean matte graphite; grid lives ONLY inside CoreXY chamber) */}
      <aside className="relative flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#292b30] bg-[#121315] px-6 py-8 sm:px-10 sm:py-10 text-[#f1f0ec] lg:col-span-6 xl:col-span-7">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[2px] bg-[#f04e18] text-white">
              <Box className="h-4 w-4" />
            </span>
            <div>
              <span className="font-display block text-xs font-semibold tracking-tight text-[#f1f0ec]">
                LAYERCORE 3D
              </span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#9b9da3]">
                FDM Production Workstation
              </span>
            </div>
          </div>

          <span className="font-mono text-[10px] uppercase tracking-wider text-[#696c73] border border-[#292b30] px-2 py-1">
            KYIV · UA
          </span>
        </div>

        <div className="my-8 max-w-xl space-y-6">
          <div className="space-y-3">
            <h1 className="font-display text-2xl sm:text-3xl xl:text-4xl font-semibold leading-[1.15] text-[#f1f0ec]">
              Інженерний 3D-друк із точним розрахунком геометрії
            </h1>
            <p className="text-sm leading-relaxed text-[#9b9da3]">
              Каталог промислових філаментів, клієнтський парсер STL-файлів, калькулятор тиражів і
              база діагностики дефектів у єдиному порталі.
            </p>
          </div>

          <PrinterHeroVisual compact />
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-[#292b30] pt-4 font-mono text-[10px] text-[#9b9da3]">
          <div>
            <span className="block text-[#696c73] uppercase">Матеріали</span>
            <span className="text-[#f1f0ec]">PLA · PETG · ABS · ASA · TPU</span>
          </div>
          <div>
            <span className="block text-[#696c73] uppercase">Формати</span>
            <span className="text-[#f1f0ec]">STL · STEP · OBJ · 3MF</span>
          </div>
          <div className="text-right">
            <span className="block text-[#696c73] uppercase">Точність</span>
            <span className="text-[#f04e18]">±0.2 мм</span>
          </div>
        </div>
      </aside>

      {/* Right Authentication Workspace */}
      <main className="relative flex flex-col justify-between bg-[var(--lc-surface)] px-6 py-8 sm:px-12 sm:py-10 lg:col-span-6 xl:col-span-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
            Доступ до порталу
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="lc-btn-ghost inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
            aria-label="Перемкнути тему"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
            <span>{theme === 'dark' ? 'Світла тема' : 'Темна тема'}</span>
          </button>
        </div>

        <div className="mx-auto my-10 w-full max-w-sm space-y-6 animate-view-enter">
          <div className="space-y-1.5">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--lc-text)]">
              {mode === 'login' ? 'Вхід у систему' : 'Реєстрація акаунта'}
            </h2>
            <p className="text-xs text-[var(--lc-text-muted)]">
              {mode === 'login'
                ? 'Введіть логін і пароль для доступу до замовлень та каталогу.'
                : 'Створіть обліковий запис для оформлення й відстеження друку.'}
            </p>
          </div>

          <div className="grid grid-cols-2 border-b border-[var(--lc-border)]">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'text-[var(--lc-text)]'
                  : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)]'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Вхід
              {mode === 'login' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--lc-accent)]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError(null)
              }}
              className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'text-[var(--lc-text)]'
                  : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)]'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Реєстрація
              {mode === 'register' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--lc-accent)]" />
              )}
            </button>
          </div>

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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1.5">
                Логін
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lc-text-subtle)]" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ivan_3d"
                  autoComplete="username"
                  className="lc-input w-full py-2.5 pl-9 pr-3 text-xs"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div className="animate-view-enter">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1.5">
                  Ваше ім’я
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Іван Петренко"
                  className="lc-input w-full px-3 py-2.5 text-xs"
                />
              </div>
            )}

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1.5">
                Пароль
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lc-text-subtle)]" />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="lc-input w-full py-2.5 pl-9 pr-3 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="lc-btn-primary group flex w-full items-center justify-center gap-2 py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Зачекайте...'
                  : mode === 'login'
                    ? 'Увійти в систему'
                    : 'Створити акаунт'}
              </span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>
        </div>

        <div className="border-t border-[var(--lc-border)] pt-4 font-mono text-[10px] text-[var(--lc-text-subtle)] flex items-center justify-between">
          <span>Сесія захищена токеном</span>
          <span>TLS · SESSION</span>
        </div>
      </main>
    </div>
  )
}
