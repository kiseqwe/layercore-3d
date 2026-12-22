import { InlineKeyboard, Keyboard } from 'grammy'
import type {
  BugReport,
  BugStatus,
  LayerHeightMm,
  MaterialSpec,
  MaterialUseCase,
  OrderStatus,
  PrintOrder,
  TroubleshootCase,
} from '../../src/types/index.ts'
import { calculateVolumeDiscount } from '../store.ts'
import type { ClientMode, TelegramClient } from './storage.ts'

export const BTN_MATERIALS = '🧵 Вибір пластику'
export const BTN_TROUBLESHOOTING = '🛠 Проблеми друку'
export const BTN_ORDER = '📦 Замовити деталь'
export const BTN_MY_ORDERS = '📋 Мої замовлення'
export const BTN_BUG = '🐞 Помилка в ПЗ'
export const BTN_MANAGER = '👨‍💼 Покликати менеджера'

export const USE_CASE_LABELS: Record<MaterialUseCase, string> = {
  prototype: 'Прототипи / макети',
  mechanical: 'Міцні / механіка',
  outdoor: 'Вулиця / UV',
  flexible: 'Гнучкі деталі',
}

export const ORDER_STATUS_LIST: OrderStatus[] = ['Новий', 'Слайсинг', 'Друк', 'Готово']
export const BUG_STATUS_LIST: BugStatus[] = ['Новий', 'В роботі', 'Вирішено']

const ORDER_STATUS_SHORT: Record<OrderStatus, string> = {
  Новий: '🆕 Новий',
  Слайсинг: '🧩 Слайсинг',
  Друк: '🖨 Друк',
  Готово: '✅ Готово',
}

const BUG_STATUS_SHORT: Record<BugStatus, string> = {
  Новий: '🆕 Новий',
  'В роботі': '🔧 В роботі',
  Вирішено: '✅ Вирішено',
}

const LAYER_MULT: Record<LayerHeightMm, number> = {
  0.12: 1.25,
  0.2: 1.0,
  0.28: 0.9,
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/**
 * Converts basic Markdown from LLM output to safe Telegram HTML.
 */
export function markdownToTelegramHtml(raw: string): string {
  let text = escapeHtml(raw)
  // Code blocks
  text = text.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, (_m, code: string) => `<pre>${code.trim()}</pre>`)
  // Inline code
  text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>')
  // Bold **text**
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
  // Headings ### Title -> bold
  text = text.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>')
  // Strip markdown horizontal rules
  text = text.replace(/^---+$/gm, '')
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

export function mainMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text(BTN_MATERIALS)
    .text(BTN_TROUBLESHOOTING)
    .row()
    .text(BTN_ORDER)
    .text(BTN_MY_ORDERS)
    .row()
    .text(BTN_BUG)
    .text(BTN_MANAGER)
    .resized()
}

export function useCaseFilterKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Усі матеріали', 'matfilter:all')
    .text('Прототипи', 'matfilter:prototype')
    .row()
    .text('Міцні / механіка', 'matfilter:mechanical')
    .text('Вулиця / UV', 'matfilter:outdoor')
    .row()
    .text('Гнучкі', 'matfilter:flexible')
    .text('🤖 Запитати ШІ', 'ai:materials')
}

export function materialsListKeyboard(materials: MaterialSpec[]): InlineKeyboard {
  const kb = new InlineKeyboard()
  materials.forEach((mat, idx) => {
    kb.text(`${mat.name} · ${mat.pricePerGramUah} грн/г`, `mat:${mat.id}`)
    if (idx % 2 === 1) kb.row()
  })
  if (materials.length % 2 === 1) kb.row()
  kb.text('« До фільтрів', 'matfilter:menu').text('🤖 Порада ШІ', 'ai:materials')
  return kb
}

export function materialCardKeyboard(matId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text('📦 Замовити з цим пластиком', `ordmat:${matId}`)
    .row()
    .text('« До списку матеріалів', 'matfilter:all')
    .text('🤖 Запитати ШІ', `ai:mat:${matId}`)
}

export function formatMaterialCard(mat: MaterialSpec): string {
  const tags = mat.useCases.map((u) => USE_CASE_LABELS[u] || u).join(', ')
  return [
    `<b>${escapeHtml(mat.name)}</b>`,
    `💰 Ціна: <b>${mat.pricePerGramUah} грн/г</b> (+50 грн підготовка моделі)`,
    `🌡 Сопло: <code>${escapeHtml(mat.nozzleTemp)}</code> · Стіл: <code>${escapeHtml(mat.bedTemp)}</code>`,
    `🔥 Термостійкість: до <b>${mat.heatLimitC} °C</b>`,
    `🎯 Призначення: ${escapeHtml(tags)}`,
    '',
    escapeHtml(mat.summary),
  ].join('\n')
}

export function troubleshootingListKeyboard(cases: TroubleshootCase[]): InlineKeyboard {
  const kb = new InlineKeyboard()
  for (const c of cases) {
    kb.text(c.title.slice(0, 48), `tb:${c.id}`).row()
  }
  kb.text('🤖 Описати іншу проблему ШІ', 'ai:troubleshooting')
  return kb
}

export function troubleshootingCardKeyboard(caseId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text('Не допомогло → ШІ (Level 2)', `ai:tb:${caseId}`)
    .row()
    .text('👨‍💼 Покликати менеджера', 'call:manager')
    .text('« Усі проблеми', 'tb:list')
}

export function formatTroubleshootingCard(item: TroubleshootCase): string {
  const steps = item.solution.map((s, i) => `${i + 1}. ${escapeHtml(s)}`).join('\n')
  return [
    `<b>${escapeHtml(item.title)}</b>`,
    '',
    `<b>Симптом:</b> ${escapeHtml(item.symptom)}`,
    `<b>Причина:</b> ${escapeHtml(item.cause)}`,
    '',
    '<b>Що перевірити:</b>',
    steps,
  ].join('\n')
}

export function previewOrderPrice(
  pricePerGramUah: number,
  grams: number,
  quantity: number,
  layerHeightMm: LayerHeightMm,
): { totalUah: number; discountPercent: number } {
  const safeGrams = Math.max(5, Math.round(grams))
  const safeQty = Math.max(1, Math.round(quantity))
  const discountPercent = calculateVolumeDiscount(safeQty)
  const raw = safeGrams * safeQty * pricePerGramUah * (LAYER_MULT[layerHeightMm] ?? 1)
  const totalUah = Math.round(raw * (1 - discountPercent / 100) + 50)
  return { totalUah, discountPercent }
}

export function orderStatusKeyboard(orderId: string, current: OrderStatus): InlineKeyboard {
  const kb = new InlineKeyboard()
  ORDER_STATUS_LIST.forEach((status, idx) => {
    const label = status === current ? `• ${ORDER_STATUS_SHORT[status]} •` : ORDER_STATUS_SHORT[status]
    kb.text(label, `ordst:${orderId}:${idx}`)
    if (idx === 1) kb.row()
  })
  return kb
}

export function bugStatusKeyboard(bugId: string, current: BugStatus): InlineKeyboard {
  const kb = new InlineKeyboard()
  BUG_STATUS_LIST.forEach((status, idx) => {
    const label = status === current ? `• ${BUG_STATUS_SHORT[status]} •` : BUG_STATUS_SHORT[status]
    kb.text(label, `bugst:${bugId}:${idx}`)
  })
  return kb
}

export function clientModeKeyboard(tgId: number, mode: ClientMode): InlineKeyboard {
  const kb = new InlineKeyboard()
  if (mode === 'ai') {
    kb.text('👨‍💼 Пауза ШІ (перехопити)', `climode:${tgId}:human`)
  } else {
    kb.text('🤖 Повернути ШІ', `climode:${tgId}:ai`)
  }
  return kb
}

export function formatOrderCard(
  order: PrintOrder,
  materialName: string,
  client?: TelegramClient | null,
): string {
  const lines = [
    `<b>📦 Замовлення ${escapeHtml(order.id)}</b>`,
    `Статус: <b>${escapeHtml(ORDER_STATUS_SHORT[order.status] ?? order.status)}</b>`,
    '',
    `👤 Клієнт: ${escapeHtml(order.customerName)}`,
    `📞 Контакт: ${escapeHtml(order.contact)}`,
    `🧩 Деталь: <b>${escapeHtml(order.partName)}</b>`,
    `🧵 Матеріал: ${escapeHtml(materialName)} · Шар: ${order.layerHeightMm ?? 0.2} мм`,
    `⚖️ Вага: ${order.estimatedGrams} г × ${order.quantity} шт.`,
  ]
  if (order.discountPercent && order.discountPercent > 0) {
    lines.push(`🏷 Знижка на тираж: -${order.discountPercent}%`)
  }
  if (order.fileName && order.fileName !== 'Не прикріплено') {
    lines.push(`📎 Файл: <code>${escapeHtml(order.fileName)}</code>`)
  }
  lines.push(`💰 Разом: <b>${order.totalPriceUah} грн</b>`)
  if (order.estimatedMinutes) {
    const h = Math.floor(order.estimatedMinutes / 60)
    const m = order.estimatedMinutes % 60
    lines.push(`⏱ Оцінка друку: ~${h > 0 ? `${h} год ` : ''}${m} хв`)
  }
  if (client?.topicId) {
    lines.push(`💬 TG ID: <code>${client.tgId}</code> (топік #${client.topicId})`)
  }
  return lines.join('\n')
}

export function formatBugCard(bug: BugReport, client?: TelegramClient | null): string {
  const lines = [
    `<b>🐞 Помилка ${escapeHtml(bug.id)}</b>`,
    `Статус: <b>${escapeHtml(BUG_STATUS_SHORT[bug.status] ?? bug.status)}</b>`,
    `Критичність: ${escapeHtml(bug.severity)} · Модуль: ${escapeHtml(bug.module)}`,
    `👤 Репортер: ${escapeHtml(bug.reporter)}`,
    '',
    escapeHtml(bug.description),
  ]
  if (client) {
    lines.push('', `TG ID: <code>${client.tgId}</code>${client.username ? ` (@${escapeHtml(client.username)})` : ''}`)
  }
  return lines.join('\n')
}
