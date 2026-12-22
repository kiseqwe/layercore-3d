import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { type Bot, type Context, InlineKeyboard } from 'grammy'
import type { AuthUser, LayerHeightMm, MaterialUseCase } from '../../src/types/index.ts'
import { generateAiReply } from '../ai.ts'
import { createBug, createOrder, listOrdersByUser, readDb } from '../store.ts'
import { ensureClientTopic, notifyNewBug, notifyNewOrder, sendToClientTopic } from './admin.ts'
import type { BotConfig } from './config.ts'
import {
  BTN_BUG,
  BTN_MANAGER,
  BTN_MATERIALS,
  BTN_MY_ORDERS,
  BTN_ORDER,
  BTN_TROUBLESHOOTING,
  USE_CASE_LABELS,
  escapeHtml,
  formatMaterialCard,
  formatTroubleshootingCard,
  mainMenuKeyboard,
  markdownToTelegramHtml,
  materialCardKeyboard,
  materialsListKeyboard,
  previewOrderPrice,
  troubleshootingCardKeyboard,
  troubleshootingListKeyboard,
  useCaseFilterKeyboard,
} from './menus.ts'
import {
  appendHistoryMessage,
  clearSession,
  getRecentHistory,
  getSession,
  saveSession,
  setClientMode,
  upsertClient,
  type OrderDraft,
  type TelegramClient,
} from './storage.ts'

function getFullName(ctx: Context): string {
  const first = ctx.from?.first_name?.trim() ?? ''
  const last = ctx.from?.last_name?.trim() ?? ''
  return `${first} ${last}`.trim() || ctx.from?.username || `User ${ctx.from?.id ?? ''}`
}

function getOrCreateClient(ctx: Context): TelegramClient | null {
  if (!ctx.from) return null
  return upsertClient({
    tgId: ctx.from.id,
    username: ctx.from.username,
    fullName: getFullName(ctx),
  })
}

function buildAiUser(client: TelegramClient): AuthUser {
  return {
    id: `tg:${client.tgId}`,
    username: client.username ?? `tg_${client.tgId}`,
    name: client.fullName,
    role: 'user',
    createdAt: client.createdAt,
  }
}

async function sendAiAnswer(
  bot: Bot,
  config: BotConfig,
  ctx: Context,
  client: TelegramClient,
  prompt: string,
  displayUserText?: string,
): Promise<void> {
  await ctx.replyWithChatAction('typing').catch(() => {})
  const history = getRecentHistory(client.tgId, 10)
  const result = await generateAiReply(prompt, history, buildAiUser(client))

  appendHistoryMessage(client.tgId, 'user', displayUserText ?? prompt)
  appendHistoryMessage(client.tgId, 'assistant', result.reply)

  const kb = new InlineKeyboard()
  if (result.recommendedMaterialId && result.recommendedMaterialName) {
    kb.text(`📦 Замовити ${result.recommendedMaterialName}`, `ordmat:${result.recommendedMaterialId}`).row()
  }
  kb.text('👨‍💼 Покликати менеджера', 'call:manager')

  const html = markdownToTelegramHtml(result.reply)
  try {
    await ctx.reply(html.slice(0, 4000), { parse_mode: 'HTML', reply_markup: kb })
  } catch {
    await ctx.reply(result.reply.slice(0, 4000), { reply_markup: kb })
  }

  await sendToClientTopic(
    bot,
    config,
    client,
    `👤 ${escapeHtml(displayUserText ?? prompt)}\n\n🤖 <b>ШІ:</b> ${html.slice(0, 3200)}`,
  )
}

async function startOrderFlow(ctx: Context, tgId: number, presetMaterialId?: string): Promise<void> {
  const draft: OrderDraft = presetMaterialId ? { materialId: presetMaterialId } : {}
  saveSession(tgId, 'order', 'part_name', draft)
  await ctx.reply(
    [
      '<b>📦 Нове замовлення</b>',
      'Крок 1: напишіть <b>назву або короткий опис деталі</b> (наприклад: «Корпус датчика» або «Кронштейн камери»).',
      '',
      'Щоб скасувати — /cancel',
    ].join('\n'),
    { parse_mode: 'HTML' },
  )
}

function buildOrderMaterialKeyboard(): InlineKeyboard {
  const materials = readDb().materials
  const kb = new InlineKeyboard()
  materials.forEach((m, idx) => {
    kb.text(`${m.name} (${m.pricePerGramUah} грн/г)`, `ordstepmat:${m.id}`)
    if (idx % 2 === 1) kb.row()
  })
  if (materials.length % 2 === 1) kb.row()
  kb.text('✖️ Скасувати', 'ord:cancel')
  return kb
}

function buildFileStepKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Пропустити файл →', 'ord:skipfile')
    .row()
    .text('✖️ Скасувати', 'ord:cancel')
}

function buildLayerStepKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('0.12 мм (Точно ×1.25)', 'ordlayer:0.12')
    .row()
    .text('0.20 мм (Стандарт ×1.0)', 'ordlayer:0.2')
    .row()
    .text('0.28 мм (Швидко ×0.9)', 'ordlayer:0.28')
    .row()
    .text('✖️ Скасувати', 'ord:cancel')
}

async function showOrderConfirmation(ctx: Context, tgId: number, draft: OrderDraft): Promise<void> {
  const materials = readDb().materials
  const mat = materials.find((m) => m.id === draft.materialId) ?? materials[0]
  const grams = draft.estimatedGrams ?? 35
  const qty = draft.quantity ?? 1
  const layer = draft.layerHeightMm ?? 0.2
  const { totalUah, discountPercent } = previewOrderPrice(mat.pricePerGramUah, grams, qty, layer)

  saveSession(tgId, 'order', 'confirm', {
    ...draft,
    materialId: mat.id,
    estimatedGrams: grams,
    quantity: qty,
    layerHeightMm: layer,
  })

  const lines = [
    '<b>Перевірте замовлення:</b>',
    `• Деталь: <b>${escapeHtml(draft.partName ?? 'Деталь')}</b>`,
    `• Матеріал: <b>${escapeHtml(mat.name)}</b> · Шар: ${layer} мм`,
    `• Вага: ${grams} г × ${qty} шт.`,
    `• Файл: ${draft.fileName ? `<code>${escapeHtml(draft.fileName)}</code>` : 'без файлу'}`,
    `• Контакт: ${escapeHtml(draft.contact ?? '—')}`,
  ]
  if (discountPercent > 0) {
    lines.push(`• Знижка на тираж: <b>-${discountPercent}%</b>`)
  }
  lines.push('', `💰 Орієнтовна вартість: <b>${totalUah} грн</b> (з урахуванням 50 грн підготовки).`)

  await ctx.reply(lines.join('\n'), {
    parse_mode: 'HTML',
    reply_markup: new InlineKeyboard()
      .text('✅ Підтвердити замовлення', 'ord:confirm')
      .row()
      .text('✖️ Скасувати', 'ord:cancel'),
  })
}

async function triggerHumanHandover(
  bot: Bot,
  config: BotConfig,
  ctx: Context,
  client: TelegramClient,
  reason?: string,
): Promise<void> {
  clearSession(client.tgId)
  setClientMode(client.tgId, 'human')
  client.mode = 'human'

  await ctx.reply(
    '👨‍💼 Менеджера викликано! ШІ поставлено на паузу. Напишіть, чим допомогти — відповідь прийде прямо сюди.',
    { reply_markup: mainMenuKeyboard() },
  )

  await sendToClientTopic(
    bot,
    config,
    client,
    `🔔 <b>Клієнт покликав менеджера!</b>${reason ? `\nПричина: ${escapeHtml(reason)}` : ''}\nШІ поставлено на паузу.`,
    { withModeButtons: true },
  )
}

async function downloadTelegram3DFile(
  bot: Bot,
  config: BotConfig,
  fileId: string,
  originalName: string,
): Promise<{ storedFileName: string; savedPath: string }> {
  const tgFile = await bot.api.getFile(fileId)
  if (!tgFile.file_path) {
    throw new Error('Telegram did not return file_path')
  }
  const url = `https://api.telegram.org/file/bot${config.token}/${tgFile.file_path}`
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while downloading Telegram file`)
  }
  const buffer = Buffer.from(await res.arrayBuffer())

  const ext = path.extname(originalName).toLowerCase()
  const safeStem =
    path
      .basename(originalName, ext)
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 60) || 'model'
  const storedFileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeStem}${ext}`
  fs.mkdirSync(config.uploadsDir, { recursive: true })
  const savedPath = path.join(config.uploadsDir, storedFileName)
  fs.writeFileSync(savedPath, buffer)

  return { storedFileName, savedPath }
}

export function registerClientHandlers(bot: Bot, config: BotConfig): void {
  const isPrivate = (ctx: Context) => ctx.chat?.type === 'private'

  bot.command('start', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    clearSession(client.tgId)
    void ensureClientTopic(bot, config, client)

    await ctx.reply(
      [
        `Вітаю, <b>${escapeHtml(client.fullName)}</b>! 👋`,
        'Я бот-помічник <b>LayerCore 3D</b>.',
        '',
        'Чим можу допомогти:',
        '• підібрати пластик під задачу;',
        '• допомогти з діагностикою дефектів друку;',
        '• оформити замовлення на деталь (з 3D-файлом або без);',
        '• передати повідомлення про помилку в ПЗ;',
        '• або просто напишіть питання — відповість <b>ШІ-інженер</b> із нашою базою знань.',
      ].join('\n'),
      { parse_mode: 'HTML', reply_markup: mainMenuKeyboard() },
    )
  })

  bot.command('menu', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (client) clearSession(client.tgId)
    await ctx.reply('Оберіть розділ або просто напишіть запитання ШІ:', {
      reply_markup: mainMenuKeyboard(),
    })
  })

  bot.command('cancel', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    clearSession(client.tgId)
    await ctx.reply('Поточну дію скасовано.', { reply_markup: mainMenuKeyboard() })
  })

  bot.command('human', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    await triggerHumanHandover(bot, config, ctx, client, 'команда /human')
  })

  bot.command('ai', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    setClientMode(client.tgId, 'ai')
    await ctx.reply('🤖 ШІ-помічник знову активний. Задавайте запитання!', {
      reply_markup: mainMenuKeyboard(),
    })
    await sendToClientTopic(bot, config, client, '🤖 Клієнт повернув режим ШІ (/ai).', {
      withModeButtons: true,
    })
  })

  // Main menu button handlers
  bot.hears(BTN_MATERIALS, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (client) clearSession(client.tgId)
    await ctx.reply('<b>🧵 Вибір пластику</b>\nОберіть задачу або перегляньте всі матеріали:', {
      parse_mode: 'HTML',
      reply_markup: useCaseFilterKeyboard(),
    })
  })

  bot.hears(BTN_TROUBLESHOOTING, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (client) clearSession(client.tgId)
    const cases = readDb().troubleshooting
    await ctx.reply('<b>🛠 Проблеми 3D-друку</b>\nОберіть симптом, щоб отримати чеклист:', {
      parse_mode: 'HTML',
      reply_markup: troubleshootingListKeyboard(cases),
    })
  })

  bot.hears(BTN_ORDER, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    await startOrderFlow(ctx, client.tgId)
  })

  bot.hears(BTN_MY_ORDERS, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    const orders = listOrdersByUser(`tg:${client.tgId}`).slice(0, 5)
    if (orders.length === 0) {
      await ctx.reply('У вас ще немає замовлень у цьому боті. Натисніть «📦 Замовити деталь».', {
        reply_markup: mainMenuKeyboard(),
      })
      return
    }
    const materials = new Map(readDb().materials.map((m) => [m.id, m.name]))
    const lines = orders.map(
      (o) =>
        `• <b>${escapeHtml(o.id)}</b> — ${escapeHtml(o.partName)} (${escapeHtml(materials.get(o.materialId) ?? o.materialId)}, ${o.quantity} шт., ${o.totalPriceUah} грн) — <b>${escapeHtml(o.status)}</b>`,
    )
    await ctx.reply(['<b>📋 Ваші останні замовлення:</b>', '', ...lines].join('\n'), {
      parse_mode: 'HTML',
      reply_markup: mainMenuKeyboard(),
    })
  })

  bot.hears(BTN_BUG, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    saveSession(client.tgId, 'bug', 'description', {})
    await ctx.reply(
      '<b>🐞 Помилка в ПЗ</b>\nОпишіть одним повідомленням, що сталося (або /cancel для скасування):',
      { parse_mode: 'HTML' },
    )
  })

  bot.hears(BTN_MANAGER, async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    await triggerHumanHandover(bot, config, ctx, client, 'натиснув кнопку меню')
  })

  // Callback queries for materials
  bot.callbackQuery(/^matfilter:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const filter = ctx.match[1]
    if (filter === 'menu') {
      await ctx.editMessageText('<b>🧵 Вибір пластику</b>\nОберіть задачу або перегляньте всі матеріали:', {
        parse_mode: 'HTML',
        reply_markup: useCaseFilterKeyboard(),
      })
      return
    }
    const all = readDb().materials
    const list =
      filter === 'all' ? all : all.filter((m) => m.useCases.includes(filter as MaterialUseCase))
    const title =
      filter === 'all'
        ? 'Усі матеріали'
        : (USE_CASE_LABELS[filter as MaterialUseCase] ?? filter)
    await ctx.editMessageText(
      list.length > 0
        ? `<b>🧵 ${escapeHtml(title)}</b>\nОберіть пластик, щоб побачити характеристики:`
        : 'Для цієї категорії ще немає матеріалів у каталозі.',
      { parse_mode: 'HTML', reply_markup: materialsListKeyboard(list) },
    )
  })

  bot.callbackQuery(/^mat:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const mat = readDb().materials.find((m) => m.id === ctx.match[1])
    if (!mat) {
      await ctx.reply('Матеріал не знайдено.')
      return
    }
    await ctx.editMessageText(formatMaterialCard(mat), {
      parse_mode: 'HTML',
      reply_markup: materialCardKeyboard(mat.id),
    })
  })

  bot.callbackQuery(/^ordmat:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    await startOrderFlow(ctx, client.tgId, ctx.match[1])
  })

  // Callback queries for troubleshooting
  bot.callbackQuery('tb:list', async (ctx) => {
    await ctx.answerCallbackQuery()
    const cases = readDb().troubleshooting
    await ctx.editMessageText('<b>🛠 Проблеми 3D-друку</b>\nОберіть симптом, щоб отримати чеклист:', {
      parse_mode: 'HTML',
      reply_markup: troubleshootingListKeyboard(cases),
    })
  })

  bot.callbackQuery(/^tb:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const item = readDb().troubleshooting.find((c) => c.id === ctx.match[1])
    if (!item) return
    await ctx.editMessageText(formatTroubleshootingCard(item), {
      parse_mode: 'HTML',
      reply_markup: troubleshootingCardKeyboard(item.id),
    })
  })

  // Callback queries for AI prompts and manager call
  bot.callbackQuery('call:manager', async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    await triggerHumanHandover(bot, config, ctx, client, 'натиснув inline-кнопку')
  })

  bot.callbackQuery(/^ai:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    const target = ctx.match[1]
    if (target === 'materials') {
      await ctx.reply(
        'Напишіть, для чого потрібна деталь (наприклад: «вуличне кріплення під сонце» або «гнучка прокладка») — ШІ підбере пластик.',
      )
      return
    }
    if (target === 'troubleshooting') {
      await ctx.reply(
        'Опишіть дефект (матеріал, температура сопла/столу, що саме пішло не так) — ШІ допоможе розібратися.',
      )
      return
    }
    if (target.startsWith('mat:')) {
      const mat = readDb().materials.find((m) => m.id === target.slice(4))
      if (!mat) return
      await sendAiAnswer(
        bot,
        config,
        ctx,
        client,
        `Розкажи коротко про практичні особливості, допуски та типові помилки при друці пластиком ${mat.name}.`,
        `Особливості друку ${mat.name}`,
      )
      return
    }
    if (target.startsWith('tb:')) {
      const item = readDb().troubleshooting.find((c) => c.id === target.slice(3))
      if (!item) return
      await sendAiAnswer(
        bot,
        config,
        ctx,
        client,
        `Я вже виконав базові 3 кроки для проблеми «${item.title}», але це не допомогло. Дай поглиблену діагностику Level 2.`,
        `Не допомогли базові кроки: ${item.title}`,
      )
    }
  })

  // Order FSM inline callbacks
  bot.callbackQuery('ord:cancel', async (ctx) => {
    await ctx.answerCallbackQuery({ text: 'Скасовано' })
    const client = getOrCreateClient(ctx)
    if (client) clearSession(client.tgId)
    await ctx.editMessageText('Оформлення замовлення скасовано.').catch(() => {})
  })

  bot.callbackQuery(/^ordstepmat:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    const session = getSession(client.tgId)
    if (session.flow !== 'order') return
    const draft: OrderDraft = { ...session.draft, materialId: ctx.match[1] }
    saveSession(client.tgId, 'order', 'file', draft)
    await ctx.editMessageText(
      'Крок 3: надішліть 3D-файл (<code>.stl</code>, <code>.step</code>, <code>.stp</code>, <code>.obj</code>, <code>.3mf</code> до 20 МБ) або натисніть «Пропустити файл».',
      { parse_mode: 'HTML', reply_markup: buildFileStepKeyboard() },
    )
  })

  bot.callbackQuery('ord:skipfile', async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    const session = getSession(client.tgId)
    if (session.flow !== 'order') return
    saveSession(client.tgId, 'order', 'grams', session.draft)
    await ctx.editMessageText('Крок 4: введіть орієнтовну вагу <b>однієї</b> деталі в грамах (наприклад: <code>45</code>).', {
      parse_mode: 'HTML',
    })
  })

  bot.callbackQuery(/^ordlayer:(0\.12|0\.2|0\.28)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    const session = getSession(client.tgId)
    if (session.flow !== 'order') return
    const layerHeightMm = Number(ctx.match[1]) as LayerHeightMm
    const draft: OrderDraft = { ...session.draft, layerHeightMm }
    saveSession(client.tgId, 'order', 'contact', draft)
    const suggested = client.username ? `@${client.username}` : ''
    await ctx.editMessageText(
      `Крок 7: введіть ваш контакт (телефон або @username)${suggested ? `, наприклад <code>${escapeHtml(suggested)}</code>` : ''}.`,
      { parse_mode: 'HTML' },
    )
  })

  bot.callbackQuery('ord:confirm', async (ctx) => {
    await ctx.answerCallbackQuery()
    const client = getOrCreateClient(ctx)
    if (!client) return
    const session = getSession(client.tgId)
    if (session.flow !== 'order' || session.step !== 'confirm') {
      await ctx.reply('Чернетка замовлення вже неактуальна. Почніть заново: «📦 Замовити деталь».')
      return
    }

    const d = session.draft
    const order = createOrder({
      userId: `tg:${client.tgId}`,
      customerName: client.fullName,
      contact: d.contact || (client.username ? `@${client.username}` : `tg:${client.tgId}`),
      partName: d.partName || 'Деталь із Telegram',
      fileName: d.fileName,
      storedFileName: d.storedFileName,
      fileSizeBytes: d.fileSizeBytes,
      materialId: d.materialId || 'pla',
      layerHeightMm: d.layerHeightMm || 0.2,
      estimatedGrams: d.estimatedGrams || 35,
      quantity: d.quantity || 1,
    })

    clearSession(client.tgId)

    const savedFilePath = d.storedFileName ? path.join(config.uploadsDir, d.storedFileName) : undefined
    await ctx
      .editMessageText(
        [
          `✅ <b>Замовлення ${escapeHtml(order.id)} прийнято!</b>`,
          `Деталь: ${escapeHtml(order.partName)} (${order.quantity} шт.)`,
          `Разом: <b>${order.totalPriceUah} грн</b>`,
          '',
          'Ви отримаєте сповіщення щойно статус зміниться. Переглянути — «📋 Мої замовлення».',
        ].join('\n'),
        { parse_mode: 'HTML' },
      )
      .catch(() => {})

    await notifyNewOrder(
      bot,
      config,
      order,
      client,
      savedFilePath && fs.existsSync(savedFilePath) ? savedFilePath : undefined,
    )
  })

  // Document uploads (for order 3D file or relay to admin in human mode)
  bot.on('message:document', async (ctx) => {
    if (!isPrivate(ctx)) return
    const client = getOrCreateClient(ctx)
    if (!client) return
    const doc = ctx.message.document
    const session = getSession(client.tgId)

    if (session.flow === 'order' && session.step === 'file') {
      const originalName = doc.file_name || 'model.stl'
      const ext = path.extname(originalName).toLowerCase()
      if (!config.allowed3DExts.has(ext)) {
        await ctx.reply(
          'Підтримуються лише 3D-файли: <code>.stl</code>, <code>.step</code>, <code>.stp</code>, <code>.obj</code>, <code>.3mf</code>.',
          { parse_mode: 'HTML', reply_markup: buildFileStepKeyboard() },
        )
        return
      }
      if (doc.file_size && doc.file_size > config.maxFileSizeBytes) {
        await ctx.reply(
          'Файл перевищує ліміт Telegram Bot API (20 МБ). Надішліть менший файл або пропустіть цей крок і завантажте на сайті.',
          { reply_markup: buildFileStepKeyboard() },
        )
        return
      }
      try {
        const saved = await downloadTelegram3DFile(bot, config, doc.file_id, originalName)
        const draft: OrderDraft = {
          ...session.draft,
          fileName: originalName,
          storedFileName: saved.storedFileName,
          fileSizeBytes: doc.file_size,
        }
        saveSession(client.tgId, 'order', 'grams', draft)
        await ctx.reply(
          `📎 Файл <code>${escapeHtml(originalName)}</code> збережено.\nКрок 4: введіть орієнтовну вагу <b>однієї</b> деталі в грамах (наприклад: <code>45</code>).`,
          { parse_mode: 'HTML' },
        )
      } catch (err) {
        console.error('[bot] Failed to download 3D file', err)
        await ctx.reply('Не вдалося завантажити файл. Спробуйте ще раз або пропустіть цей крок.', {
          reply_markup: buildFileStepKeyboard(),
        })
      }
      return
    }

    if (config.adminGroupId) {
      const topicId = await ensureClientTopic(bot, config, client)
      if (topicId) {
        await bot.api
          .copyMessage(config.adminGroupId, ctx.chat.id, ctx.message.message_id, {
            message_thread_id: topicId,
          })
          .catch(() => {})
      }
    }
    if (client.mode === 'ai') {
      await ctx.reply('Файл передано в роботу. Щоб оформити замовлення з 3D-файлом, натисніть «📦 Замовити деталь».')
    }
  })

  // Text messages: FSM steps, human relay, or AI+RAG assistant
  bot.on('message:text', async (ctx) => {
    if (!isPrivate(ctx)) return
    const text = ctx.message.text.trim()
    if (!text || text.startsWith('/')) return

    const client = getOrCreateClient(ctx)
    if (!client) return
    const session = getSession(client.tgId)

    // Bug report FSM
    if (session.flow === 'bug' && session.step === 'description') {
      const bug = createBug({
        title: text.slice(0, 60),
        module: 'Telegram-бот',
        severity: 'Середня',
        description: text,
        reporter: client.username ? `${client.fullName} (@${client.username})` : client.fullName,
      })
      clearSession(client.tgId)
      await ctx.reply(
        `✅ Дякую! Помилку зареєстровано під номером <b>${escapeHtml(bug.id)}</b> і передано команді.`,
        { parse_mode: 'HTML', reply_markup: mainMenuKeyboard() },
      )
      await notifyNewBug(bot, config, bug, client)
      return
    }

    // Order FSM text steps
    if (session.flow === 'order') {
      if (session.step === 'part_name') {
        const draft: OrderDraft = { ...session.draft, partName: text.slice(0, 120) }
        if (draft.materialId) {
          saveSession(client.tgId, 'order', 'file', draft)
          await ctx.reply(
            'Крок 3: надішліть 3D-файл (<code>.stl</code>, <code>.step</code>, <code>.stp</code>, <code>.obj</code>, <code>.3mf</code> до 20 МБ) або натисніть «Пропустити файл».',
            { parse_mode: 'HTML', reply_markup: buildFileStepKeyboard() },
          )
        } else {
          saveSession(client.tgId, 'order', 'material', draft)
          await ctx.reply('Крок 2: оберіть матеріал для друку:', {
            reply_markup: buildOrderMaterialKeyboard(),
          })
        }
        return
      }

      if (session.step === 'grams') {
        const grams = Number(text.replace(',', '.'))
        if (!Number.isFinite(grams) || grams < 5 || grams > 50000) {
          await ctx.reply('Введіть число від 5 до 50000 грамів (наприклад: 45).')
          return
        }
        saveSession(client.tgId, 'order', 'quantity', {
          ...session.draft,
          estimatedGrams: Math.round(grams),
        })
        await ctx.reply('Крок 5: введіть кількість деталей (тираж, від 1 шт.):')
        return
      }

      if (session.step === 'quantity') {
        const qty = Number(text)
        if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
          await ctx.reply('Введіть ціле число від 1 до 10000.')
          return
        }
        saveSession(client.tgId, 'order', 'layer', { ...session.draft, quantity: qty })
        await ctx.reply('Крок 6: оберіть висоту шару:', {
          reply_markup: buildLayerStepKeyboard(),
        })
        return
      }

      if (session.step === 'contact') {
        const draft: OrderDraft = { ...session.draft, contact: text.slice(0, 100) }
        await showOrderConfirmation(ctx, client.tgId, draft)
        return
      }
    }

    // Human mode: relay to client topic without AI
    if (client.mode === 'human') {
      await sendToClientTopic(bot, config, client, `👤 <b>Клієнт:</b> ${escapeHtml(text)}`)
      return
    }

    // AI mode: answer using LayerCore 3D RAG + Groq orchestrator
    await sendAiAnswer(bot, config, ctx, client, text)
  })
}
