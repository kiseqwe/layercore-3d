import { ArrowRight, Bug, Layers, PackagePlus, Shield, Wrench } from 'lucide-react'
import type { BugReport, PrintOrder, TabId } from '../types'
import { PrinterHeroVisual } from './PrinterHeroVisual'

interface DashboardViewProps {
  isAdmin: boolean
  materialsCount: number
  orders: PrintOrder[]
  bugs: BugReport[]
  onNavigate: (tab: TabId) => void
  onOpenBugReport: () => void
}

export function DashboardView({
  isAdmin,
  materialsCount,
  orders,
  bugs,
  onNavigate,
  onOpenBugReport,
}: DashboardViewProps) {
  const openOrders = orders.filter((o) => o.status !== 'Готово').length
  const openBugs = bugs.filter((b) => b.status !== 'Вирішено').length

  const modules: {
    key: string
    code: string
    title: string
    desc: string
    cta: string
    icon: typeof Layers
    onClick: () => void
  }[] = [
    {
      key: 'materials',
      code: '01',
      title: 'Каталог пластиків',
      desc: 'Підбір PLA, PETG, ABS, ASA та TPU за навантаженням, термостійкістю та ціною.',
      cta: 'Відкрити матрицю',
      icon: Layers,
      onClick: () => onNavigate('materials'),
    },
    {
      key: 'troubleshooting',
      code: '02',
      title: 'Діагностика друку',
      desc: 'Сервісний довідник дефектів: адгезія, павутиння, недоекструзія, зміщення шарів.',
      cta: 'До інструкцій',
      icon: Wrench,
      onClick: () => onNavigate('troubleshooting'),
    },
    {
      key: 'orders',
      code: '03',
      title: 'Калькулятор замовлень',
      desc: 'Завантаження STL, 3D-перегляд, авторозрахунок ваги та знижки на тираж від 10 шт.',
      cta: 'Оформити друк',
      icon: PackagePlus,
      onClick: () => onNavigate('orders'),
    },
    isAdmin
      ? {
          key: 'bugs',
          code: '04',
          title: 'Трекер помилок ПЗ',
          desc: 'Вхідні звіти користувачів, призначення виконавця, зміна статусів та закриття.',
          cta: 'Перейти до черги',
          icon: Bug,
          onClick: () => onNavigate('bugs'),
        }
      : {
          key: 'report-bug',
          code: '04',
          title: 'Повідомити про збій',
          desc: 'Знайшли помилку в калькуляторі чи на сторінці? Зафіксуйте звернення для команди.',
          cta: 'Надіслати звіт',
          icon: Bug,
          onClick: onOpenBugReport,
        },
  ]

  return (
    <div className="space-y-10">
      {/* Open Asymmetric Engineering Hero (no enclosing card box) */}
      <section className="grid gap-8 border-b border-[var(--lc-border)] pb-9 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-widest text-[var(--lc-text-muted)]">
            <span className="h-px w-6 bg-[var(--lc-accent)]" />
            <span>Виробнича станція FDM</span>
          </div>

          <div className="space-y-3.5">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-[1.12] text-[var(--lc-text)]">
              3D-друк інженерних деталей з автоматичним прорахунком
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--lc-text-muted)]">
              Завантажуйте 3D-модель, отримуйте об’єм і вагу зі слайсинговою поправкою на
              заповнення, підбирайте промисловий пластик та відстежуйте статус виробництва.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="lc-btn-primary group inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Замовити деталь
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('materials')}
              className="lc-btn-ghost px-4 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Каталог пластиків
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="lc-btn-contrast inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                Адмін-панель
              </button>
            )}
          </div>

          {/* Inline technical spec ledger */}
          <dl className="grid grid-cols-3 gap-3 sm:gap-4 border-t border-[var(--lc-border)] pt-4 max-w-lg">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Камера друку
              </dt>
              <dd className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[var(--lc-text)] tabular-nums whitespace-nowrap">
                350×350×350
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Матеріалів
              </dt>
              <dd className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[var(--lc-text)] tabular-nums whitespace-nowrap">
                {materialsCount} позицій
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Знижка тиражу
              </dt>
              <dd className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[var(--lc-accent)] tabular-nums whitespace-nowrap">
                до −20%
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-5">
          <PrinterHeroVisual />
        </div>
      </section>

      {/* Admin-only Segmented Telemetry Bar */}
      {isAdmin && (
        <section className="grid sm:grid-cols-3 gap-px border border-[var(--lc-border)] bg-[var(--lc-border)]">
          <div className="bg-[var(--lc-surface)] px-5 py-4 flex items-baseline justify-between">
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Каталог філаментів
              </span>
              <span className="mt-1 block text-xs text-[var(--lc-text-muted)]">
                Активних матеріалів
              </span>
            </div>
            <span className="font-mono text-3xl font-bold text-[var(--lc-text)] tabular-nums">
              {materialsCount}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="group bg-[var(--lc-surface)] px-5 py-4 flex items-baseline justify-between text-left transition-colors hover:bg-[var(--lc-surface-2)] cursor-pointer"
          >
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)] group-hover:text-[var(--lc-accent)] transition-colors">
                Черга виробництва
              </span>
              <span className="mt-1 block text-xs text-[var(--lc-text-muted)]">
                Активних замовлень
              </span>
            </div>
            <span className="font-mono text-3xl font-bold text-[var(--lc-accent)] tabular-nums">
              {openOrders}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bugs')}
            className="group bg-[var(--lc-surface)] px-5 py-4 flex items-baseline justify-between text-left transition-colors hover:bg-[var(--lc-surface-2)] cursor-pointer"
          >
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)] group-hover:text-[var(--lc-accent)] transition-colors">
                Контроль якості ПЗ
              </span>
              <span className="mt-1 block text-xs text-[var(--lc-text-muted)]">
                Відкритих помилок
              </span>
            </div>
            <span
              className="font-mono text-3xl font-bold tabular-nums"
              style={{ color: openBugs > 0 ? 'var(--lc-status-err)' : 'var(--lc-text)' }}
            >
              {openBugs}
            </span>
          </button>
        </section>
      )}

      {/* Architectural 4-column Indexed Module Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[var(--lc-text-muted)]">
            Робочі модулі
          </h2>
          <span className="font-mono text-[11px] text-[var(--lc-text-subtle)] tabular-nums">
            01–04
          </span>
        </div>

        <div className="grid gap-px border border-[var(--lc-border)] bg-[var(--lc-border)] sm:grid-cols-2 lg:grid-cols-4">
          {modules.map((item, idx) => {
            const Icon = item.icon
            const stagger = `stagger-${Math.min(6, idx + 1)}`
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`group ${stagger} relative flex flex-col justify-between bg-[var(--lc-surface)] p-5 text-left transition-colors duration-150 hover:bg-[var(--lc-surface-2)] cursor-pointer`}
              >
                {/* Top mechanical accent bar on hover */}
                <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--lc-accent)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-2xl font-bold tracking-tight text-[var(--lc-text-subtle)] transition-colors group-hover:text-[var(--lc-accent)] tabular-nums">
                      {item.code}
                    </span>
                    <Icon className="h-4 w-4 text-[var(--lc-text-subtle)] transition-colors group-hover:text-[var(--lc-text)]" />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-[var(--lc-text)]">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--lc-text-muted)]">
                      {item.desc}
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[var(--lc-border)] pt-3 font-mono text-[11px] font-medium text-[var(--lc-text-muted)] transition-colors group-hover:text-[var(--lc-accent)]">
                  <span>{item.cta}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
