import { useMemo, useState } from 'react'
import {
  Bug,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Layers,
  PackagePlus,
  Save,
  Search,
  Trash2,
  Users,
} from 'lucide-react'
import { api } from '../api/client'
import type {
  AuthUser,
  BugReport,
  BugSeverity,
  BugStatus,
  MaterialSpec,
  MaterialUseCase,
  OrderStatus,
  PrintOrder,
  UserRole,
} from '../types'

interface AdminPanelViewProps {
  currentUser: AuthUser
  materials: MaterialSpec[]
  orders: PrintOrder[]
  bugs: BugReport[]
  users: AuthUser[]
  onChangeOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>
  onDeleteOrder: (orderId: string) => Promise<void>
  onChangeBugStatus: (bugId: string, status: BugStatus) => Promise<void>
  onClaimBug: (bugId: string) => Promise<void>
  onDeleteBug: (bugId: string) => Promise<void>
  onChangeUserRole: (userId: string, role: UserRole) => Promise<void>
  onCreateMaterial: (payload: {
    name: string
    pricePerGramUah: number
    nozzleTemp: string
    bedTemp: string
    heatLimitC: number
    useCases: MaterialUseCase[]
    summary: string
  }) => Promise<MaterialSpec>
  onUpdateMaterial: (id: string, patch: Partial<Omit<MaterialSpec, 'id'>>) => Promise<MaterialSpec>
  onDeleteMaterial: (id: string) => Promise<void>
}

type AdminSection = 'orders' | 'bugs' | 'materials' | 'users'

const ORDER_STAGES: OrderStatus[] = ['Новий', 'Слайсинг', 'Друк', 'Готово']

const ORDER_STATUS_STYLE: Record<OrderStatus, { color: string; bg: string }> = {
  Новий: { color: 'var(--lc-text-muted)', bg: 'var(--lc-surface-2)' },
  Слайсинг: { color: 'var(--lc-status-info)', bg: 'var(--lc-status-info-bg)' },
  Друк: { color: 'var(--lc-status-warn)', bg: 'var(--lc-status-warn-bg)' },
  Готово: { color: 'var(--lc-status-ok)', bg: 'var(--lc-status-ok-bg)' },
}

const BUG_STATUS_STYLE: Record<BugStatus, { color: string; bg: string }> = {
  Новий: { color: 'var(--lc-status-info)', bg: 'var(--lc-status-info-bg)' },
  'В роботі': { color: 'var(--lc-status-warn)', bg: 'var(--lc-status-warn-bg)' },
  Вирішено: { color: 'var(--lc-status-ok)', bg: 'var(--lc-status-ok-bg)' },
}

const SEVERITY_COLOR: Record<BugSeverity, string> = {
  Висока: 'var(--lc-status-err)',
  Середня: 'var(--lc-status-warn)',
  Низька: 'var(--lc-text-subtle)',
}

const USE_CASE_LABELS: { id: MaterialUseCase; label: string }[] = [
  { id: 'prototype', label: 'Прототип' },
  { id: 'mechanical', label: 'Міцна деталь' },
  { id: 'outdoor', label: 'Вулиця / UV' },
  { id: 'flexible', label: 'Гнучка' },
]

function downloadCsv(filename: string, headers: string[], rows: (string | number | undefined)[][]) {
  const escapeCell = (val: string | number | undefined) => {
    const str = String(val ?? '')
    return /[",;\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
    '\r\n',
  )
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AdminPanelView({
  currentUser,
  materials,
  orders,
  bugs,
  users,
  onChangeOrderStatus,
  onDeleteOrder,
  onChangeBugStatus,
  onClaimBug,
  onDeleteBug,
  onChangeUserRole,
  onCreateMaterial,
  onUpdateMaterial,
  onDeleteMaterial,
}: AdminPanelViewProps) {
  const [section, setSection] = useState<AdminSection>('orders')
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all')
  const [orderQuery, setOrderQuery] = useState('')
  const [bugFilter, setBugFilter] = useState<'all' | BugStatus>('all')
  const [bugQuery, setBugQuery] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})
  const [nozzleDrafts, setNozzleDrafts] = useState<Record<string, string>>({})
  const [bedDrafts, setBedDrafts] = useState<Record<string, string>>({})

  const [newMatName, setNewMatName] = useState('')
  const [newMatPrice, setNewMatPrice] = useState('4.5')
  const [newMatNozzle, setNewMatNozzle] = useState('220–235 °C')
  const [newMatBed, setNewMatBed] = useState('65 °C')
  const [newMatHeat, setNewMatHeat] = useState('70')
  const [newMatSummary, setNewMatSummary] = useState('')
  const [newMatUseCases, setNewMatUseCases] = useState<MaterialUseCase[]>(['mechanical'])

  const openOrders = orders.filter((o) => o.status !== 'Готово').length
  const totalRevenue = orders.reduce((sum, o) => sum + o.totalPriceUah, 0)
  const openBugs = bugs.filter((b) => b.status !== 'Вирішено').length
  const highBugs = bugs.filter((b) => b.severity === 'Висока' && b.status !== 'Вирішено').length

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase()
    return orders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false
      if (!q) return true
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.contact.toLowerCase().includes(q) ||
        o.partName.toLowerCase().includes(q) ||
        o.fileName.toLowerCase().includes(q)
      )
    })
  }, [orders, orderFilter, orderQuery])

  const filteredBugs = useMemo(() => {
    const q = bugQuery.trim().toLowerCase()
    return bugs.filter((b) => {
      if (bugFilter !== 'all' && b.status !== bugFilter) return false
      if (!q) return true
      return (
        b.id.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.module.toLowerCase().includes(q) ||
        b.reporter.toLowerCase().includes(q) ||
        (b.assignedTo ?? '').toLowerCase().includes(q)
      )
    })
  }, [bugs, bugFilter, bugQuery])

  const materialBreakdown = useMemo(() => {
    const byMat = new Map<string, { name: string; count: number; revenue: number }>()
    for (const m of materials) {
      byMat.set(m.id, { name: m.name, count: 0, revenue: 0 })
    }
    for (const o of orders) {
      const entry = byMat.get(o.materialId) ?? { name: o.materialId, count: 0, revenue: 0 }
      entry.count += 1
      entry.revenue += o.totalPriceUah
      byMat.set(o.materialId, entry)
    }
    const list = [...byMat.values()].sort((a, b) => b.revenue - a.revenue)
    const maxRev = Math.max(1, ...list.map((i) => i.revenue))
    return list.map((item) => ({
      ...item,
      pct: Math.round((item.revenue / maxRev) * 100),
    }))
  }, [materials, orders])

  const statusBreakdown = useMemo(() => {
    const total = Math.max(1, orders.length)
    const statuses: { status: OrderStatus; color: string }[] = [
      { status: 'Новий', color: 'var(--lc-text-subtle)' },
      { status: 'Слайсинг', color: 'var(--lc-status-info)' },
      { status: 'Друк', color: 'var(--lc-accent)' },
      { status: 'Готово', color: 'var(--lc-status-ok)' },
    ]
    return statuses.map((s) => {
      const count = orders.filter((o) => o.status === s.status).length
      const revenue = orders
        .filter((o) => o.status === s.status)
        .reduce((sum, o) => sum + o.totalPriceUah, 0)
      return { ...s, count, revenue, pct: Math.round((count / total) * 100) }
    })
  }, [orders])

  const exportOrdersCsv = () => {
    const matMap = new Map(materials.map((m) => [m.id, m.name]))
    downloadCsv(
      `layercore-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'ID',
        'Дата',
        'Статус',
        'Замовник',
        'Контакт',
        'Деталь',
        'Файл',
        'Пластик',
        'Колір',
        'Заповнення %',
        'Вага (г)',
        'Кількість',
        'Знижка %',
        'Сума (₴)',
        'Коментар',
      ],
      filteredOrders.map((o) => [
        o.id,
        o.createdAt,
        o.status,
        o.customerName,
        o.contact,
        o.partName,
        o.fileName,
        matMap.get(o.materialId) ?? o.materialId,
        o.color ?? '',
        o.infillPercent ?? '',
        o.estimatedGrams,
        o.quantity,
        o.discountPercent ?? 0,
        o.totalPriceUah,
        o.notes ?? '',
      ]),
    )
    notify(`Експортовано ${filteredOrders.length} замовлень у CSV.`)
  }

  const exportBugsCsv = () => {
    downloadCsv(
      `layercore-bugs-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Дата', 'Статус', 'Важливість', 'Модуль', 'Заголовок', 'Опис', 'Автор', 'Відповідальний'],
      filteredBugs.map((b) => [
        b.id,
        b.createdAt,
        b.status,
        b.severity,
        b.module,
        b.title,
        b.description,
        b.reporter,
        b.assignedTo ?? '',
      ]),
    )
    notify(`Експортовано ${filteredBugs.length} помилок у CSV.`)
  }

  const notify = (msg: string) => {
    setError(null)
    setFeedback(msg)
    setTimeout(() => setFeedback(null), 3000)
  }

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    try {
      setError(null)
      await fn()
      notify(successMsg)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка виконання дії.')
    }
  }

  const toggleNewUseCase = (uc: MaterialUseCase) => {
    setNewMatUseCases((prev) =>
      prev.includes(uc) ? (prev.length > 1 ? prev.filter((item) => item !== uc) : prev) : [...prev, uc],
    )
  }

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault()
    await runAction(async () => {
      await onCreateMaterial({
        name: newMatName.trim(),
        pricePerGramUah: Number(newMatPrice),
        nozzleTemp: newMatNozzle.trim(),
        bedTemp: newMatBed.trim(),
        heatLimitC: Number(newMatHeat),
        useCases: newMatUseCases,
        summary: newMatSummary.trim(),
      })
      setNewMatName('')
      setNewMatSummary('')
    }, `Матеріал «${newMatName.trim()}» додано.`)
  }

  return (
    <div className="space-y-6">
      {/* Compact Operations Bar */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--lc-border)] pb-4">
        <h1 className="font-display text-2xl font-semibold text-[var(--lc-text)]">
          Операційна панель
        </h1>
        <span className="font-mono text-xs text-[var(--lc-text-subtle)] tabular-nums">
          Оператор: @{currentUser.username}
        </span>
      </div>

      {feedback && (
        <div
          className="flex items-center gap-2 border px-3.5 py-2 text-xs font-medium animate-pop-in"
          style={{
            borderColor: 'var(--lc-status-ok)',
            backgroundColor: 'var(--lc-status-ok-bg)',
            color: 'var(--lc-status-ok)',
            borderRadius: '2px',
          }}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {feedback}
        </div>
      )}

      {error && (
        <div
          className="border px-3.5 py-2 text-xs font-medium animate-pop-in"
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

      {/* Single Segmented 4-column KPI Bar */}
      <section className="grid gap-px border border-[var(--lc-border)] bg-[var(--lc-border)] sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-[var(--lc-surface)] px-4 py-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
            Активні замовлення
          </span>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-[var(--lc-accent)] tabular-nums">
              {openOrders}
            </span>
            <span className="font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
              Усього {orders.length} · {totalRevenue} ₴
            </span>
          </div>
        </div>

        <div className="bg-[var(--lc-surface)] px-4 py-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
            Відкриті баги ПЗ
          </span>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className="font-mono text-2xl font-bold tabular-nums"
              style={{ color: openBugs > 0 ? 'var(--lc-status-err)' : 'var(--lc-text)' }}
            >
              {openBugs}
            </span>
            <span className="font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
              Висока: {highBugs}
            </span>
          </div>
        </div>

        <div className="bg-[var(--lc-surface)] px-4 py-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
            Користувачі
          </span>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-[var(--lc-text)] tabular-nums">
              {users.length}
            </span>
            <span className="font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
              Адмінів: {users.filter((u) => u.role === 'admin').length}
            </span>
          </div>
        </div>

        <div className="bg-[var(--lc-surface)] px-4 py-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
            Філаменти
          </span>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-[var(--lc-text)] tabular-nums">
              {materials.length}
            </span>
            <span className="font-mono text-[11px] text-[var(--lc-text-muted)]">У каталозі</span>
          </div>
        </div>
      </section>

      {/* Unified Split Technical Charts Panel */}
      <section className="grid gap-px border border-[var(--lc-border)] bg-[var(--lc-border)] lg:grid-cols-2">
        <div className="bg-[var(--lc-surface)] p-4 space-y-3">
          <div className="flex items-baseline justify-between border-b border-[var(--lc-border)] pb-2">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              Виручка за матеріалами
            </h2>
            <span className="font-mono text-xs font-semibold text-[var(--lc-text)] tabular-nums">
              {totalRevenue} ₴
            </span>
          </div>
          <div className="space-y-2.5">
            {materialBreakdown.map((item) => (
              <div key={item.name} className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-mono font-semibold text-[var(--lc-text)]">{item.name}</span>
                  <span className="font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
                    {item.count} зам. · {item.revenue} ₴
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[var(--lc-surface-2)]">
                  <div
                    className="h-full bg-[var(--lc-accent)] transition-[width] duration-300"
                    style={{ width: `${item.revenue > 0 ? Math.max(4, item.pct) : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[var(--lc-surface)] p-4 space-y-3">
          <div className="flex items-baseline justify-between border-b border-[var(--lc-border)] pb-2">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              Статуси замовлень
            </h2>
            <span className="font-mono text-xs font-semibold text-[var(--lc-text)] tabular-nums">
              {orders.length} шт
            </span>
          </div>
          <div className="space-y-3">
            {statusBreakdown.map((item) => (
              <div key={item.status} className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-[var(--lc-text)]">{item.status}</span>
                  <span className="font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
                    {item.count} ({item.pct}%) · {item.revenue} ₴
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[var(--lc-surface-2)]">
                  <div
                    className="h-full transition-[width] duration-300"
                    style={{
                      backgroundColor: item.color,
                      width: `${item.count > 0 ? Math.max(4, item.pct) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section Tabs Rail */}
      <div className="flex flex-wrap border-b border-[var(--lc-border)]">
        {(
          [
            { id: 'orders', label: 'Замовлення', count: orders.length, icon: PackagePlus },
            { id: 'bugs', label: 'Помилки', count: bugs.length, icon: Bug },
            { id: 'materials', label: 'Матеріали', count: materials.length, icon: Layers },
            { id: 'users', label: 'Користувачі', count: users.length, icon: Users },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const active = section === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'text-[var(--lc-text)]'
                  : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)] hover:bg-[var(--lc-surface-2)]/50'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[var(--lc-accent)]' : ''}`} />
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] text-[var(--lc-text-subtle)] tabular-nums">
                {tab.count}
              </span>
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--lc-accent)]" />
              )}
            </button>
          )
        })}
      </div>

      {/* SECTION: ORDERS REGISTER */}
      {section === 'orders' && (
        <div className="lc-panel overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex flex-wrap border border-[var(--lc-border)] bg-[var(--lc-surface)] p-0.5 rounded-[2px]">
              {(['all', ...ORDER_STAGES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderFilter(st)}
                  className={`px-2.5 py-1 font-mono text-[11px] font-medium rounded-[1px] cursor-pointer transition-colors ${
                    orderFilter === st
                      ? 'bg-[var(--lc-accent)] text-white'
                      : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)]'
                  }`}
                >
                  {st === 'all' ? 'Усі' : st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--lc-text-subtle)]" />
                <input
                  type="text"
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  placeholder="Пошук по ID, клієнту, деталі..."
                  className="lc-input w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={exportOrdersCsv}
                className="lc-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-medium cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" style={{ color: 'var(--lc-status-ok)' }} />
                Експорт CSV
              </button>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--lc-text-muted)]">
              Замовлень за цим фільтром немає.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)]/60 font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">ID / Дата</th>
                    <th className="px-4 py-2.5 font-semibold">Деталь і файл</th>
                    <th className="px-4 py-2.5 font-semibold">Замовник</th>
                    <th className="px-4 py-2.5 font-semibold">Параметри</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Сума</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Статус / Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--lc-border)]">
                  {filteredOrders.map((order) => {
                    const mat = materials.find((m) => m.id === order.materialId)
                    const st = ORDER_STATUS_STYLE[order.status] ?? ORDER_STATUS_STYLE['Новий']
                    const stageIdx = Math.max(0, ORDER_STAGES.indexOf(order.status))
                    return (
                      <tr
                        key={order.id}
                        className="align-top transition-colors hover:bg-[var(--lc-surface-2)]/50"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono font-bold text-[var(--lc-text)] block tabular-nums">
                            {order.id}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--lc-text-subtle)] tabular-nums">
                            {order.createdAt}
                          </span>
                          <span
                            className="mt-1 inline-block px-1.5 py-0.5 font-mono text-[10px] font-semibold rounded-[2px]"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {order.status}
                          </span>
                          <div className="mt-1.5 grid grid-cols-4 gap-0.5 w-24">
                            {ORDER_STAGES.map((stage, sIdx) => (
                              <button
                                key={stage}
                                type="button"
                                onClick={() =>
                                  void runAction(
                                    () => onChangeOrderStatus(order.id, stage),
                                    `Етап замовлення ${order.id}: ${stage}.`,
                                  )
                                }
                                title={`Перевести у «${stage}»`}
                                className="h-1.5 cursor-pointer transition-opacity hover:opacity-80"
                                style={{
                                  backgroundColor:
                                    sIdx < stageIdx || order.status === 'Готово'
                                      ? 'var(--lc-status-ok)'
                                      : sIdx === stageIdx
                                        ? 'var(--lc-accent)'
                                        : 'var(--lc-surface-3)',
                                }}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 min-w-[200px]">
                          <div className="font-semibold text-[var(--lc-text)]">{order.partName}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--lc-text-subtle)]">
                            <span>{order.fileName}</span>
                            {order.dimensionsMm && <span>· {order.dimensionsMm}</span>}
                            {order.storedFileName && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction(
                                    () => api.downloadOrderFile(order.id, order.fileName),
                                    `Файл ${order.fileName} завантажено.`,
                                  )
                                }
                                className="lc-btn-ghost inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] cursor-pointer"
                              >
                                <Download className="h-2.5 w-2.5" />
                                STL
                              </button>
                            )}
                          </div>
                          {order.notes && (
                            <p className="mt-1 border-l-2 border-[var(--lc-border-strong)] pl-2 text-[11px] text-[var(--lc-text-muted)]">
                              {order.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-[var(--lc-text)]">{order.customerName}</div>
                          <div className="font-mono text-[11px] text-[var(--lc-text-muted)]">
                            {order.contact}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
                          <div className="text-[var(--lc-text)] font-medium">
                            {mat?.name ?? order.materialId}
                            {order.color ? ` · ${order.color}` : ''}
                          </div>
                          <div>
                            {order.estimatedGrams} г × {order.quantity} шт
                            {order.layerHeightMm ? ` · ${order.layerHeightMm} мм` : ''}
                            {order.infillPercent ? ` · ${order.infillPercent}%` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right font-mono tabular-nums">
                          <span className="font-bold text-[var(--lc-text)]">
                            {order.totalPriceUah} ₴
                          </span>
                          {order.discountPercent ? (
                            <span
                              className="block text-[10px] font-semibold"
                              style={{ color: 'var(--lc-status-ok)' }}
                            >
                              −{order.discountPercent}%
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={order.status}
                              onChange={(e) =>
                                void runAction(
                                  () => onChangeOrderStatus(order.id, e.target.value as OrderStatus),
                                  `Статус замовлення ${order.id} оновлено.`,
                                )
                              }
                              className="lc-input px-2 py-1 text-[11px]"
                            >
                              {ORDER_STAGES.map((stage) => (
                                <option key={stage} value={stage}>
                                  {stage}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  () => onDeleteOrder(order.id),
                                  `Замовлення ${order.id} видалено.`,
                                )
                              }
                              className="lc-btn-danger p-1.5 cursor-pointer"
                              title="Видалити замовлення"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: BUGS REGISTER */}
      {section === 'bugs' && (
        <div className="lc-panel overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex flex-wrap border border-[var(--lc-border)] bg-[var(--lc-surface)] p-0.5 rounded-[2px]">
              {(['all', 'Новий', 'В роботі', 'Вирішено'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBugFilter(st)}
                  className={`px-2.5 py-1 font-mono text-[11px] font-medium rounded-[1px] cursor-pointer transition-colors ${
                    bugFilter === st
                      ? 'bg-[var(--lc-accent)] text-white'
                      : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)]'
                  }`}
                >
                  {st === 'all' ? 'Усі' : st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--lc-text-subtle)]" />
                <input
                  type="text"
                  value={bugQuery}
                  onChange={(e) => setBugQuery(e.target.value)}
                  placeholder="Пошук по ID, модулю, опису..."
                  className="lc-input w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={exportBugsCsv}
                className="lc-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-medium cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" style={{ color: 'var(--lc-status-ok)' }} />
                Експорт CSV
              </button>
            </div>
          </div>

          {filteredBugs.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--lc-text-muted)]">
              Помилок за цим фільтром немає.
            </p>
          ) : (
            <div className="divide-y divide-[var(--lc-border)]">
              {filteredBugs.map((bug) => {
                const st = BUG_STATUS_STYLE[bug.status]
                return (
                  <article
                    key={bug.id}
                    className="p-4 transition-colors hover:bg-[var(--lc-surface-2)]/50 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0"
                            style={{ backgroundColor: SEVERITY_COLOR[bug.severity] }}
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
                          onClick={() =>
                            void runAction(
                              () => onClaimBug(bug.id),
                              `Помилку ${bug.id} взято в роботу.`,
                            )
                          }
                          className="lc-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Взяти собі
                        </button>
                        <select
                          value={bug.status}
                          onChange={(e) =>
                            void runAction(
                              () => onChangeBugStatus(bug.id, e.target.value as BugStatus),
                              `Статус помилки ${bug.id} оновлено.`,
                            )
                          }
                          className="lc-input px-2 py-1 text-[11px]"
                        >
                          <option value="Новий">Новий</option>
                          <option value="В роботі">В роботі</option>
                          <option value="Вирішено">Вирішено</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () => onDeleteBug(bug.id),
                              `Помилку ${bug.id} прибрано.`,
                            )
                          }
                          className="lc-btn-danger inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Забрати
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--lc-text-muted)]">{bug.description}</p>
                    <p className="font-mono text-[10px] text-[var(--lc-text-subtle)] tabular-nums">
                      Від: {bug.reporter} · {bug.createdAt}
                    </p>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION: MATERIALS CRUD */}
      {section === 'materials' && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <form onSubmit={handleAddMaterial} className="lc-panel lg:col-span-5 overflow-hidden">
            <div className="border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
                Новий філамент
              </h2>
            </div>

            <div className="p-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Назва *
                  </label>
                  <input
                    type="text"
                    required
                    value={newMatName}
                    onChange={(e) => setNewMatName(e.target.value)}
                    placeholder="PLA+ або PA12"
                    className="lc-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Ціна (₴/г) *
                  </label>
                  <input
                    type="number"
                    required
                    step="0.1"
                    min="0.5"
                    value={newMatPrice}
                    onChange={(e) => setNewMatPrice(e.target.value)}
                    className="lc-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Сопло
                  </label>
                  <input
                    type="text"
                    value={newMatNozzle}
                    onChange={(e) => setNewMatNozzle(e.target.value)}
                    className="lc-input w-full px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Стіл
                  </label>
                  <input
                    type="text"
                    value={newMatBed}
                    onChange={(e) => setNewMatBed(e.target.value)}
                    className="lc-input w-full px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    До °C
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="250"
                    value={newMatHeat}
                    onChange={(e) => setNewMatHeat(e.target.value)}
                    className="lc-input w-full px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1.5">
                  Призначення
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {USE_CASE_LABELS.map((uc) => {
                    const active = newMatUseCases.includes(uc.id)
                    return (
                      <button
                        key={uc.id}
                        type="button"
                        onClick={() => toggleNewUseCase(uc.id)}
                        className={`px-2.5 py-1 font-mono text-[11px] font-medium rounded-[2px] cursor-pointer transition-colors ${
                          active ? 'bg-[var(--lc-accent)] text-white' : 'lc-btn-ghost'
                        }`}
                      >
                        {uc.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                  Опис *
                </label>
                <textarea
                  required
                  rows={2}
                  value={newMatSummary}
                  onChange={(e) => setNewMatSummary(e.target.value)}
                  placeholder="Властивості та сфера застосування..."
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                className="lc-btn-primary w-full py-2.5 text-xs font-semibold cursor-pointer"
              >
                Додати в каталог
              </button>
            </div>
          </form>

          <div className="lc-panel lg:col-span-7 overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
                Реєстр матеріалів
              </h2>
              <span className="font-mono text-[11px] text-[var(--lc-text-subtle)] tabular-nums">
                {materials.length} позицій
              </span>
            </div>

            <div className="divide-y divide-[var(--lc-border)]">
              {materials.map((mat) => {
                const priceVal = priceDrafts[mat.id] ?? String(mat.pricePerGramUah)
                const nozzleVal = nozzleDrafts[mat.id] ?? mat.nozzleTemp
                const bedVal = bedDrafts[mat.id] ?? mat.bedTemp
                return (
                  <div key={mat.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-mono text-sm font-bold text-[var(--lc-text)]">
                          {mat.name}
                        </h3>
                        <p className="text-xs text-[var(--lc-text-muted)]">{mat.summary}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            () => onDeleteMaterial(mat.id),
                            `Матеріал ${mat.name} видалено.`,
                          )
                        }
                        className="lc-btn-danger p-1.5 cursor-pointer shrink-0"
                        title="Видалити матеріал"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-4 items-end">
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-[var(--lc-text-subtle)] mb-0.5">
                          Ціна (₴/г)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.5"
                          value={priceVal}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [mat.id]: e.target.value }))
                          }
                          className="lc-input w-full px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-[var(--lc-text-subtle)] mb-0.5">
                          Сопло
                        </label>
                        <input
                          type="text"
                          value={nozzleVal}
                          onChange={(e) =>
                            setNozzleDrafts((prev) => ({ ...prev, [mat.id]: e.target.value }))
                          }
                          className="lc-input w-full px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-[var(--lc-text-subtle)] mb-0.5">
                          Стіл
                        </label>
                        <input
                          type="text"
                          value={bedVal}
                          onChange={(e) =>
                            setBedDrafts((prev) => ({ ...prev, [mat.id]: e.target.value }))
                          }
                          className="lc-input w-full px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            () =>
                              onUpdateMaterial(mat.id, {
                                pricePerGramUah: Number(priceVal),
                                nozzleTemp: nozzleVal,
                                bedTemp: bedVal,
                              }),
                            `Параметри ${mat.name} збережено.`,
                          )
                        }
                        className="lc-btn-contrast inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Зберегти
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* SECTION: USERS TABLE */}
      {section === 'users' && (
        <div className="lc-panel overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">ID</th>
                <th className="px-4 py-2.5 font-semibold">Ім’я</th>
                <th className="px-4 py-2.5 font-semibold">Логін</th>
                <th className="px-4 py-2.5 font-semibold">Дата</th>
                <th className="px-4 py-2.5 font-semibold">Роль</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--lc-border)]">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id
                return (
                  <tr key={u.id} className="transition-colors hover:bg-[var(--lc-surface-2)]/50">
                    <td className="px-4 py-3 font-mono text-[var(--lc-text-subtle)] tabular-nums">
                      {u.id}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--lc-text)]">
                      {u.name}{' '}
                      {isSelf && (
                        <span className="font-mono text-[10px] text-[var(--lc-accent)]">(Ви)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[var(--lc-text-muted)]">
                      @{u.username}
                    </td>
                    <td className="px-4 py-3 font-mono text-[var(--lc-text-subtle)] tabular-nums">
                      {u.createdAt}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) =>
                          void runAction(
                            () => onChangeUserRole(u.id, e.target.value as UserRole),
                            `Роль користувача ${u.name} змінено.`,
                          )
                        }
                        className="lc-input px-2.5 py-1 text-xs disabled:opacity-50"
                      >
                        <option value="user">Користувач</option>
                        <option value="admin">Адміністратор</option>
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
