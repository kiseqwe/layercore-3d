import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUpRight, SlidersHorizontal, Terminal } from 'lucide-react'
import type { MaterialSpec, MaterialUseCase } from '../types'

interface MaterialSelectorViewProps {
  materials: MaterialSpec[]
  onSelectForOrder: (materialId: string) => void
  onAskAi: (prompt: string) => void
}

const USE_CASES: { id: 'all' | MaterialUseCase; label: string }[] = [
  { id: 'all', label: 'Усі' },
  { id: 'prototype', label: 'Прототип' },
  { id: 'mechanical', label: 'Міцна деталь' },
  { id: 'outdoor', label: 'Вулиця / UV' },
  { id: 'flexible', label: 'Гнучка' },
]

const USE_CASE_BADGE: Record<MaterialUseCase, string> = {
  prototype: 'Прототип',
  mechanical: 'Міцний',
  outdoor: 'UV / Вулиця',
  flexible: 'Гнучкий',
}

type QuickCondition = 'high-temp' | 'uv-outdoor' | 'flexible' | 'low-cost'

const QUICK_CONDITIONS: { id: QuickCondition; label: string; hint: string }[] = [
  { id: 'high-temp', label: 'Нагрів > 80 °C', hint: 'ABS / ASA' },
  { id: 'uv-outdoor', label: 'Вулиця / Сонце (UV)', hint: 'ASA' },
  { id: 'flexible', label: 'Гнучкість / демпфер', hint: 'TPU 95A' },
  { id: 'low-cost', label: 'Бюджетний макет', hint: 'PLA' },
]

const HEAT_SEGMENTS = 10

function matchesQuickConditions(mat: MaterialSpec, selected: QuickCondition[]): boolean {
  if (selected.length === 0) return false
  return selected.every((cond) => {
    if (cond === 'high-temp') return mat.heatLimitC >= 85
    if (cond === 'uv-outdoor') return mat.useCases.includes('outdoor')
    if (cond === 'flexible') return mat.useCases.includes('flexible')
    if (cond === 'low-cost') return mat.pricePerGramUah <= 3.5
    return false
  })
}

export function MaterialSelectorView({
  materials,
  onSelectForOrder,
  onAskAi,
}: MaterialSelectorViewProps) {
  const [filter, setFilter] = useState<'all' | MaterialUseCase>('all')
  const [quickConditions, setQuickConditions] = useState<QuickCondition[]>([])

  const visibleMaterials = useMemo(() => {
    if (filter === 'all') return materials
    return materials.filter((m) => m.useCases.includes(filter))
  }, [filter, materials])

  const toggleCondition = (cond: QuickCondition) => {
    setQuickConditions((prev) =>
      prev.includes(cond) ? prev.filter((c) => c !== cond) : [...prev, cond],
    )
  }

  const matchedIds = useMemo(() => {
    if (quickConditions.length === 0) return new Set<string>()
    return new Set(
      visibleMaterials.filter((m) => matchesQuickConditions(m, quickConditions)).map((m) => m.id),
    )
  }, [visibleMaterials, quickConditions])

  return (
    <div className="space-y-6">
      {/* Engineering Datasheet Toolbar */}
      <div className="flex flex-col gap-4 border-b border-[var(--lc-border)] pb-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl font-semibold text-[var(--lc-text)]">
              Матриця філаментів
            </h1>
            <span className="font-mono text-xs text-[var(--lc-text-subtle)] tabular-nums">
              {visibleMaterials.length} / {materials.length}
            </span>
          </div>
          <p className="text-xs text-[var(--lc-text-muted)]">
            Філаменти діаметром 1.75 мм. Порівнюйте термостійкість, режими екструзії та ціну за грам.
          </p>
        </div>

        {/* Segmented filter rail */}
        <div className="inline-flex flex-wrap border border-[var(--lc-border)] bg-[var(--lc-surface)] p-0.5 rounded-[2px]">
          {USE_CASES.map((uc) => {
            const active = filter === uc.id
            return (
              <button
                key={uc.id}
                type="button"
                onClick={() => setFilter(uc.id)}
                className={`px-3 py-1.5 font-mono text-[11px] font-medium transition-colors rounded-[1px] cursor-pointer ${
                  active
                    ? 'bg-[var(--lc-accent)] text-white'
                    : 'text-[var(--lc-text-muted)] hover:bg-[var(--lc-surface-2)] hover:text-[var(--lc-text)]'
                }`}
              >
                {uc.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Architectural 1px-ruled Datasheet Matrix (5 materials + 6th Quick Selector / Specialty cell) */}
      <div className="grid gap-px border border-[var(--lc-border)] bg-[var(--lc-border)] md:grid-cols-2 lg:grid-cols-3">
        {visibleMaterials.map((mat, idx) => {
          const filledSegments = Math.min(
            HEAT_SEGMENTS,
            Math.max(2, Math.round((mat.heatLimitC / 115) * HEAT_SEGMENTS)),
          )
          const hasHighlight = quickConditions.length > 0
          const isMatched = matchedIds.has(mat.id)

          return (
            <article
              key={mat.id}
              className={`group stagger-${Math.min(6, idx + 1)} relative flex flex-col justify-between bg-[var(--lc-surface)] p-5 transition-all ${
                hasHighlight && !isMatched
                  ? 'opacity-45'
                  : 'hover:bg-[var(--lc-surface-2)]/65'
              }`}
            >
              {isMatched && (
                <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[var(--lc-accent)]" />
              )}

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--lc-border)] pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                        FDM · 1.75 мм
                      </span>
                      {isMatched && (
                        <span className="bg-[var(--lc-accent)] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-white rounded-[2px]">
                          Підходить
                        </span>
                      )}
                    </div>
                    <h2 className="font-display mt-0.5 text-lg font-semibold text-[var(--lc-text)]">
                      {mat.name}
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xl font-bold text-[var(--lc-accent)] tabular-nums">
                      {mat.pricePerGramUah.toFixed(1)} ₴
                    </span>
                    <span className="block font-mono text-[10px] text-[var(--lc-text-subtle)]">
                      за 1 г
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {mat.useCases.map((uc) => (
                    <span
                      key={uc}
                      className="border border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--lc-text-muted)] rounded-[2px]"
                    >
                      {USE_CASE_BADGE[uc]}
                    </span>
                  ))}
                </div>

                <p className="text-xs leading-relaxed text-[var(--lc-text-muted)]">{mat.summary}</p>

                {/* Graduated 10-step Heat Resistance Scale */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-baseline justify-between font-mono text-[11px]">
                    <span className="uppercase tracking-wider text-[10px] text-[var(--lc-text-subtle)]">
                      Термостійкість
                    </span>
                    <span className="font-semibold text-[var(--lc-text)] tabular-nums">
                      до {mat.heatLimitC} °C
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-10 gap-1"
                    role="meter"
                    aria-label={`Термостійкість ${mat.heatLimitC} °C`}
                    aria-valuemin={0}
                    aria-valuemax={115}
                    aria-valuenow={mat.heatLimitC}
                  >
                    {Array.from({ length: HEAT_SEGMENTS }).map((_, segIdx) => {
                      const active = segIdx < filledSegments
                      return (
                        <span
                          key={segIdx}
                          className="h-2 transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--lc-accent)' : 'var(--lc-surface-3)',
                            opacity: active ? 0.55 + (segIdx / HEAT_SEGMENTS) * 0.45 : 1,
                          }}
                        />
                      )
                    })}
                  </div>
                  <div className="flex justify-between font-mono text-[9px] text-[var(--lc-text-subtle)] tabular-nums">
                    <span>0°</span>
                    <span>55°</span>
                    <span>115°C</span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 border-y border-[var(--lc-border)] divide-x divide-[var(--lc-border)]">
                  <div className="py-2.5 pr-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                      Сопло
                    </dt>
                    <dd className="mt-0.5 font-mono text-xs font-semibold text-[var(--lc-text)] tabular-nums">
                      {mat.nozzleTemp}
                    </dd>
                  </div>
                  <div className="py-2.5 pl-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                      Стіл
                    </dt>
                    <dd className="mt-0.5 font-mono text-xs font-semibold text-[var(--lc-text)] tabular-nums">
                      {mat.bedTemp}
                    </dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onSelectForOrder(mat.id)}
                className="lc-btn-contrast mt-5 flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <span>Обрати для замовлення</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            </article>
          )
        })}

        {/* 6th Utility Cell: Quick Condition Selector & Specialty Engineering Polymers */}
        <aside className="flex flex-col justify-between bg-[var(--lc-surface-2)]/65 p-5 space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--lc-border)] pb-3.5">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-accent)]">
                  Інженерний підбір
                </span>
                <h2 className="font-display mt-0.5 text-base font-semibold text-[var(--lc-text)]">
                  Швидкий підбір і спецпластики
                </h2>
              </div>
              <SlidersHorizontal className="h-4 w-4 text-[var(--lc-text-subtle)] shrink-0 mt-1" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                  Умови експлуатації
                </span>
                {quickConditions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickConditions([])}
                    className="font-mono text-[10px] text-[var(--lc-accent)] hover:underline cursor-pointer"
                  >
                    Скинути
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {QUICK_CONDITIONS.map((cond) => {
                  const active = quickConditions.includes(cond.id)
                  return (
                    <button
                      key={cond.id}
                      type="button"
                      onClick={() => toggleCondition(cond.id)}
                      className={`flex items-center justify-between border px-3 py-2 text-left text-xs transition-colors rounded-[2px] cursor-pointer ${
                        active
                          ? 'border-[var(--lc-accent)] bg-[var(--lc-accent-soft)] text-[var(--lc-text)] font-semibold'
                          : 'border-[var(--lc-border)] bg-[var(--lc-surface)] text-[var(--lc-text-muted)] hover:border-[var(--lc-border-strong)] hover:text-[var(--lc-text)]'
                      }`}
                    >
                      <span>{cond.label}</span>
                      <span className="font-mono text-[10px] text-[var(--lc-text-subtle)]">
                        {cond.hint}
                      </span>
                    </button>
                  )
                })}
              </div>

              {quickConditions.length > 0 && matchedIds.size === 0 && (
                <p className="text-[11px] text-[var(--lc-status-warn)]">
                  Для комбінації цих вимог краще підібрати спецпластик із інженером.
                </p>
              )}
            </div>

            <div className="border-t border-[var(--lc-border)] pt-3.5 space-y-1.5">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Під спецзамовлення
              </span>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {['PA-CF', 'PA / Nylon', 'PC', 'PLA+', 'HIPS'].map((spec) => (
                  <span
                    key={spec}
                    className="border border-[var(--lc-border-strong)] bg-[var(--lc-surface)] px-2 py-0.5 text-[var(--lc-text)] rounded-[2px]"
                  >
                    {spec}
                  </span>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--lc-text-muted)]">
                Термостійкість до 160 °C, висока жорсткість і зносостійкість для навантажених вузлів та БПЛА.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onAskAi(
                'Розкажи про спецпластики PA-CF, PC, PA (Nylon) та допоможи підібрати матеріал під високе механічне навантаження й температуру.',
              )
            }
            className="lc-btn-primary flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" />
              Запитати в LAYERCORE AI
            </span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </aside>
      </div>
    </div>
  )
}
