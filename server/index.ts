import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import type {
  AuthUser,
  BugSeverity,
  BugStatus,
  LayerHeightMm,
  MaterialUseCase,
  OrderStatus,
  StlChatContext,
  TabId,
  UserRole,
} from '../src/types/index.ts'
import { generateAiReply, getAiConfig, type ChatHistoryItem } from './ai.ts'
import { getRagStats } from './rag/retriever.ts'
import {
  claimBug,
  createBug,
  createMaterial,
  createOrder,
  deleteBug,
  deleteMaterial,
  deleteOrder,
  findOrderById,
  getUserByToken,
  listOrdersByUser,
  listUsers,
  loginUser,
  logoutToken,
  readDb,
  registerUser,
  updateBugStatus,
  updateMaterial,
  updateOrderStatus,
  updateUserProfile,
  updateUserRole,
} from './store.ts'

interface AuthedRequest extends Request {
  authUser?: AuthUser
  authToken?: string
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const UPLOADS_DIR = path.join(__dirname, 'uploads')
const DIST_DIR = path.resolve(__dirname, '..', 'dist')

const ALLOWED_3D_EXTS = new Set(['.stl', '.step', '.stp', '.obj', '.3mf'])

const app = express()
const PORT = Number(process.env.PORT || 3001)
const HOST = process.env.HOST || '127.0.0.1'

app.use(cors())
app.use(express.json())

const ORDER_STATUSES: OrderStatus[] = ['Новий', 'Слайсинг', 'Друк', 'Готово']
const BUG_STATUSES: BugStatus[] = ['Новий', 'В роботі', 'Вирішено']
const BUG_SEVERITIES: BugSeverity[] = ['Висока', 'Середня', 'Низька']
const USER_ROLES: UserRole[] = ['user', 'admin']
const MATERIAL_USE_CASES: MaterialUseCase[] = ['prototype', 'mechanical', 'outdoor', 'flexible']

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization
  if (!header) return undefined
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : undefined
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req)
  if (token) {
    const user = getUserByToken(token)
    if (user) {
      req.authUser = user
      req.authToken = token
    }
  }
  next()
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Потрібна авторизація. Увійдіть у свій акаунт.' })
    return
  }
  next()
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Потрібна авторизація.' })
    return
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Доступ заборонено: потрібні права адміністратора.' })
    return
  }
  next()
}

app.use(attachUser)

app.get('/api/health', (_req, res) => {
  const ai = getAiConfig()
  res.json({
    ok: true,
    service: 'layercore-3d-api',
    storage: 'sqlite',
    ai: {
      configured: ai.configured,
      model: ai.model,
    },
    rag: getRagStats(),
  })
})

/* ---------------- AUTH ---------------- */

app.post('/api/auth/register', (req, res) => {
  const { username, name, password } = req.body ?? {}
  if (!username || !name || !password) {
    res.status(400).json({ error: 'Заповніть логін, ім’я та пароль.' })
    return
  }

  const result = registerUser({
    username: String(username),
    name: String(name),
    password: String(password),
  })

  if ('error' in result) {
    res.status(400).json({ error: result.error })
    return
  }

  res.status(201).json(result)
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body ?? {}
  if (!username || !password) {
    res.status(400).json({ error: 'Введіть логін та пароль.' })
    return
  }

  const result = loginUser(String(username), String(password))
  if (!result) {
    res.status(401).json({ error: 'Невірний логін або пароль.' })
    return
  }

  res.json(result)
})

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.authUser })
})

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const { name, currentPassword, newPassword } = req.body ?? {}
  const result = updateUserProfile(req.authUser!.id, {
    ...(name !== undefined ? { name: String(name) } : {}),
    ...(currentPassword !== undefined ? { currentPassword: String(currentPassword) } : {}),
    ...(newPassword !== undefined ? { newPassword: String(newPassword) } : {}),
  })
  if (result === null) {
    res.status(404).json({ error: 'Користувача не знайдено.' })
    return
  }
  if ('error' in result) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json({ user: result })
})

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  logoutToken(req.authToken ?? extractBearerToken(req))
  res.json({ ok: true })
})

/* ---------------- CATALOG & KB ---------------- */

app.get('/api/materials', (req, res) => {
  const useCase = req.query.useCase as MaterialUseCase | undefined
  const db = readDb()
  const materials = useCase
    ? db.materials.filter((m) => m.useCases.includes(useCase))
    : db.materials
  res.json(materials)
})

app.post('/api/materials', requireAdmin, (req, res) => {
  const { name, pricePerGramUah, nozzleTemp, bedTemp, heatLimitC, useCases, summary } =
    req.body ?? {}
  const validUseCases = Array.isArray(useCases)
    ? useCases.filter((u): u is MaterialUseCase => MATERIAL_USE_CASES.includes(u))
    : []

  const result = createMaterial({
    name: String(name ?? ''),
    pricePerGramUah: Number(pricePerGramUah),
    nozzleTemp: String(nozzleTemp ?? ''),
    bedTemp: String(bedTemp ?? ''),
    heatLimitC: Number(heatLimitC),
    useCases: validUseCases,
    summary: String(summary ?? ''),
  })

  if ('error' in result) {
    res.status(400).json({ error: result.error })
    return
  }
  res.status(201).json(result)
})

app.patch('/api/materials/:id', requireAdmin, (req, res) => {
  const { name, pricePerGramUah, nozzleTemp, bedTemp, heatLimitC, useCases, summary } =
    req.body ?? {}
  const validUseCases = Array.isArray(useCases)
    ? useCases.filter((u): u is MaterialUseCase => MATERIAL_USE_CASES.includes(u))
    : undefined

  const result = updateMaterial(String(req.params.id), {
    ...(name !== undefined ? { name: String(name) } : {}),
    ...(pricePerGramUah !== undefined ? { pricePerGramUah: Number(pricePerGramUah) } : {}),
    ...(nozzleTemp !== undefined ? { nozzleTemp: String(nozzleTemp) } : {}),
    ...(bedTemp !== undefined ? { bedTemp: String(bedTemp) } : {}),
    ...(heatLimitC !== undefined ? { heatLimitC: Number(heatLimitC) } : {}),
    ...(validUseCases !== undefined ? { useCases: validUseCases } : {}),
    ...(summary !== undefined ? { summary: String(summary) } : {}),
  })

  if (result === null) {
    res.status(404).json({ error: 'Матеріал не знайдено.' })
    return
  }
  if ('error' in result) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json(result)
})

app.delete('/api/materials/:id', requireAdmin, (req, res) => {
  const result = deleteMaterial(String(req.params.id))
  if (result === null) {
    res.status(404).json({ error: 'Матеріал не знайдено.' })
    return
  }
  if ('error' in result) {
    res.status(400).json({ error: result.error })
    return
  }
  res.json({ ok: true, id: String(req.params.id) })
})

app.get('/api/troubleshooting', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase()
  const db = readDb()
  const cases = q
    ? db.troubleshooting.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.symptom.toLowerCase().includes(q) ||
          c.cause.toLowerCase().includes(q),
      )
    : db.troubleshooting
  res.json(cases)
})

/* ---------------- 3D FILE UPLOADS ---------------- */

app.post(
  '/api/uploads',
  requireAuth,
  express.raw({ type: 'application/octet-stream', limit: '25mb' }),
  (req: AuthedRequest, res) => {
    const rawHeader = String(req.headers['x-file-name'] ?? '').trim()
    let originalFileName = 'model.stl'
    if (rawHeader) {
      try {
        originalFileName = decodeURIComponent(rawHeader)
      } catch {
        originalFileName = rawHeader
      }
    }
    originalFileName = path.basename(originalFileName)

    const ext = path.extname(originalFileName).toLowerCase()
    if (!ALLOWED_3D_EXTS.has(ext)) {
      res.status(400).json({
        error: 'Підтримуються лише 3D-файли форматів: .stl, .step, .stp, .obj, .3mf.',
      })
      return
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Файл порожній або не був переданий.' })
      return
    }

    const safeStem = path
      .basename(originalFileName, ext)
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 60) || 'model'
    const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    const storedFileName = `${uniquePrefix}-${safeStem}${ext}`

    fs.mkdirSync(UPLOADS_DIR, { recursive: true })
    fs.writeFileSync(path.join(UPLOADS_DIR, storedFileName), req.body)

    res.status(201).json({
      storedFileName,
      originalFileName,
      sizeBytes: req.body.length,
    })
  },
)

/* ---------------- ORDERS ---------------- */

app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser!.role === 'admin') {
    res.json(readDb().orders)
    return
  }
  res.json(listOrdersByUser(req.authUser!.id))
})

app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  const {
    customerName,
    contact,
    partName,
    fileName,
    storedFileName,
    fileSizeBytes,
    dimensionsMm,
    materialId,
    color,
    infillPercent,
    layerHeightMm,
    notes,
    estimatedGrams,
    quantity,
  } = req.body ?? {}

  if (!customerName || !contact || !partName || !materialId) {
    res.status(400).json({ error: 'Заповніть обов’язкові поля: замовник, контакт, назва деталі та матеріал.' })
    return
  }

  const safeStored = storedFileName ? path.basename(String(storedFileName)) : undefined
  const parsedLayer = Number(layerHeightMm)
  const validLayer: LayerHeightMm =
    parsedLayer === 0.12 || parsedLayer === 0.28 ? parsedLayer : 0.2

  const order = createOrder({
    userId: req.authUser!.id,
    customerName: String(customerName),
    contact: String(contact),
    partName: String(partName),
    fileName: fileName ? String(fileName) : undefined,
    storedFileName: safeStored,
    fileSizeBytes: fileSizeBytes ? Number(fileSizeBytes) : undefined,
    dimensionsMm: dimensionsMm ? String(dimensionsMm) : undefined,
    materialId: String(materialId),
    color: color ? String(color) : undefined,
    infillPercent: infillPercent ? Number(infillPercent) : undefined,
    layerHeightMm: validLayer,
    notes: notes ? String(notes) : undefined,
    estimatedGrams: Number(estimatedGrams),
    quantity: Number(quantity),
  })

  res.status(201).json(order)
})

app.get('/api/orders/:id/file', requireAuth, (req: AuthedRequest, res) => {
  const order = findOrderById(String(req.params.id))
  if (!order) {
    res.status(404).json({ error: 'Замовлення не знайдено.' })
    return
  }
  if (req.authUser!.role !== 'admin' && order.userId !== req.authUser!.id) {
    res.status(403).json({ error: 'Немає доступу до цього файлу.' })
    return
  }
  if (!order.storedFileName) {
    res.status(404).json({ error: 'До цього замовлення не прикріплено 3D-файл.' })
    return
  }

  const filePath = path.join(UPLOADS_DIR, path.basename(order.storedFileName))
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Файл не знайдено на сервері.' })
    return
  }

  res.download(filePath, order.fileName || order.storedFileName)
})

app.patch('/api/orders/:id/status', requireAdmin, (req, res) => {
  const status = req.body?.status as OrderStatus
  if (!ORDER_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Некоректний статус замовлення.' })
    return
  }

  const updated = updateOrderStatus(String(req.params.id), status)
  if (!updated) {
    res.status(404).json({ error: 'Замовлення не знайдено.' })
    return
  }

  res.json(updated)
})

app.delete('/api/orders/:id', requireAuth, (req: AuthedRequest, res) => {
  const orderId = String(req.params.id)
  const order = findOrderById(orderId)
  if (!order) {
    res.status(404).json({ error: 'Замовлення не знайдено.' })
    return
  }

  const isAdmin = req.authUser!.role === 'admin'
  if (!isAdmin) {
    if (order.userId !== req.authUser!.id) {
      res.status(403).json({ error: 'Ви можете скасовувати лише власні замовлення.' })
      return
    }
    if (order.status !== 'Новий') {
      res.status(400).json({
        error: 'Замовлення вже в роботі або виконане — скасувати його може лише адміністратор.',
      })
      return
    }
  }

  deleteOrder(orderId)
  res.json({ ok: true, id: orderId })
})

/* ---------------- BUGS ---------------- */

app.get('/api/bugs', requireAdmin, (_req, res) => {
  const db = readDb()
  res.json(db.bugs)
})

app.post('/api/bugs', requireAuth, (req: AuthedRequest, res) => {
  const { title, module, severity, description, reporter } = req.body ?? {}

  if (!title || !description) {
    res.status(400).json({ error: 'Вкажіть заголовок та опис помилки.' })
    return
  }

  const validSeverity: BugSeverity = BUG_SEVERITIES.includes(severity) ? severity : 'Середня'
  const bug = createBug({
    title: String(title),
    module: module ? String(module) : undefined,
    severity: validSeverity,
    description: String(description),
    reporter: reporter ? String(reporter) : req.authUser?.name || 'Користувач',
  })

  res.status(201).json(bug)
})

app.patch('/api/bugs/:id/status', requireAdmin, (req, res) => {
  const status = req.body?.status as BugStatus
  if (!BUG_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Некоректний статус помилки.' })
    return
  }

  const updated = updateBugStatus(String(req.params.id), status)
  if (!updated) {
    res.status(404).json({ error: 'Помилку не знайдено.' })
    return
  }

  res.json(updated)
})

app.patch('/api/bugs/:id/claim', requireAdmin, (req: AuthedRequest, res) => {
  const updated = claimBug(String(req.params.id), req.authUser!.name)
  if (!updated) {
    res.status(404).json({ error: 'Помилку не знайдено.' })
    return
  }
  res.json(updated)
})

app.delete('/api/bugs/:id', requireAdmin, (req, res) => {
  const removed = deleteBug(String(req.params.id))
  if (!removed) {
    res.status(404).json({ error: 'Помилку не знайдено.' })
    return
  }
  res.json({ ok: true, id: String(req.params.id) })
})

/* ---------------- ADMIN ---------------- */

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  res.json(listUsers())
})

app.patch('/api/admin/users/:id/role', requireAdmin, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id)
  const role = req.body?.role as UserRole
  if (!USER_ROLES.includes(role)) {
    res.status(400).json({ error: 'Некоректна роль користувача.' })
    return
  }
  if (targetId === req.authUser!.id && role !== 'admin') {
    res.status(400).json({ error: 'Не можна зняти права адміністратора з власного акаунта.' })
    return
  }

  const updated = updateUserRole(targetId, role)
  if (!updated) {
    res.status(404).json({ error: 'Користувача не знайдено.' })
    return
  }
  res.json(updated)
})

/* ---------------- AI BOT ---------------- */

app.post('/api/bot/message', requireAuth, async (req: AuthedRequest, res) => {
  const text = String(req.body?.message ?? '').trim()
  const awaitingBugText = Boolean(req.body?.awaitingBugText)
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : []
  const history: ChatHistoryItem[] = rawHistory
    .filter(
      (item: unknown): item is ChatHistoryItem =>
        item !== null &&
        typeof item === 'object' &&
        'role' in item &&
        'content' in item &&
        ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') &&
        typeof (item as ChatHistoryItem).content === 'string',
    )
    .slice(-10)

  if (!text) {
    res.status(400).json({ error: 'Повідомлення не може бути порожнім.' })
    return
  }

  if (awaitingBugText) {
    const bug = createBug({
      title: text.slice(0, 60),
      module: 'Бот-помічник',
      severity: 'Середня',
      description: text,
      reporter: req.authUser?.name || 'Через чат-бота',
    })

    const isAdmin = req.authUser?.role === 'admin'
    res.json({
      reply: `Дякую! Помилку в ПЗ зареєстровано під номером ${bug.id} і передано адміністратору.`,
      ...(isAdmin
        ? {
            actionTab: 'bugs' as TabId,
            actionLabel: 'Переглянути у списку помилок',
            createdBug: bug,
          }
        : {}),
      awaitingBugText: false,
    })
    return
  }

  const rawStl = req.body?.stlContext
  const stlContext: StlChatContext | undefined =
    rawStl && typeof rawStl === 'object' && typeof rawStl.fileName === 'string'
      ? {
          fileName: String(rawStl.fileName).slice(0, 120),
          widthMm: Number(rawStl.widthMm) || 0,
          depthMm: Number(rawStl.depthMm) || 0,
          heightMm: Number(rawStl.heightMm) || 0,
          volumeCm3: Number(rawStl.volumeCm3) || 0,
          estimatedGrams: Number(rawStl.estimatedGrams) || 0,
          materialName: String(rawStl.materialName || '').slice(0, 40),
          layerHeightMm:
            Number(rawStl.layerHeightMm) === 0.12 || Number(rawStl.layerHeightMm) === 0.28
              ? (Number(rawStl.layerHeightMm) as LayerHeightMm)
              : 0.2,
          fitsChamber: Boolean(rawStl.fitsChamber),
        }
      : undefined

  const aiResponse = await generateAiReply(text, history, req.authUser!, stlContext)
  res.json(aiResponse)
})

/* ---------------- PRODUCTION STATIC FRONTEND ---------------- */

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR))
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      res.sendFile(path.join(DIST_DIR, 'index.html'))
      return
    }
    next()
  })
}

app.listen(PORT, HOST, () => {
  console.log(`LayerCore 3D API listening on http://${HOST}:${PORT}`)
})
