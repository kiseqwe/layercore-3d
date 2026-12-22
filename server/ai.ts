import type { AuthUser, MaterialSpec, StlChatContext, TabId } from '../src/types/index.ts'
import { loadEnv } from './env.ts'
import { retrieveRagChunks } from './rag/retriever.ts'
import { listOrdersByUser, readDb } from './store.ts'

loadEnv()

export interface ChatHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export interface AiChatResult {
  reply: string
  actionTab?: TabId
  actionLabel?: string
  recommendedMaterialId?: string
  recommendedMaterialName?: string
  awaitingBugText: boolean
}

const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1'
const DEFAULT_MODEL = 'openai/gpt-oss-120b'

const ACTION_LABELS: Record<TabId, string> = {
  home: 'На головну',
  materials: 'Відкрити матрицю пластиків',
  troubleshooting: 'Відкрити довідник дефектів',
  orders: 'Перейти до калькулятора',
  bugs: 'Переглянути помилки в ПЗ',
  admin: 'Відкрити адмін-панель',
}

export function getAiConfig() {
  loadEnv()
  const apiKey = (process.env.GROQ_API_KEY || process.env.AI_API_KEY || '').trim()
  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '')
  const model = (process.env.AI_MODEL || DEFAULT_MODEL).trim()
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl)
  return {
    apiKey,
    baseUrl,
    model,
    configured: Boolean(apiKey) || isLocal,
  }
}

function isBugReportIntent(text: string): boolean {
  const q = text.toLowerCase().trim()
  return (
    q === 'помилка в пз' ||
    /\b(баг|збій сайту|не працює сайт|не працює форма|не працює кнопка|глюк порталу|повідомити про помилку)\w*/u.test(
      q,
    )
  )
}

function isOutOfDomainQuery(text: string): boolean {
  const q = text.toLowerCase()
  const domainPattern =
    /(3d|друк|пластик|філамент|pla|petg|abs|asa|tpu|nylon|нейлон|pa-cf|hips|сопл|стіл|шар|замовл|ціна|вартіст|знижк|тираж|stl|step|3mf|obj|слайс|warping|stringing|banding|ghosting|ringing|overhang|seam|creep|delamin|адгез|павутин|нитк|ретракт|недоекструз|зміщен|зсув|гвинт|втулк|допуск|зазор|infill|заповн|периметр|підтримк|ацетон|клей|шліф|сушк|принтер|corexy|layercore|помилк|баг|збій|профіль|орка|orca|prusa|bambu|камер|детал|корпус|кронштейн|шестерн|чохол|прокладк|макет)/iu
  if (domainPattern.test(q)) return false
  return /(кав|рецепт|борщ|піц|еспресо|лате|погод|політик|вибор|анекдот|вірш|гороскоп|футбол|крипт|біткоїн|акції)/iu.test(
    q,
  )
}

function inferActionTab(userText: string, replyText: string): TabId | undefined {
  const q = userText.toLowerCase()
  const combined = `${q} ${replyText.toLowerCase()}`
  if (/не спеціалізуюся|лише з 3d-друком|лише з питаннями 3d-друку/u.test(combined)) {
    return undefined
  }
  if (/замов|вартіст|ціна друку|stl|step|3mf|тираж|доставк|знижк/u.test(q)) {
    return 'orders'
  }
  if (/пластик|матеріал|філамент|\bpla\b|\bpetg\b|\babs\b|\basa\b|\btpu\b|сушк|pa-cf|нейлон|спецпластик/u.test(q)) {
    return 'materials'
  }
  if (
    /проблем|відкле|варпінг|warping|нитк|павутин|stringing|недоекструз|зміщен|зсув|слоняч|banding|ghosting|ringing|overhang|провисан|delamin|розшарув|heat creep|засміч|z-seam/u.test(
      q,
    )
  ) {
    return 'troubleshooting'
  }
  return undefined
}

function detectRecommendedMaterial(
  rawReply: string,
  userText: string,
  materials: MaterialSpec[],
): { id: string; name: string } | undefined {
  // 1. Explicit [[MAT:id]] tag from LLM
  const tagMatch = rawReply.match(/\[\[MAT:([a-z0-9_-]+)\]\]/i)
  if (tagMatch) {
    const target = tagMatch[1].toLowerCase()
    const found = materials.find(
      (m) => m.id.toLowerCase() === target || m.name.toLowerCase().startsWith(target),
    )
    if (found) return { id: found.id, name: found.name }
  }

  // 2. Fallback heuristic only when user asked about choosing/comparing materials or scenarios
  const asksRecommendation =
    /обер|обрат|вибр|підійде|який пластик|який матеріал|для авто|на вулиц|сонц|кронштейн|навантаж|чохол|прокладк|корпус|прототип|шестерн|макет|спецпластик|рекоменд/iu.test(
      `${userText} ${rawReply}`,
    )
  if (!asksRecommendation) return undefined

  const patterns: { match: RegExp; key: string }[] = [
    { match: /\*\*TPU\s*95A?\*\*|`TPU\s*95A?`|обирайте\s+TPU|рекомендую\s+TPU/i, key: 'tpu' },
    { match: /\*\*ASA\*\*|`ASA`|обирайте\s+ASA|рекомендую\s+ASA/i, key: 'asa' },
    { match: /\*\*ABS\*\*|`ABS`|обирайте\s+ABS|рекомендую\s+ABS/i, key: 'abs' },
    { match: /\*\*PETG\*\*|`PETG`|обирайте\s+PETG|рекомендую\s+PETG/i, key: 'petg' },
    { match: /\*\*PLA\*\*|`PLA`|обирайте\s+PLA|рекомендую\s+PLA/i, key: 'pla' },
  ]
  for (const p of patterns) {
    if (p.match.test(rawReply)) {
      const found = materials.find((m) => m.id.toLowerCase() === p.key)
      if (found) return { id: found.id, name: found.name }
    }
  }
  return undefined
}

function buildLiveCatalogSummary(user: AuthUser, stlContext?: StlChatContext): string {
  const db = readDb()
  const materialsLine = db.materials
    .map(
      (m) =>
        `${m.name} (id=${m.id}): ${m.pricePerGramUah} ₴/г (сопло ${m.nozzleTemp}, стіл ${m.bedTemp}, до ${m.heatLimitC} °C)`,
    )
    .join('; ')

  const matNameById = new Map(db.materials.map((m) => [m.id, m.name]))
  const formatOrderLine = (o: (typeof db.orders)[number]) =>
    `${o.id}: «${o.partName}» — статус «${o.status}», ${matNameById.get(o.materialId) ?? o.materialId}${o.color ? ` (${o.color})` : ''}, шар ${o.layerHeightMm ?? 0.2} мм, ${o.quantity} шт × ${o.estimatedGrams} г, сума ${o.totalPriceUah} ₴, дата ${o.createdAt}`

  const blocks: string[] = [`Актуальні матеріали у каталозі: ${materialsLine}.`]

  if (stlContext) {
    blocks.push(
      [
        'Активно завантажена 3D-модель користувача в калькуляторі:',
        `- Файл: ${stlContext.fileName}`,
        `- Габарити: ${stlContext.widthMm} × ${stlContext.depthMm} × ${stlContext.heightMm} мм (${stlContext.fitsChamber ? 'вміщується у камеру 350×350×350 мм' : 'ПЕРЕВИЩУЄ камеру 350×350×350 мм — потрібне масштабування або розрізання'})`,
        `- Об’єм: ${stlContext.volumeCm3} см³, орієнтовна вага: ${stlContext.estimatedGrams} г`,
        `- Обраний пластик: ${stlContext.materialName}, висота шару: ${stlContext.layerHeightMm} мм`,
      ].join('\n'),
    )
  }

  if (user.role !== 'admin') {
    const myOrders = listOrdersByUser(user.id).slice(0, 15)
    blocks.push(
      myOrders.length > 0
        ? `Замовлення поточного користувача (${user.name}):\n${myOrders.map((o) => `- ${formatOrderLine(o)}`).join('\n')}`
        : `У поточного користувача (${user.name}) поки що немає оформлених замовлень.`,
    )
    return blocks.join('\n\n')
  }

  const openOrders = db.orders.filter((o) => o.status !== 'Готово').length
  const openBugs = db.bugs.filter((b) => b.status !== 'Вирішено').length
  const recentOrders = db.orders.slice(0, 15)
  blocks.push(`Активних замовлень у черзі: ${openOrders}, відкритих помилок ПЗ: ${openBugs}.`)
  blocks.push(
    recentOrders.length > 0
      ? `Останні замовлення в системі:\n${recentOrders.map((o) => `- ${formatOrderLine(o)} (клієнт: ${o.customerName})`).join('\n')}`
      : 'Замовлень у системі поки немає.',
  )

  return blocks.join('\n\n')
}

function stripSpecialTags(rawReply: string): { text: string; actionTab?: TabId } {
  const tabMatch = rawReply.match(/\[\[TAB:(home|materials|troubleshooting|orders|bugs)\]\]/i)
  const actionTab = tabMatch ? (tabMatch[1].toLowerCase() as TabId) : undefined
  const text = rawReply
    .replace(/\[\[TAB:(home|materials|troubleshooting|orders|bugs)\]\]/gi, '')
    .replace(/\[\[MAT:[a-z0-9_-]+\]\]/gi, '')
    .trim()
  return { text, actionTab }
}

function buildFallbackReply(
  userMessage: string,
  ragChunks: ReturnType<typeof retrieveRagChunks>,
  configured: boolean,
  materials: MaterialSpec[],
): AiChatResult {
  if (isOutOfDomainQuery(userMessage)) {
    return {
      reply:
        'Я допомагаю лише з питаннями 3D-друку (пластики, діагностика дефектів, DFM, слайсинг, постобробка, замовлення) та помилками в ПЗ LayerCore 3D.',
      awaitingBugText: false,
    }
  }

  const suffix = configured
    ? ''
    : '\n\n*(Для генеративних відповідей LLM додайте `GROQ_API_KEY` у `.env`.)*'

  if (ragChunks.length > 0 && ragChunks[0].score >= 1.2) {
    const top = ragChunks[0]
    const wantsLevel2 = /не допомогл|базові кроки|поглиблен|рівень\s*2/iu.test(userMessage)
    let snippet = top.content.replace(/^Теги:.*$/gim, '').trim()
    if (wantsLevel2) {
      const idx = snippet.search(/\*\*Рівень\s*2/i)
      if (idx >= 0) {
        snippet = snippet.slice(idx).trim()
      }
    }
    const cleanSnippet = snippet.split('\n').slice(0, 10).join('\n').trim()
    const tab = inferActionTab(userMessage, cleanSnippet)
    const recMat = detectRecommendedMaterial(cleanSnippet, userMessage, materials)
    return {
      reply: `${cleanSnippet}${suffix}`,
      actionTab: tab,
      actionLabel: tab ? ACTION_LABELS[tab] : undefined,
      recommendedMaterialId: recMat?.id,
      recommendedMaterialName: recMat?.name,
      awaitingBugText: false,
    }
  }

  return {
    reply: configured
      ? 'У базі знань LayerCore 3D немає точних даних для цього запиту. Уточніть інженерне питання щодо 3D-друку, пластиків, дефектів або замовлень.'
      : 'Зараз LLM не підключена (`GROQ_API_KEY` відсутній у `.env`), а точного збігу в локальній базі немає. Переформулюйте запит щодо матеріалів, дефектів, DFM або замовлень.',
    awaitingBugText: false,
  }
}

export async function generateAiReply(
  userMessage: string,
  history: ChatHistoryItem[] = [],
  user: AuthUser,
  stlContext?: StlChatContext,
): Promise<AiChatResult> {
  const role = user.role
  const db = readDb()

  if (isBugReportIntent(userMessage)) {
    return {
      reply:
        'Напишіть одним повідомленням, яка саме помилка виникла в ПЗ (модуль і що пішло не так), і я одразу зареєструю тікет у баг-трекері.',
      awaitingBugText: true,
    }
  }

  if (isOutOfDomainQuery(userMessage)) {
    return {
      reply:
        'Я консультую лише з питань FDM 3D-друку (матеріали, дефекти, DFM, слайсинг, постобробка, замовлення) та помилок у ПЗ LayerCore 3D.',
      awaitingBugText: false,
    }
  }

  const prevUserMsg = [...history].reverse().find((m) => m.role === 'user')?.content ?? ''
  const ragQuery =
    userMessage.length < 30 && prevUserMsg ? `${prevUserMsg} ${userMessage}` : userMessage
  const ragChunks = retrieveRagChunks(ragQuery, 3)

  const config = getAiConfig()
  if (!config.configured) {
    return buildFallbackReply(userMessage, ragChunks, false, db.materials)
  }

  const contextBlocks =
    ragChunks.length > 0
      ? ragChunks.map((c) => `### ${c.section}\n${c.content.slice(0, 900)}`).join('\n\n')
      : 'Прямих збігів у базі знань не знайдено.'

  const systemPrompt = [
    'Ти — інженер підтримки платформи LayerCore 3D (сервіс FDM 3D-друку).',
    'Відповідай українською мовою: чітко, технічно, лаконічно (4–6 конкретних пунктів або коротких абзаців, без зайвої води), використовуй **жирний** для ключових висновків і `бектики` для температур, розмірів та параметрів (`240°C`, `0.20 мм`, `1.6 мм`). Не використовуй горизонтальні лінії `---`.',
    'Спирайся на наведений нижче контекст бази знань та актуальні дані каталогу. Ніколи не вигадуй цін, тарифів, матеріалів або функцій сайту, яких немає в контексті.',
    'Якщо в запиті користувач пише, що вже виконав базові кроки чек-листа (3/3) і проблема залишилась — НЕ повторюй базові кроки, а одразу давай поглиблений план перевірки (Рівень 2: механіка, Flow, Pressure Advance, Input Shaper, вологість, термокамера, тип PEI/адгезив).',
    'Якщо у користувача завантажена STL-модель (див. контекст нижче) — враховуй її габарити, вагу, пластик і висоту шару у своїх порадах.',
    'Ніколи не згадуй назви файлів, розділів бази знань чи слово "RAG" — відповідай природно як досвідчений інженер.',
    'Працюй лише з темами 3D-друку, матеріалів, DFM, діагностики, слайсингу, постобробки, замовлень та ПЗ LayerCore 3D. Якщо питання не по темі або даних немає в базі — прямо скажи про це без вигадок.',
    'Теги в самому кінці відповіді (кожен з нового рядка, якщо доречно):',
    '- Якщо логічно перейти в розділ сайту: [[TAB:materials]], [[TAB:troubleshooting]] або [[TAB:orders]]' +
      (role === 'admin' ? ', або [[TAB:bugs]].' : '.'),
    '- Якщо ти рекомендуєш один конкретний серійний пластик із каталогу (id: ' +
      db.materials.map((m) => m.id).join(', ') +
      '), додай тег [[MAT:<id>]] (наприклад, [[MAT:asa]]). Для спецпластиків не з каталогу (PA-CF, PC, Nylon) тег [[MAT:...]] не додавай.',
    '',
    '=== АКТУАЛЬНІ ДАНІ КАТАЛОГУ, STL ТА ЗАМОВЛЕНЬ ===',
    buildLiveCatalogSummary(user, stlContext),
    '',
    '=== КОНТЕКСТ БАЗИ ЗНАНЬ ===',
    contextBlocks,
  ].join('\n')

  const recentHistory = history
    .slice(-4)
    .filter((m) => m.content && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({ role: m.role, content: m.content.slice(0, 500) }))

  const messages = [
    { role: 'system', content: systemPrompt },
    ...recentHistory,
    { role: 'user', content: userMessage },
  ]

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }

  const requestBody = JSON.stringify({
    model: config.model,
    messages,
    temperature: 0.25,
    max_tokens: 1000,
  })

  try {
    let response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: requestBody,
      signal: controller.signal,
    })

    // On Groq 429 TPM bursts, wait briefly (max 4s) and retry once
    if (response.status === 429) {
      const errBody = await response.text().catch(() => '')
      const retryHeader = Number(response.headers.get('retry-after'))
      const matchMs = errBody.match(/try again in\s+([\d.]+)\s*(ms|s)/i)
      let waitMs = 1500
      if (Number.isFinite(retryHeader) && retryHeader > 0) {
        waitMs = Math.ceil(retryHeader * 1000)
      } else if (matchMs) {
        waitMs = Math.ceil(Number(matchMs[1]) * (matchMs[2].toLowerCase() === 'ms' ? 1 : 1000))
      }
      if (waitMs <= 4000) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(250, waitMs + 150)))
        response = await fetch(`${config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: requestBody,
          signal: controller.signal,
        })
      } else {
        console.error(`AI API error (429):`, errBody.slice(0, 300))
        return buildFallbackReply(userMessage, ragChunks, true, db.materials)
      }
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      console.error(`AI API error (${response.status}):`, errBody.slice(0, 300))
      return buildFallbackReply(userMessage, ragChunks, true, db.materials)
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const rawReply = data.choices?.[0]?.message?.content
      ?.replace(/<think>[\s\S]*?<\/think>/gi, '')
      .trim()
    if (!rawReply) {
      return buildFallbackReply(userMessage, ragChunks, true, db.materials)
    }

    const recMat = detectRecommendedMaterial(rawReply, userMessage, db.materials)
    const parsed = stripSpecialTags(rawReply)
    let actionTab = parsed.actionTab ?? inferActionTab(userMessage, parsed.text)
    if (role !== 'admin' && (actionTab === 'bugs' || actionTab === 'admin')) {
      actionTab = undefined
    }

    return {
      reply: parsed.text,
      actionTab,
      actionLabel: actionTab ? ACTION_LABELS[actionTab] : undefined,
      recommendedMaterialId: recMat?.id,
      recommendedMaterialName: recMat?.name,
      awaitingBugText: false,
    }
  } catch (err) {
    console.error('AI request failed:', err instanceof Error ? err.message : err)
    return buildFallbackReply(userMessage, ragChunks, true, db.materials)
  } finally {
    clearTimeout(timeout)
  }
}
