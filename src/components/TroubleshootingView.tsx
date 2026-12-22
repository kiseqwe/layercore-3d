import { useMemo, useState } from 'react'
import { ArrowUpRight, Check, CheckCircle2, RotateCcw, Search, Terminal } from 'lucide-react'
import type { TroubleshootCase } from '../types'

interface TroubleshootingViewProps {
  cases: TroubleshootCase[]
  onAskAi: (prompt: string) => void
}

export function TroubleshootingView({ cases, onAskAi }: TroubleshootingViewProps) {
  const [query, setQuery] = useState('')
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({})
  const [resolvedCases, setResolvedCases] = useState<Record<string, boolean>>({})

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return cases
    return cases.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.symptom.toLowerCase().includes(q) ||
        item.cause.toLowerCase().includes(q) ||
        item.solution.some((step) => step.toLowerCase().includes(q)),
    )
  }, [cases, query])

  const toggleStep = (caseId: string, stepIdx: number) => {
    const key = `${caseId}:${stepIdx}`
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const resetCase = (caseId: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev }
      for (const k of Object.keys(next)) {
        if (k.startsWith(`${caseId}:`)) {
          delete next[k]
        }
      }
      return next
    })
    setResolvedCases((prev) => {
      const next = { ...prev }
      delete next[caseId]
      return next
    })
  }

  const escalateToAi = (item: TroubleshootCase, allStepsDone: boolean) => {
    const doneSteps = item.solution.filter((_, idx) => checkedSteps[`${item.id}:${idx}`])
    const stepsText =
      doneSteps.length > 0
        ? doneSteps.map((s, i) => `${i + 1}) ${s}`).join('; ')
        : item.solution.map((s, i) => `${i + 1}) ${s}`).join('; ')

    const prompt = allStepsDone
      ? `Дефект: ${item.title}. Симптом: ${item.symptom} Причина: ${item.cause} Я виконав усі базові кроки (${doneSteps.length}/${item.solution.length}): ${stepsText}, але проблема залишилась. Що перевірити далі поглиблено?`
      : `Дефект: ${item.title}. Симптом: ${item.symptom} Потрібна допомога з діагностикою${doneSteps.length > 0 ? ` (уже виконано: ${stepsText})` : ''}. Що варто перевірити в першу чергу?`

    onAskAi(prompt)
  }

  return (
    <div className="space-y-6">
      {/* Service Manual Search Bar */}
      <div className="flex flex-col gap-4 border-b border-[var(--lc-border)] pb-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl font-semibold text-[var(--lc-text)]">
              Сервісний довідник дефектів
            </h1>
            <span className="font-mono text-xs text-[var(--lc-text-subtle)] tabular-nums">
              {filtered.length} із {cases.length}
            </span>
          </div>
          <p className="text-xs text-[var(--lc-text-muted)]">
            Відмічайте виконані базові кроки. Якщо дефект не зник після чекліста, переходьте до поглибленої діагностики в LAYERCORE AI.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--lc-text-subtle)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фільтр: warping, нитки, зсув..."
            className="lc-input w-full py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="lc-panel p-8 text-center space-y-3">
          <p className="text-xs text-[var(--lc-text-muted)]">
            За запитом «{query}» базових записів не знайдено.
          </p>
          <button
            type="button"
            onClick={() =>
              onAskAi(`Допоможи з діагностикою проблеми 3D-друку: ${query.trim()}`)
            }
            className="lc-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[11px] font-semibold cursor-pointer"
          >
            <Terminal className="h-3.5 w-3.5" />
            Розібрати «{query}» з LAYERCORE AI
          </button>
        </div>
      ) : (
        <div className="border border-[var(--lc-border)] bg-[var(--lc-surface)] divide-y divide-[var(--lc-border)]">
          {filtered.map((item, idx) => {
            const doneCount = item.solution.filter((_, sIdx) => checkedSteps[`${item.id}:${sIdx}`]).length
            const totalCount = item.solution.length
            const allDone = doneCount === totalCount && totalCount > 0
            const isResolved = Boolean(resolvedCases[item.id])

            if (isResolved) {
              return (
                <article
                  key={item.id}
                  className="animate-view-enter flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-[var(--lc-surface-2)]/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-sm font-bold text-[var(--lc-text-subtle)] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--lc-status-ok)' }} />
                    <span className="text-sm font-semibold text-[var(--lc-text)] truncate">
                      {item.title}
                    </span>
                    <span
                      className="px-2 py-0.5 font-mono text-[10px] font-semibold uppercase rounded-[2px]"
                      style={{
                        backgroundColor: 'var(--lc-status-ok-bg)',
                        color: 'var(--lc-status-ok)',
                      }}
                    >
                      Вирішено · Перевірено ({totalCount}/{totalCount})
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => resetCase(item.id)}
                    className="lc-btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-semibold cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Повернути до чекліста
                  </button>
                </article>
              )
            }

            return (
              <article
                key={item.id}
                className={`stagger-${Math.min(6, idx + 1)} grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--lc-border)]`}
              >
                {/* Left Column: Defect Identification, Symptom & Root Cause */}
                <div className="p-5 lg:col-span-5 space-y-4">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-lg font-bold text-[var(--lc-accent)] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h2 className="text-base font-semibold text-[var(--lc-text)]">
                      {item.title}
                    </h2>
                  </div>

                  <dl className="space-y-3 border-t border-[var(--lc-border)] pt-3.5 text-xs">
                    <div>
                      <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-status-warn)]">
                        Симптом
                      </dt>
                      <dd className="mt-1 leading-relaxed text-[var(--lc-text)]">
                        {item.symptom}
                      </dd>
                    </div>
                    <div className="border-t border-[var(--lc-border)]/70 pt-3">
                      <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-text-subtle)]">
                        Причина
                      </dt>
                      <dd className="mt-1 leading-relaxed text-[var(--lc-text-muted)]">
                        {item.cause}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Right Column: Interactive Calibration Checklist + 3/3 Escalation */}
                <div className="p-5 lg:col-span-7 flex flex-col justify-between bg-[var(--lc-surface-2)]/35 space-y-4">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-text-muted)]">
                        Чекліст калібрування
                      </span>
                      <div className="flex items-center gap-3">
                        <span
                          className="font-mono text-[11px] font-semibold tabular-nums"
                          style={{
                            color: allDone ? 'var(--lc-status-ok)' : 'var(--lc-text-subtle)',
                          }}
                        >
                          {doneCount}/{totalCount}
                        </span>
                        {doneCount > 0 && (
                          <button
                            type="button"
                            onClick={() => resetCase(item.id)}
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--lc-text-subtle)] hover:text-[var(--lc-text)] cursor-pointer"
                            title="Скинути позначки"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Скинути
                          </button>
                        )}
                        {!allDone && (
                          <button
                            type="button"
                            onClick={() => escalateToAi(item, false)}
                            className="inline-flex items-center gap-0.5 font-mono text-[10px] font-medium text-[var(--lc-text-muted)] hover:text-[var(--lc-accent)] transition-colors cursor-pointer"
                          >
                            Розібрати з AI
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <ol className="divide-y divide-[var(--lc-border)] border-y border-[var(--lc-border)]">
                      {item.solution.map((step, sIdx) => {
                        const checked = Boolean(checkedSteps[`${item.id}:${sIdx}`])
                        return (
                          <li key={step}>
                            <button
                              type="button"
                              onClick={() => toggleStep(item.id, sIdx)}
                              className="group flex w-full items-start gap-3 py-2.5 px-1 text-left transition-colors hover:bg-[var(--lc-surface-2)] cursor-pointer"
                            >
                              <span
                                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border transition-colors ${
                                  checked
                                    ? 'border-[var(--lc-status-ok)] bg-[var(--lc-status-ok)] text-white'
                                    : 'border-[var(--lc-border-strong)] bg-[var(--lc-surface)] group-hover:border-[var(--lc-accent)]'
                                }`}
                              >
                                {checked && <Check className="h-3 w-3 stroke-[3]" />}
                              </span>
                              <span className="font-mono text-[10px] font-semibold text-[var(--lc-text-subtle)] mt-0.5 tabular-nums">
                                {String(sIdx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`text-xs leading-relaxed transition-colors ${
                                  checked
                                    ? 'line-through text-[var(--lc-text-subtle)]'
                                    : 'text-[var(--lc-text)]'
                                }`}
                              >
                                {step}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ol>
                  </div>

                  {/* Completion & Level-2 AI Escalation Panel when all steps are checked */}
                  {allDone && (
                    <div className="animate-pop-in border border-[var(--lc-accent)] bg-[var(--lc-surface)] p-3.5 rounded-[2px] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-accent)]">
                          Чекліст завершено ({totalCount}/{totalCount})
                        </span>
                        <p className="mt-0.5 text-xs font-medium text-[var(--lc-text)]">
                          Усі базові кроки виконано ({totalCount}/{totalCount}). Дефект усунено?
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setResolvedCases((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="lc-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" style={{ color: 'var(--lc-status-ok)' }} />
                          Так, вирішено
                        </button>
                        <button
                          type="button"
                          onClick={() => escalateToAi(item, true)}
                          className="lc-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Terminal className="h-3.5 w-3.5" />
                          Не допомогло → Запитати ШІ
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
