import { type Bot, type Context, InputFile } from 'grammy'
import type { BugReport, PrintOrder } from '../../src/types/index.ts'
import {
  findOrderById,
  listOrdersByUser,
  readDb,
  updateBugStatus,
  updateOrderStatus,
} from '../store.ts'
import type { BotConfig } from './config.ts'
import {
  BUG_STATUS_LIST,
  ORDER_STATUS_LIST,
  bugStatusKeyboard,
  clientModeKeyboard,
  escapeHtml,
  formatBugCard,
  formatOrderCard,
  orderStatusKeyboard,
} from './menus.ts'
import {
  findBugById,
  getClientById,
  getClientByTopicId,
  setClientMode,
  setClientTopicId,
  type TelegramClient,
} from './storage.ts'

export function isAdminContext(ctx: Context, config: BotConfig): boolean {
  const chatId = ctx.chat?.id
  if (config.adminGroupId && chatId === config.adminGroupId) return true
  const username = ctx.from?.username?.toLowerCase()
  return Boolean(username && config.adminUsernames.has(username))
}

function buildTopicTitle(client: TelegramClient): string {
  const handle = client.username ? ` (@${client.username})` : ` #${client.tgId}`
  return `${client.fullName}${handle}`.slice(0, 120)
}

function isThreadGoneError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err).toLowerCase()
  return msg.includes('thread not found') || msg.includes('topic_deleted') || msg.includes('topic closed')
}

export async function ensureClientTopic(
  bot: Bot,
  config: BotConfig,
  client: TelegramClient,
): Promise<number | null> {
  if (!config.adminGroupId) return null
  if (client.topicId) return client.topicId

  try {
    const topic = await bot.api.createForumTopic(config.adminGroupId, buildTopicTitle(client))
    setClientTopicId(client.tgId, topic.message_thread_id)
    client.topicId = topic.message_thread_id

    const handle = client.username ? `@${client.username}` : 'без username'
    await bot.api.sendMessage(
      config.adminGroupId,
      [
        `<b>Новий клієнт:</b> ${escapeHtml(client.fullName)} (${escapeHtml(handle)})`,
        `TG ID: <code>${client.tgId}</code>`,
        `Режим: <b>${client.mode === 'human' ? '👨‍💼 Менеджер' : '🤖 ШІ активний'}</b>`,
        '',
        'Команди в цій темі: /human (пауза ШІ), /ai (повернути ШІ), /status.',
        'Будь-яке звичайне повідомлення тут пересилається клієнту від імені бота.',
      ].join('\n'),
      {
        message_thread_id: topic.message_thread_id,
        parse_mode: 'HTML',
        reply_markup: clientModeKeyboard(client.tgId, client.mode),
      },
    )
    return topic.message_thread_id
  } catch (err) {
    console.error('[bot] Failed to create forum topic for client', client.tgId, err)
    return null
  }
}

export async function sendToClientTopic(
  bot: Bot,
  config: BotConfig,
  client: TelegramClient,
  htmlText: string,
  extra?: { withModeButtons?: boolean },
): Promise<void> {
  if (!config.adminGroupId) return
  let topicId = await ensureClientTopic(bot, config, client)
  if (!topicId) return

  const sendOptions = {
    message_thread_id: topicId,
    parse_mode: 'HTML' as const,
    ...(extra?.withModeButtons ? { reply_markup: clientModeKeyboard(client.tgId, client.mode) } : {}),
  }

  try {
    await bot.api.sendMessage(config.adminGroupId, htmlText.slice(0, 4000), sendOptions)
  } catch (err) {
    if (isThreadGoneError(err)) {
      setClientTopicId(client.tgId, null)
      client.topicId = undefined
      topicId = await ensureClientTopic(bot, config, client)
      if (!topicId) return
      await bot.api.sendMessage(config.adminGroupId, htmlText.slice(0, 4000), {
        ...sendOptions,
        message_thread_id: topicId,
      })
      return
    }
    console.error('[bot] Failed to send message to client topic', err)
  }
}

export async function notifyNewOrder(
  bot: Bot,
  config: BotConfig,
  order: PrintOrder,
  client: TelegramClient,
  savedFilePath?: string,
): Promise<void> {
  if (!config.adminGroupId) return
  const material = readDb().materials.find((m) => m.id === order.materialId)
  const card = formatOrderCard(order, material?.name ?? order.materialId, client)
  const threadId = config.ordersTopicId

  try {
    await bot.api.sendMessage(config.adminGroupId, card, {
      ...(threadId ? { message_thread_id: threadId } : {}),
      parse_mode: 'HTML',
      reply_markup: orderStatusKeyboard(order.id, order.status),
    })

    if (savedFilePath) {
      await bot.api.sendDocument(config.adminGroupId, new InputFile(savedFilePath, order.fileName), {
        ...(threadId ? { message_thread_id: threadId } : {}),
        caption: `📎 3D-файл до замовлення ${order.id}`,
      })
    }
  } catch (err) {
    console.error('[bot] Failed to notify admin group about order', order.id, err)
  }

  await sendToClientTopic(
    bot,
    config,
    client,
    `📦 Створено замовлення <b>${escapeHtml(order.id)}</b> — ${escapeHtml(order.partName)} (${order.totalPriceUah} грн).`,
  )
}

export async function notifyNewBug(
  bot: Bot,
  config: BotConfig,
  bug: BugReport,
  client: TelegramClient,
): Promise<void> {
  if (!config.adminGroupId) return
  const card = formatBugCard(bug, client)
  const threadId = config.bugsTopicId

  try {
    await bot.api.sendMessage(config.adminGroupId, card, {
      ...(threadId ? { message_thread_id: threadId } : {}),
      parse_mode: 'HTML',
      reply_markup: bugStatusKeyboard(bug.id, bug.status),
    })
  } catch (err) {
    console.error('[bot] Failed to notify admin group about bug', bug.id, err)
  }

  await sendToClientTopic(
    bot,
    config,
    client,
    `🐞 Клієнт надіслав помилку в ПЗ: <b>${escapeHtml(bug.id)}</b>.`,
  )
}

export function registerAdminHandlers(bot: Bot, config: BotConfig): void {
  // Helper command to discover group/topic IDs
  bot.command('chatid', async (ctx) => {
    const threadId = ctx.message?.message_thread_id
    const lines = [
      `<b>Chat ID:</b> <code>${ctx.chat.id}</code>`,
      `<b>Type:</b> ${ctx.chat.type}`,
    ]
    if (threadId) {
      lines.push(`<b>Topic (thread) ID:</b> <code>${threadId}</code>`)
    }
    await ctx.reply(lines.join('\n'), {
      parse_mode: 'HTML',
      ...(threadId ? { message_thread_id: threadId } : {}),
    })
  })

  // /human, /ai, /status inside a client topic in the admin supergroup
  bot.command('human', async (ctx) => {
    if (!config.adminGroupId || ctx.chat.id !== config.adminGroupId) return
    const threadId = ctx.message?.message_thread_id
    if (!threadId) return
    const client = getClientByTopicId(threadId)
    if (!client) {
      await ctx.reply('Ця тема не прив’язана до жодного клієнта.', { message_thread_id: threadId })
      return
    }
    setClientMode(client.tgId, 'human')
    await ctx.reply('👨‍💼 ШІ поставлено на паузу. Ваші повідомлення тут ідуть клієнту напряму.', {
      message_thread_id: threadId,
      reply_markup: clientModeKeyboard(client.tgId, 'human'),
    })
  })

  bot.command('ai', async (ctx) => {
    if (!config.adminGroupId || ctx.chat.id !== config.adminGroupId) return
    const threadId = ctx.message?.message_thread_id
    if (!threadId) return
    const client = getClientByTopicId(threadId)
    if (!client) {
      await ctx.reply('Ця тема не прив’язана до жодного клієнта.', { message_thread_id: threadId })
      return
    }
    setClientMode(client.tgId, 'ai')
    await ctx.reply('🤖 ШІ знову активний для цього клієнта.', {
      message_thread_id: threadId,
      reply_markup: clientModeKeyboard(client.tgId, 'ai'),
    })
    await bot.api
      .sendMessage(client.tgId, '🤖 ШІ-помічник знову на зв’язку. Можете ставити запитання!')
      .catch(() => {})
  })

  bot.command('status', async (ctx) => {
    if (!config.adminGroupId || ctx.chat.id !== config.adminGroupId) return
    const threadId = ctx.message?.message_thread_id
    if (!threadId) return
    const client = getClientByTopicId(threadId)
    if (!client) {
      await ctx.reply('Ця тема не прив’язана до жодного клієнта.', { message_thread_id: threadId })
      return
    }
    const orders = listOrdersByUser(`tg:${client.tgId}`).slice(0, 5)
    const orderLines =
      orders.length > 0
        ? orders.map((o) => `• ${escapeHtml(o.id)}: ${escapeHtml(o.partName)} — <b>${escapeHtml(o.status)}</b>`)
        : ['• Замовлень ще немає']

    await ctx.reply(
      [
        `<b>Статус клієнта:</b> ${escapeHtml(client.fullName)}`,
        `Режим: <b>${client.mode === 'human' ? '👨‍💼 Менеджер (ШІ на паузі)' : '🤖 ШІ активний'}</b>`,
        '',
        '<b>Останні замовлення:</b>',
        ...orderLines,
      ].join('\n'),
      {
        message_thread_id: threadId,
        parse_mode: 'HTML',
        reply_markup: clientModeKeyboard(client.tgId, client.mode),
      },
    )
  })

  // Inline button: change order status
  bot.callbackQuery(/^ordst:([^:]+):(\d+)$/, async (ctx) => {
    if (!isAdminContext(ctx, config)) {
      await ctx.answerCallbackQuery({ text: 'Немає прав адміністратора.', show_alert: true })
      return
    }
    const orderId = ctx.match[1]
    const statusIdx = Number(ctx.match[2])
    const nextStatus = ORDER_STATUS_LIST[statusIdx]
    if (!nextStatus) {
      await ctx.answerCallbackQuery({ text: 'Некоректний статус.' })
      return
    }

    const updated = updateOrderStatus(orderId, nextStatus)
    if (!updated) {
      await ctx.answerCallbackQuery({ text: 'Замовлення не знайдено.', show_alert: true })
      return
    }

    const tgId = updated.userId?.startsWith('tg:') ? Number(updated.userId.slice(3)) : undefined
    const client = tgId && Number.isFinite(tgId) ? getClientById(tgId) : null
    const material = readDb().materials.find((m) => m.id === updated.materialId)

    await ctx
      .editMessageText(formatOrderCard(updated, material?.name ?? updated.materialId, client), {
        parse_mode: 'HTML',
        reply_markup: orderStatusKeyboard(updated.id, updated.status),
      })
      .catch(() => {})

    await ctx.answerCallbackQuery({ text: `${orderId} → ${nextStatus}` })

    if (client) {
      await bot.api
        .sendMessage(
          client.tgId,
          `🔔 Статус вашого замовлення <b>${escapeHtml(updated.id)}</b> (${escapeHtml(updated.partName)}) оновлено: <b>${escapeHtml(nextStatus)}</b>.`,
          { parse_mode: 'HTML' },
        )
        .catch(() => {})
    }
  })

  // Inline button: change bug status
  bot.callbackQuery(/^bugst:([^:]+):(\d+)$/, async (ctx) => {
    if (!isAdminContext(ctx, config)) {
      await ctx.answerCallbackQuery({ text: 'Немає прав адміністратора.', show_alert: true })
      return
    }
    const bugId = ctx.match[1]
    const statusIdx = Number(ctx.match[2])
    const nextStatus = BUG_STATUS_LIST[statusIdx]
    if (!nextStatus) {
      await ctx.answerCallbackQuery({ text: 'Некоректний статус.' })
      return
    }

    const existing = findBugById(bugId)
    if (!existing) {
      await ctx.answerCallbackQuery({ text: 'Помилку не знайдено.', show_alert: true })
      return
    }
    const updated = updateBugStatus(bugId, nextStatus) ?? existing

    await ctx
      .editMessageText(formatBugCard(updated), {
        parse_mode: 'HTML',
        reply_markup: bugStatusKeyboard(updated.id, updated.status),
      })
      .catch(() => {})

    await ctx.answerCallbackQuery({ text: `${bugId} → ${nextStatus}` })
  })

  // Inline button: toggle client AI/human mode
  bot.callbackQuery(/^climode:(\d+):(ai|human)$/, async (ctx) => {
    if (!isAdminContext(ctx, config)) {
      await ctx.answerCallbackQuery({ text: 'Немає прав адміністратора.', show_alert: true })
      return
    }
    const tgId = Number(ctx.match[1])
    const nextMode = ctx.match[2] as 'ai' | 'human'
    const updated = setClientMode(tgId, nextMode)
    if (!updated) {
      await ctx.answerCallbackQuery({ text: 'Клієнта не знайдено.', show_alert: true })
      return
    }

    await ctx
      .editMessageReplyMarkup({ reply_markup: clientModeKeyboard(tgId, nextMode) })
      .catch(() => {})

    await ctx.answerCallbackQuery({
      text: nextMode === 'human' ? 'ШІ на паузі' : 'ШІ увімкнено',
    })

    if (nextMode === 'ai') {
      await bot.api
        .sendMessage(tgId, '🤖 ШІ-помічник знову на зв’язку. Можете ставити запитання!')
        .catch(() => {})
    }
  })

  // Helper to verify order still exists if needed later
  void findOrderById

  // Admin reply inside a client topic -> forward cleanly as bot & pause AI
  bot.on('message', async (ctx, next) => {
    if (!config.adminGroupId || ctx.chat.id !== config.adminGroupId) {
      return next()
    }
    if (ctx.from?.is_bot) return
    const threadId = ctx.message.message_thread_id
    if (!threadId) return
    if (threadId === config.ordersTopicId || threadId === config.bugsTopicId) return

    const text = ctx.message.text
    if (text && text.startsWith('/')) return

    const client = getClientByTopicId(threadId)
    if (!client) return

    try {
      await ctx.api.copyMessage(client.tgId, config.adminGroupId, ctx.message.message_id)
      if (client.mode !== 'human') {
        setClientMode(client.tgId, 'human')
        await ctx.reply('👨‍💼 Повідомлення надіслано клієнту. ШІ автоматично поставлено на паузу.', {
          message_thread_id: threadId,
          reply_markup: clientModeKeyboard(client.tgId, 'human'),
        })
      }
    } catch (err) {
      console.error('[bot] Failed to relay admin message to client', client.tgId, err)
      await ctx.reply('⚠️ Не вдалося доставити повідомлення клієнту (можливо, він заблокував бота).', {
        message_thread_id: threadId,
      })
    }
  })
}
