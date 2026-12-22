import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileBox,
  Trash2,
  Upload,
} from 'lucide-react'
import { api } from '../api/client'
import type {
  LayerHeightMm,
  MaterialSpec,
  OrderStatus,
  PrintOrder,
  StlChatContext,
} from '../types'
import { estimateFdmWeightGrams, parseStlBuffer, type StlAnalysis } from '../utils/stlParser'
import { StlPreview } from './StlPreview'

interface OrdersViewProps {
  isAdmin: boolean
  defaultCustomerName: string
  materials: MaterialSpec[]
  orders: PrintOrder[]
  initialMaterialId: string
  onCreateOrder: (payload: {
    customerName: string
    contact: string
    partName: string
    fileName?: string
    storedFileName?: string
    fileSizeBytes?: number
    dimensionsMm?: string
    materialId: string
    color?: string
    infillPercent?: number
    layerHeightMm?: LayerHeightMm
    notes?: string
    estimatedGrams: number
    quantity: number
  }) => Promise<PrintOrder>
  onChangeStatus: (orderId: string, status: OrderStatus) => Promise<void>
  onDeleteOrder?: (orderId: string) => Promise<void>
  onStlContextChange?: (ctx: StlChatContext | undefined) => void
}

const ORDER_STAGES: OrderStatus[] = ['Новий', 'Слайсинг', 'Друк', 'Готово']

const STATUS_STYLE: Record<OrderStatus, { color: string; bg: string }> = {
  Новий: { color: 'var(--lc-text-muted)', bg: 'var(--lc-surface-2)' },
  Слайсинг: { color: 'var(--lc-status-info)', bg: 'var(--lc-status-info-bg)' },
  Друк: { color: 'var(--lc-status-warn)', bg: 'var(--lc-status-warn-bg)' },
  Готово: { color: 'var(--lc-status-ok)', bg: 'var(--lc-status-ok-bg)' },
}

const LAYER_OPTIONS: { value: LayerHeightMm; label: string; tag: string; mult: number }[] = [
  { value: 0.12, label: '0.12 мм', tag: 'Fine (+25%)', mult: 1.25 },
  { value: 0.2, label: '0.20 мм', tag: 'Standard', mult: 1.0 },
  { value: 0.28, label: '0.28 мм', tag: 'Draft (−10%)', mult: 0.9 },
]

const CHAMBER_LIMIT_MM = 350
const COLORS = ['Чорний', 'Білий', 'Сірий', 'Помаранчевий', 'Синій', 'Прозорий']
const INFILL_OPTIONS = [15, 20, 40, 60, 100]

function getDiscountPercent(quantity: number): number {
  if (quantity >= 51) return 20
  if (quantity >= 26) return 15
  if (quantity >= 10) return 10
  return 0
}

function getLayerMultiplier(layer: LayerHeightMm): number {
  if (layer === 0.12) return 1.25
  if (layer === 0.28) return 0.9
  return 1.0
}

function estimatePrintMinutes(grams: number, quantity: number, layer: LayerHeightMm): number {
  const minPerGram = layer === 0.12 ? 4.2 : layer === 0.28 ? 1.8 : 2.6
  return Math.max(20, Math.round(grams * quantity * minPerGram + 15))
}

function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `~${m} хв`
  if (m === 0) return `~${h} год`
  return `~${h} год ${m} хв`
}

function pluralizeRecords(count: number): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return `${count} записів`
  if (mod10 === 1) return `${count} запис`
  if (mod10 >= 2 && mod10 <= 4) return `${count} записи`
  return `${count} записів`
}

function formatFileSize(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`
}

export function OrdersView({
  isAdmin,
  defaultCustomerName,
  materials,
  orders,
  initialMaterialId,
  onCreateOrder,
  onChangeStatus,
  onDeleteOrder,
  onStlContextChange,
}: OrdersViewProps) {
  const [customerName, setCustomerName] = useState(defaultCustomerName)
  const [contact, setContact] = useState('')
  const [partName, setPartName] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileName, setFileName] = useState('')
  const [stlAnalysis, setStlAnalysis] = useState<StlAnalysis | null>(null)
  const [materialId, setMaterialId] = useState(initialMaterialId || materials[0]?.id || 'petg')
  const [color, setColor] = useState('Чорний')
  const [infillPercent, setInfillPercent] = useState(20)
  const [layerHeightMm, setLayerHeightMm] = useState<LayerHeightMm>(0.2)
  const [estimatedGrams, setEstimatedGrams] = useState(35)
  const [weightAutoCalculated, setWeightAutoCalculated] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [prevInitialMaterialId, setPrevInitialMaterialId] = useState(initialMaterialId)
  if (initialMaterialId !== prevInitialMaterialId) {
    setPrevInitialMaterialId(initialMaterialId)
    if (initialMaterialId) {
      setMaterialId(initialMaterialId)
    }
  }

  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === materialId) ?? materials[0],
    [materialId, materials],
  )

  const fitsChamber = useMemo(() => {
    if (!stlAnalysis) return true
    return (
      stlAnalysis.widthMm <= CHAMBER_LIMIT_MM &&
      stlAnalysis.depthMm <= CHAMBER_LIMIT_MM &&
      stlAnalysis.heightMm <= CHAMBER_LIMIT_MM
    )
  }, [stlAnalysis])

  useEffect(() => {
    if (!onStlContextChange) return
    if (!stlAnalysis) {
      onStlContextChange(undefined)
      return
    }
    onStlContextChange({
      fileName: fileName || 'model.stl',
      widthMm: stlAnalysis.widthMm,
      depthMm: stlAnalysis.depthMm,
      heightMm: stlAnalysis.heightMm,
      volumeCm3: stlAnalysis.volumeCm3,
      estimatedGrams,
      materialName: selectedMaterial?.name ?? materialId,
      layerHeightMm,
      fitsChamber,
    })
  }, [
    stlAnalysis,
    fileName,
    estimatedGrams,
    selectedMaterial,
    materialId,
    layerHeightMm,
    fitsChamber,
    onStlContextChange,
  ])

  const pricing = useMemo(() => {
    const setupFee = 50
    const rate = selectedMaterial?.pricePerGramUah ?? 3.8
    const layerMult = getLayerMultiplier(layerHeightMm)
    const discountPercent = getDiscountPercent(quantity)
    const rawMaterial = estimatedGrams * quantity * rate * layerMult
    const withoutDiscount = Math.round(rawMaterial + setupFee)
    const totalPriceUah = Math.round(rawMaterial * (1 - discountPercent / 100) + setupFee)
    const estimatedMinutes = estimatePrintMinutes(estimatedGrams, quantity, layerHeightMm)
    return { totalPriceUah, withoutDiscount, discountPercent, rate, layerMult, estimatedMinutes }
  }, [estimatedGrams, quantity, selectedMaterial, layerHeightMm])

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return
    setSelectedFile(file)
    setFileName(file.name)
    if (!partName) {
      setPartName(file.name.replace(/\.[^/.]+$/, ''))
    }
    setError(null)

    if (file.name.toLowerCase().endsWith('.stl')) {
      const buffer = await file.arrayBuffer()
      const parsed = parseStlBuffer(buffer)
      setStlAnalysis(parsed)
      if (parsed) {
        const autoGrams = estimateFdmWeightGrams(
          parsed.volumeCm3,
          selectedMaterial?.id ?? materialId,
          infillPercent,
        )
        setEstimatedGrams(autoGrams)
        setWeightAutoCalculated(true)
      }
    } else {
      setStlAnalysis(null)
      setWeightAutoCalculated(false)
    }
  }

  const handleMaterialChange = (nextMatId: string) => {
    setMaterialId(nextMatId)
    if (stlAnalysis && weightAutoCalculated) {
      setEstimatedGrams(estimateFdmWeightGrams(stlAnalysis.volumeCm3, nextMatId, infillPercent))
    }
  }

  const handleInfillChange = (nextInfill: number) => {
    setInfillPercent(nextInfill)
    if (stlAnalysis && weightAutoCalculated) {
      setEstimatedGrams(
        estimateFdmWeightGrams(stlAnalysis.volumeCm3, selectedMaterial?.id ?? materialId, nextInfill),
      )
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      let storedFileName: string | undefined
      let fileSizeBytes: number | undefined
      let finalFileName = fileName || 'model.stl'

      if (selectedFile) {
        const uploaded = await api.uploadModelFile(selectedFile)
        storedFileName = uploaded.storedFileName
        fileSizeBytes = uploaded.sizeBytes
        finalFileName = uploaded.originalFileName
      }

      const dimensionsMm = stlAnalysis
        ? `${stlAnalysis.widthMm} × ${stlAnalysis.depthMm} × ${stlAnalysis.heightMm} мм`
        : undefined

      const created = await onCreateOrder({
        customerName: customerName.trim(),
        contact: contact.trim(),
        partName: partName.trim(),
        fileName: finalFileName,
        storedFileName,
        fileSizeBytes,
        dimensionsMm,
        materialId: selectedMaterial.id,
        color,
        infillPercent,
        layerHeightMm,
        notes: notes.trim() || undefined,
        estimatedGrams,
        quantity,
      })

      setNotice(`Замовлення ${created.id} збережено.`)
      setCustomerName(defaultCustomerName)
      setContact('')
      setPartName('')
      setSelectedFile(null)
      setFileName('')
      setStlAnalysis(null)
      setWeightAutoCalculated(false)
      setNotes('')
      setQuantity(1)
      setTimeout(() => setNotice(null), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося створити замовлення.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDownload = async (order: PrintOrder) => {
    try {
      setError(null)
      await api.downloadOrderFile(order.id, order.fileName)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити 3D-файл.')
    }
  }

  return (
    <div className="space-y-5">
      {/* Compact Workspace Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--lc-border)] pb-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-display text-2xl font-semibold text-[var(--lc-text)]">
            Замовлення на друк
          </h1>
          <span className="font-mono text-xs text-[var(--lc-text-subtle)] tabular-nums">
            Підготовка 50 ₴ · Знижки: 10+ (−10%), 26+ (−15%), 51+ (−20%)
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

      {/* Split Workspace: Calculator (Left) + Order Ledger (Right) */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <form onSubmit={handleSubmit} className="lc-panel lg:col-span-5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              Калькулятор замовлення
            </span>
            <span className="font-mono text-[10px] text-[var(--lc-text-subtle)]">
              STL · STEP · OBJ · 3MF
            </span>
          </div>

          <div className="p-4 space-y-4">
            {/* 3D File Dropzone */}
            <label className="group flex flex-col items-center justify-center border border-dashed border-[var(--lc-border-strong)] bg-[var(--lc-surface-2)]/70 p-4 text-center rounded-[2px] cursor-pointer transition-colors hover:border-[var(--lc-accent)] hover:bg-[var(--lc-surface-2)]">
              <Upload className="h-4 w-4 text-[var(--lc-text-subtle)] group-hover:text-[var(--lc-accent)] transition-colors mb-1.5" />
              <span className="font-mono text-xs font-semibold text-[var(--lc-text)] break-all">
                {fileName
                  ? `${fileName} ${selectedFile ? `(${formatFileSize(selectedFile.size)})` : ''}`
                  : 'Завантажити 3D-файл (до 25 МБ)'}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--lc-text-subtle)]">
                Для .stl автоматично рахується об’єм, вага й перевіряються габарити
              </span>
              <input
                type="file"
                accept=".stl,.step,.stp,.obj,.3mf"
                className="hidden"
                onChange={(e) => {
                  void handleFileChange(e.target.files?.[0])
                }}
              />
            </label>

            {stlAnalysis && (
              <div className="space-y-2">
                <StlPreview analysis={stlAnalysis} />
                {/* STL Bounding Box Compatibility Indicator */}
                <div
                  className="flex items-start justify-between gap-2 border px-3 py-2 text-[11px] rounded-[2px]"
                  style={
                    fitsChamber
                      ? {
                          borderColor: 'var(--lc-status-ok)',
                          backgroundColor: 'var(--lc-status-ok-bg)',
                          color: 'var(--lc-status-ok)',
                        }
                      : {
                          borderColor: 'var(--lc-status-err)',
                          backgroundColor: 'var(--lc-status-err-bg)',
                          color: 'var(--lc-status-err)',
                        }
                  }
                >
                  <div className="flex items-start gap-2">
                    {fitsChamber ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-mono font-semibold block tabular-nums">
                        {stlAnalysis.widthMm} × {stlAnalysis.depthMm} × {stlAnalysis.heightMm} мм
                      </span>
                      <span className="text-[11px]">
                        {fitsChamber
                          ? 'Вміщується в камеру CoreXY 350 × 350 × 350 мм.'
                          : 'Перевищує камеру 350 × 350 × 350 мм. Потрібне масштабування або розрізання на секції (вкажіть у коментарі).'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Part & Customer Group */}
            <div className="space-y-3 border-t border-[var(--lc-border)] pt-3.5">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                  Назва деталі *
                </label>
                <input
                  type="text"
                  required
                  value={partName}
                  onChange={(e) => setPartName(e.target.value)}
                  placeholder="Кріплення корпусу"
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Ім’я / Компанія *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ваше ім’я"
                    className="lc-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Контакт *
                  </label>
                  <input
                    type="text"
                    required
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="@telegram або email"
                    className="lc-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Print Parameters Group */}
            <div className="space-y-3 border-t border-[var(--lc-border)] pt-3.5">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Пластик
                  </label>
                  <select
                    value={selectedMaterial?.id ?? materialId}
                    onChange={(e) => handleMaterialChange(e.target.value)}
                    className="lc-input w-full px-2 py-2 text-xs"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.pricePerGramUah} ₴/г)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Колір
                  </label>
                  <select
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="lc-input w-full px-2 py-2 text-xs"
                  >
                    {COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    Заповнення
                  </label>
                  <select
                    value={infillPercent}
                    onChange={(e) => handleInfillChange(Number(e.target.value))}
                    className="lc-input w-full px-2 py-2 text-xs font-mono"
                  >
                    {INFILL_OPTIONS.map((pct) => (
                      <option key={pct} value={pct}>
                        {pct}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Layer Height Segmented Selector */}
              <div>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1.5">
                  Висота шару
                </span>
                <div className="grid grid-cols-3 gap-px border border-[var(--lc-border)] bg-[var(--lc-border)] rounded-[2px] overflow-hidden">
                  {LAYER_OPTIONS.map((opt) => {
                    const active = layerHeightMm === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLayerHeightMm(opt.value)}
                        className={`px-2 py-2 text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--lc-accent)] text-white'
                            : 'bg-[var(--lc-surface-2)] text-[var(--lc-text-muted)] hover:bg-[var(--lc-surface-3)] hover:text-[var(--lc-text)]'
                        }`}
                      >
                        <span className="block font-mono text-[11px] font-bold tabular-nums">
                          {opt.label}
                        </span>
                        <span
                          className={`block font-mono text-[9px] ${
                            active ? 'text-white/85' : 'text-[var(--lc-text-subtle)]'
                          }`}
                        >
                          {opt.tag}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    <span>Вага 1 шт (г)</span>
                    {weightAutoCalculated && (
                      <span className="text-[var(--lc-accent)] font-semibold">авто STL</span>
                    )}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={2000}
                    value={estimatedGrams}
                    onChange={(e) => {
                      setEstimatedGrams(Math.max(5, Number(e.target.value)))
                      setWeightAutoCalculated(false)
                    }}
                    className="lc-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                    <span>Кількість (шт)</span>
                    <span className="text-[var(--lc-text-subtle)]">10+ знижка</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                    className="lc-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-muted)] mb-1">
                  Технічний коментар
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Посилені стінки, орієнтація шарів, терміни..."
                  className="lc-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Docked Calculation Summary Footer */}
          <div className="border-t border-[var(--lc-border)] bg-[var(--lc-surface-2)] p-4 space-y-3">
            <div className="flex items-end justify-between gap-2">
              <div className="space-y-1">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                  Розрахункова вартість і час
                </span>
                <span className="block font-mono text-[11px] text-[var(--lc-text-muted)] tabular-nums">
                  {estimatedGrams} г × {quantity} шт × {pricing.rate} ₴
                  {pricing.layerMult !== 1 ? ` × ${pricing.layerMult}` : ''} + 50 ₴
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--lc-text)] tabular-nums">
                    <Clock className="h-3 w-3 text-[var(--lc-accent)]" />
                    Друк: {formatDuration(pricing.estimatedMinutes)}
                  </span>
                  {pricing.discountPercent > 0 && (
                    <span
                      className="px-1.5 py-0.5 font-mono text-[10px] font-semibold rounded-[2px]"
                      style={{
                        backgroundColor: 'var(--lc-status-ok-bg)',
                        color: 'var(--lc-status-ok)',
                      }}
                    >
                      Знижка −{pricing.discountPercent}%
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right">
                {pricing.discountPercent > 0 && (
                  <span className="block font-mono text-xs text-[var(--lc-text-subtle)] line-through tabular-nums">
                    {pricing.withoutDiscount} ₴
                  </span>
                )}
                <span
                  key={pricing.totalPriceUah}
                  className="animate-value-flash font-mono text-2xl font-bold text-[var(--lc-accent)] tabular-nums"
                >
                  {pricing.totalPriceUah} ₴
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="lc-btn-primary w-full py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Збереження...' : 'Відправити замовлення'}
            </button>
          </div>
        </form>

        {/* Right Column: Compact Engineering Order Ledger with 4-stage Production Stepper */}
        <section className="lg:col-span-7 lc-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-2.5">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--lc-text)]">
              {isAdmin ? 'Журнал замовлень' : 'Мої замовлення'}
            </h2>
            <span className="font-mono text-[11px] text-[var(--lc-text-subtle)] tabular-nums">
              {pluralizeRecords(orders.length)}
            </span>
          </div>

          {orders.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--lc-text-muted)]">
              {isAdmin
                ? 'Замовлень поки немає.'
                : 'У вас ще немає замовлень. Оформіть перше в калькуляторі зліва.'}
            </div>
          ) : (
            <div className="divide-y divide-[var(--lc-border)]">
              {orders.map((order) => {
                const mat = materials.find((m) => m.id === order.materialId)
                const st = STATUS_STYLE[order.status] ?? STATUS_STYLE['Новий']
                const stageIndex = Math.max(0, ORDER_STAGES.indexOf(order.status))
                return (
                  <div
                    key={order.id}
                    className="p-4 transition-colors hover:bg-[var(--lc-surface-2)]/50 space-y-3"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--lc-text)] tabular-nums">
                            {order.id}
                          </span>
                          <span
                            className="px-2 py-0.5 font-mono text-[10px] font-semibold rounded-[2px]"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {order.status}
                          </span>
                          {order.discountPercent && (
                            <span
                              className="px-1.5 py-0.5 font-mono text-[10px] font-semibold rounded-[2px]"
                              style={{
                                backgroundColor: 'var(--lc-status-ok-bg)',
                                color: 'var(--lc-status-ok)',
                              }}
                            >
                              −{order.discountPercent}%
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-[var(--lc-text-subtle)] tabular-nums">
                            {order.createdAt}
                          </span>
                        </div>

                        <h3 className="text-sm font-semibold text-[var(--lc-text)] truncate">
                          {order.partName}
                        </h3>

                        <p className="text-xs text-[var(--lc-text-muted)]">
                          {order.customerName} ({order.contact}) ·{' '}
                          <span className="font-mono text-[var(--lc-text)]">
                            {mat?.name ?? order.materialId}
                          </span>
                          {order.color ? ` · ${order.color}` : ''}
                          {order.layerHeightMm ? ` · шар ${order.layerHeightMm} мм` : ''}
                          {order.infillPercent ? ` · infill ${order.infillPercent}%` : ''} ·{' '}
                          <span className="font-mono tabular-nums">
                            {order.estimatedGrams} г × {order.quantity} шт
                          </span>
                          {order.estimatedMinutes ? ` · ${formatDuration(order.estimatedMinutes)}` : ''}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--lc-text-subtle)]">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <FileBox className="h-3 w-3" />
                            {order.fileName}
                          </span>
                          {order.fileSizeBytes && (
                            <span className="font-mono tabular-nums">
                              ({formatFileSize(order.fileSizeBytes)})
                            </span>
                          )}
                          {order.dimensionsMm && (
                            <span className="font-mono tabular-nums">· {order.dimensionsMm}</span>
                          )}
                          {order.storedFileName && (
                            <button
                              type="button"
                              onClick={() => void handleDownload(order)}
                              className="lc-btn-ghost inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[10px] font-medium cursor-pointer"
                            >
                              <Download className="h-3 w-3" />
                              Скачати
                            </button>
                          )}
                        </div>

                        {order.notes && (
                          <p className="border-l-2 border-[var(--lc-border-strong)] pl-2.5 text-[11px] text-[var(--lc-text-muted)]">
                            {order.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end shrink-0">
                        <span className="font-mono text-sm font-bold text-[var(--lc-text)] tabular-nums">
                          {order.totalPriceUah} ₴
                        </span>

                        {isAdmin ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={order.status}
                              onChange={(e) =>
                                void onChangeStatus(order.id, e.target.value as OrderStatus)
                              }
                              className="lc-input px-2 py-1 text-[11px]"
                            >
                              {ORDER_STAGES.map((stage) => (
                                <option key={stage} value={stage}>
                                  {stage}
                                </option>
                              ))}
                            </select>
                            {onDeleteOrder && (
                              <button
                                type="button"
                                onClick={() => void onDeleteOrder(order.id)}
                                className="lc-btn-danger p-1.5 cursor-pointer"
                                title="Видалити замовлення"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          order.status === 'Новий' &&
                          onDeleteOrder && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  setError(null)
                                  await onDeleteOrder(order.id)
                                  setNotice(`Замовлення ${order.id} скасовано.`)
                                  setTimeout(() => setNotice(null), 3500)
                                } catch (err) {
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Не вдалося скасувати замовлення.',
                                  )
                                }
                              }}
                              className="lc-btn-danger inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Скасувати
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Compact 4-stage Production Progress Stepper */}
                    <div className="grid grid-cols-4 gap-1 border-t border-[var(--lc-border)]/70 pt-2.5">
                      {ORDER_STAGES.map((stage, idx) => {
                        const completed = idx < stageIndex || order.status === 'Готово'
                        const current = idx === stageIndex && order.status !== 'Готово'
                        const clickable = isAdmin && stage !== order.status

                        const stepContent = (
                          <>
                            <span
                              className="block h-1 w-full transition-colors"
                              style={{
                                backgroundColor: completed
                                  ? 'var(--lc-status-ok)'
                                  : current
                                    ? 'var(--lc-accent)'
                                    : 'var(--lc-surface-3)',
                              }}
                            />
                            <span
                              className={`mt-1 flex items-center gap-1 font-mono text-[10px] ${
                                current
                                  ? 'font-bold text-[var(--lc-text)]'
                                  : completed
                                    ? 'font-medium text-[var(--lc-text-muted)]'
                                    : 'text-[var(--lc-text-subtle)]'
                              }`}
                            >
                              {completed && (
                                <Check
                                  className="h-2.5 w-2.5 shrink-0"
                                  style={{ color: 'var(--lc-status-ok)' }}
                                />
                              )}
                              <span className="truncate">{stage}</span>
                            </span>
                          </>
                        )

                        return clickable ? (
                          <button
                            key={stage}
                            type="button"
                            onClick={() => void onChangeStatus(order.id, stage)}
                            className="text-left transition-opacity hover:opacity-80 cursor-pointer"
                            title={`Перевести у статус «${stage}»`}
                          >
                            {stepContent}
                          </button>
                        ) : (
                          <div key={stage}>{stepContent}</div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
