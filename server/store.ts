import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import type {
  AuthUser,
  BugReport,
  BugSeverity,
  BugStatus,
  LayerHeightMm,
  MaterialSpec,
  MaterialUseCase,
  OrderStatus,
  PrintOrder,
  TroubleshootCase,
  UserRole,
} from '../src/types/index.ts'
import { generateSessionToken, hashPassword, verifyPassword } from './auth.ts'

export interface StoredUser extends AuthUser {
  passwordHash: string
}

export interface SessionRecord {
  token: string
  userId: string
  createdAt: string
}

export interface DatabaseState {
  materials: MaterialSpec[]
  troubleshooting: TroubleshootCase[]
  orders: PrintOrder[]
  bugs: BugReport[]
  users: StoredUser[]
  sessions: SessionRecord[]
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DATA_DIR = path.join(__dirname, 'data')
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'db.json')
const SQLITE_PATH = path.join(DATA_DIR, 'layercore.sqlite')

const INITIAL_MATERIALS: MaterialSpec[] = [
  {
    id: 'pla',
    name: 'PLA',
    pricePerGramUah: 3.0,
    nozzleTemp: '200–215 °C',
    bedTemp: '60 °C',
    heatLimitC: 55,
    useCases: ['prototype'],
    summary: 'Простий та доступний пластик для макетів, прототипів і нескладних корпусів.',
  },
  {
    id: 'petg',
    name: 'PETG',
    pricePerGramUah: 3.8,
    nozzleTemp: '235–245 °C',
    bedTemp: '80 °C',
    heatLimitC: 75,
    useCases: ['mechanical', 'prototype'],
    summary: 'Міцний та вологостійкий матеріал для кріплень, кронштейнів і робочих деталей.',
  },
  {
    id: 'abs',
    name: 'ABS',
    pricePerGramUah: 4.2,
    nozzleTemp: '245–260 °C',
    bedTemp: '100 °C',
    heatLimitC: 95,
    useCases: ['mechanical'],
    summary: 'Термостійкий конструкційний пластик для корпусів електроніки та вузлів.',
  },
  {
    id: 'asa',
    name: 'ASA',
    pricePerGramUah: 5.2,
    nozzleTemp: '250–265 °C',
    bedTemp: '100 °C',
    heatLimitC: 98,
    useCases: ['outdoor', 'mechanical'],
    summary: 'Стійкий до сонця (UV) та погоди пластик для вуличних деталей і датчиків.',
  },
  {
    id: 'tpu',
    name: 'TPU 95A',
    pricePerGramUah: 6.0,
    nozzleTemp: '220–235 °C',
    bedTemp: '55 °C',
    heatLimitC: 65,
    useCases: ['flexible'],
    summary: 'Гнучкий еластичний матеріал для демпферів, ущільнювачів і захисних чохлів.',
  },
]

const INITIAL_TROUBLESHOOTING: TroubleshootCase[] = [
  {
    id: 'warping',
    title: 'Деталь відклеюється від столу (Warping)',
    symptom: 'Кути моделі піднімаються вгору під час перших шарів друку.',
    cause: 'Брудний стіл, низька температура платформи або протяг.',
    solution: [
      'Протерти стіл ізопропіловим спиртом.',
      'Підняти температуру столу на +5 °C і додати Brim у слайсері.',
      'Вимкнути обдув на перших 3 шарах.',
    ],
  },
  {
    id: 'stringing',
    title: 'Тонкі нитки між елементами (Stringing)',
    symptom: 'Між виступами моделі тягнеться пластикове «павутиння».',
    cause: 'Зависока температура сопла або малий відкат філаменту (Retraction).',
    solution: [
      'Знизити температуру сопла на 5–10 °C.',
      'Збільшити Retraction Distance (1–1.5 мм для Direct, 5 мм для Bowden).',
      'За потреби просушити пластик.',
    ],
  },
  {
    id: 'under-extrusion',
    title: 'Недоекструзія (пропуски в шарах)',
    symptom: 'Стінки тонкі або пористі, екструдер інколи клацає.',
    cause: 'Часткове засмічення сопла або низька температура друку.',
    solution: [
      'Прочистити сопло голкою або методом Cold Pull.',
      'Підняти температуру сопла на +5…+10 °C.',
      'Перевірити, що в слайсері стоїть Flow ~100%.',
    ],
  },
  {
    id: 'layer-shift',
    title: 'Зміщення шарів (Layer Shift)',
    symptom: 'Деталь з певної висоти зміщена вбік сходинкою.',
    cause: 'Слабкий натяг ременів X/Y або занадто висока швидкість переміщення.',
    solution: [
      'Перевірити натяг ременів та кріплення шківів.',
      'Увімкнути Z-hop 0.4 мм у слайсері.',
      'Зменшити швидкість і прискорення друку.',
    ],
  },
]

const INITIAL_ORDERS: PrintOrder[] = [
  {
    id: 'ORD-101',
    customerName: 'ТОВ «СкайРоботікс»',
    contact: '@skyrobotics',
    partName: 'Корпус контролера',
    fileName: 'controller_case.stl',
    materialId: 'asa',
    color: 'Чорний',
    infillPercent: 30,
    estimatedGrams: 45,
    quantity: 2,
    totalPriceUah: 518,
    status: 'Друк',
    createdAt: '25.11.2026',
  },
  {
    id: 'ORD-102',
    customerName: 'Ігор Коваленко',
    contact: 'i.kovalenko@tech.ua',
    partName: 'Кронштейн датчика',
    fileName: 'sensor_mount.stl',
    materialId: 'petg',
    color: 'Сірий',
    infillPercent: 25,
    estimatedGrams: 30,
    quantity: 4,
    totalPriceUah: 506,
    status: 'Новий',
    createdAt: '25.11.2026',
  },
]

const INITIAL_BUGS: BugReport[] = [
  {
    id: 'BUG-01',
    title: 'Неправильно рахується ціна при кількості більше 10 шт',
    module: 'Форма замовлень',
    severity: 'Середня',
    status: 'В роботі',
    description: 'Після зміни кількості деталей сума оновлюється лише після повторного вибору пластику.',
    reporter: 'Олена М.',
    createdAt: '25.11.2026',
  },
  {
    id: 'BUG-02',
    title: 'Помилка завантаження .step файлу з пробілами в назві',
    module: 'Слайсер / Завантаження',
    severity: 'Висока',
    status: 'Новий',
    description: 'Якщо назва файлу містить пробіли, файл не прикріплюється до заявки.',
    reporter: 'Максим С.',
    createdAt: '25.11.2026',
  },
]

function createDefaultUsers(): StoredUser[] {
  return [
    {
      id: 'USR-01',
      username: 'admin',
      name: 'Адміністратор',
      role: 'admin',
      passwordHash: hashPassword('admin123'),
      createdAt: '25.11.2026',
    },
    {
      id: 'USR-02',
      username: 'user',
      name: 'Олександр Коваленко',
      role: 'user',
      passwordHash: hashPassword('user123'),
      createdAt: '25.11.2026',
    },
  ]
}

export function formatToday(): string {
  const now = new Date()
  return `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`
}

let sqliteDb: DatabaseSync | null = null

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS materials (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price_per_gram REAL NOT NULL,
      nozzle_temp TEXT NOT NULL,
      bed_temp TEXT NOT NULL,
      heat_limit_c INTEGER NOT NULL,
      use_cases_json TEXT NOT NULL,
      summary TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS troubleshooting (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      symptom TEXT NOT NULL,
      cause TEXT NOT NULL,
      solution_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      customer_name TEXT NOT NULL,
      contact TEXT NOT NULL,
      part_name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      stored_file_name TEXT,
      file_size_bytes INTEGER,
      dimensions_mm TEXT,
      material_id TEXT NOT NULL,
      color TEXT,
      infill_percent INTEGER,
      notes TEXT,
      estimated_grams INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      discount_percent INTEGER,
      total_price_uah INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      seq INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bugs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      module TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      reporter TEXT NOT NULL,
      assigned_to TEXT,
      created_at TEXT NOT NULL,
      seq INTEGER NOT NULL
    );
  `)

  // Non-destructive column migrations for existing SQLite databases
  const orderCols = new Set(
    (db.prepare('PRAGMA table_info(orders)').all() as { name: string }[]).map((c) => c.name),
  )
  if (!orderCols.has('layer_height_mm')) {
    db.exec('ALTER TABLE orders ADD COLUMN layer_height_mm REAL')
  }
  if (!orderCols.has('estimated_minutes')) {
    db.exec('ALTER TABLE orders ADD COLUMN estimated_minutes INTEGER')
  }
  // Migrate legacy status 'В роботі' -> 'Друк'
  db.exec("UPDATE orders SET status = 'Друк' WHERE status = 'В роботі'")
}

function seedOrMigrate(db: DatabaseSync): void {
  const userCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }
  const matCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM materials').get() as { cnt: number }
  if (userCountRow.cnt > 0 && matCountRow.cnt > 0) return

  let seed: DatabaseState = {
    materials: structuredClone(INITIAL_MATERIALS),
    troubleshooting: structuredClone(INITIAL_TROUBLESHOOTING),
    orders: structuredClone(INITIAL_ORDERS),
    bugs: structuredClone(INITIAL_BUGS),
    users: createDefaultUsers(),
    sessions: [],
  }

  // One-time non-destructive migration from legacy server/data/db.json if present
  if (fs.existsSync(LEGACY_JSON_PATH)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf-8')) as Partial<DatabaseState>
      seed = {
        materials:
          Array.isArray(legacy.materials) && legacy.materials.length > 0
            ? legacy.materials
            : seed.materials,
        troubleshooting:
          Array.isArray(legacy.troubleshooting) && legacy.troubleshooting.length > 0
            ? legacy.troubleshooting
            : seed.troubleshooting,
        orders: Array.isArray(legacy.orders) ? legacy.orders : seed.orders,
        bugs: Array.isArray(legacy.bugs) ? legacy.bugs : seed.bugs,
        users:
          Array.isArray(legacy.users) && legacy.users.length > 0 ? legacy.users : seed.users,
        sessions: Array.isArray(legacy.sessions) ? legacy.sessions : [],
      }
    } catch (err) {
      console.error('Failed to migrate legacy db.json, using defaults:', err)
    }
  }

  db.exec('BEGIN')
  try {
    const insertMat = db.prepare(`
      INSERT OR IGNORE INTO materials (id, name, price_per_gram, nozzle_temp, bed_temp, heat_limit_c, use_cases_json, summary, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    seed.materials.forEach((m, idx) => {
      insertMat.run(
        m.id,
        m.name,
        m.pricePerGramUah,
        m.nozzleTemp,
        m.bedTemp,
        m.heatLimitC,
        JSON.stringify(m.useCases),
        m.summary,
        idx,
      )
    })

    const insertCase = db.prepare(`
      INSERT OR IGNORE INTO troubleshooting (id, title, symptom, cause, solution_json, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    seed.troubleshooting.forEach((c, idx) => {
      insertCase.run(c.id, c.title, c.symptom, c.cause, JSON.stringify(c.solution), idx)
    })

    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, username, name, role, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    for (const u of seed.users) {
      insertUser.run(u.id, u.username, u.name, u.role, u.passwordHash, u.createdAt)
    }

    const validUserIds = new Set(seed.users.map((u) => u.id))
    const insertSession = db.prepare(`
      INSERT OR IGNORE INTO sessions (token, user_id, created_at)
      VALUES (?, ?, ?)
    `)
    for (const s of seed.sessions) {
      if (validUserIds.has(s.userId)) {
        insertSession.run(s.token, s.userId, s.createdAt)
      }
    }

    const insertOrder = db.prepare(`
      INSERT OR IGNORE INTO orders (
        id, user_id, customer_name, contact, part_name, file_name, stored_file_name,
        file_size_bytes, dimensions_mm, material_id, color, infill_percent, notes,
        estimated_grams, quantity, discount_percent, total_price_uah, status, created_at, seq
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    // Preserve newest-first ordering by assigning descending seq numbers
    const totalOrders = seed.orders.length
    seed.orders.forEach((o, idx) => {
      insertOrder.run(
        o.id,
        o.userId ?? null,
        o.customerName,
        o.contact,
        o.partName,
        o.fileName,
        o.storedFileName ?? null,
        o.fileSizeBytes ?? null,
        o.dimensionsMm ?? null,
        o.materialId,
        o.color ?? null,
        o.infillPercent ?? null,
        o.notes ?? null,
        o.estimatedGrams,
        o.quantity,
        o.discountPercent ?? null,
        o.totalPriceUah,
        o.status,
        o.createdAt,
        totalOrders - idx,
      )
    })

    const insertBug = db.prepare(`
      INSERT OR IGNORE INTO bugs (id, title, module, severity, status, description, reporter, assigned_to, created_at, seq)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const totalBugs = seed.bugs.length
    seed.bugs.forEach((b, idx) => {
      insertBug.run(
        b.id,
        b.title,
        b.module,
        b.severity,
        b.status,
        b.description,
        b.reporter,
        b.assignedTo ?? null,
        b.createdAt,
        totalBugs - idx,
      )
    })

    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function getDb(): DatabaseSync {
  if (!sqliteDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    sqliteDb = new DatabaseSync(SQLITE_PATH)
    initSchema(sqliteDb)
    seedOrMigrate(sqliteDb)
  }
  return sqliteDb
}

function mapMaterial(row: Record<string, unknown>): MaterialSpec {
  return {
    id: String(row.id),
    name: String(row.name),
    pricePerGramUah: Number(row.price_per_gram),
    nozzleTemp: String(row.nozzle_temp),
    bedTemp: String(row.bed_temp),
    heatLimitC: Number(row.heat_limit_c),
    useCases: JSON.parse(String(row.use_cases_json)) as MaterialUseCase[],
    summary: String(row.summary),
  }
}

function mapTroubleshooting(row: Record<string, unknown>): TroubleshootCase {
  return {
    id: String(row.id),
    title: String(row.title),
    symptom: String(row.symptom),
    cause: String(row.cause),
    solution: JSON.parse(String(row.solution_json)) as string[],
  }
}

function normalizeOrderStatus(raw: string): OrderStatus {
  if (raw === 'Новий' || raw === 'Слайсинг' || raw === 'Друк' || raw === 'Готово') {
    return raw
  }
  if (raw === 'В роботі') return 'Друк'
  return 'Новий'
}

function normalizeLayerHeight(raw: unknown): LayerHeightMm {
  const num = Number(raw)
  if (num === 0.12 || num === 0.28) return num
  return 0.2
}

export function getLayerPriceMultiplier(layerHeightMm: LayerHeightMm): number {
  if (layerHeightMm === 0.12) return 1.25
  if (layerHeightMm === 0.28) return 0.9
  return 1.0
}

export function estimatePrintMinutes(
  grams: number,
  quantity: number,
  layerHeightMm: LayerHeightMm,
): number {
  const minPerGram = layerHeightMm === 0.12 ? 4.2 : layerHeightMm === 0.28 ? 1.8 : 2.6
  return Math.max(20, Math.round(grams * quantity * minPerGram + 15))
}

function mapOrder(row: Record<string, unknown>): PrintOrder {
  const layerHeightMm =
    row.layer_height_mm !== null && row.layer_height_mm !== undefined
      ? normalizeLayerHeight(row.layer_height_mm)
      : 0.2
  const estimatedGrams = Number(row.estimated_grams)
  const quantity = Number(row.quantity)
  const estimatedMinutes =
    row.estimated_minutes !== null && row.estimated_minutes !== undefined
      ? Number(row.estimated_minutes)
      : estimatePrintMinutes(estimatedGrams, quantity, layerHeightMm)

  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : undefined,
    customerName: String(row.customer_name),
    contact: String(row.contact),
    partName: String(row.part_name),
    fileName: String(row.file_name),
    storedFileName: row.stored_file_name ? String(row.stored_file_name) : undefined,
    fileSizeBytes: row.file_size_bytes !== null ? Number(row.file_size_bytes) : undefined,
    dimensionsMm: row.dimensions_mm ? String(row.dimensions_mm) : undefined,
    materialId: String(row.material_id),
    color: row.color ? String(row.color) : undefined,
    infillPercent: row.infill_percent !== null ? Number(row.infill_percent) : undefined,
    layerHeightMm,
    estimatedMinutes,
    notes: row.notes ? String(row.notes) : undefined,
    estimatedGrams,
    quantity,
    discountPercent: row.discount_percent !== null ? Number(row.discount_percent) : undefined,
    totalPriceUah: Number(row.total_price_uah),
    status: normalizeOrderStatus(String(row.status)),
    createdAt: String(row.created_at),
  }
}

function mapBug(row: Record<string, unknown>): BugReport {
  return {
    id: String(row.id),
    title: String(row.title),
    module: String(row.module),
    severity: String(row.severity) as BugSeverity,
    status: String(row.status) as BugStatus,
    description: String(row.description),
    reporter: String(row.reporter),
    assignedTo: row.assigned_to ? String(row.assigned_to) : undefined,
    createdAt: String(row.created_at),
  }
}

function mapPublicUser(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    username: String(row.username),
    name: String(row.name),
    role: String(row.role) as UserRole,
    createdAt: String(row.created_at),
  }
}

function nextNumericId(ids: string[], prefix: string, start: number): string {
  let maxNum = start - 1
  for (const id of ids) {
    if (id.startsWith(prefix)) {
      const n = Number.parseInt(id.slice(prefix.length), 10)
      if (!Number.isNaN(n) && n > maxNum) maxNum = n
    }
  }
  const next = maxNum + 1
  return prefix === 'ORD-' ? `${prefix}${next}` : `${prefix}${String(next).padStart(2, '0')}`
}

export function readDb(): {
  materials: MaterialSpec[]
  troubleshooting: TroubleshootCase[]
  orders: PrintOrder[]
  bugs: BugReport[]
} {
  const db = getDb()
  const materials = (
    db.prepare('SELECT * FROM materials ORDER BY sort_order ASC, id ASC').all() as Record<
      string,
      unknown
    >[]
  ).map(mapMaterial)
  const troubleshooting = (
    db.prepare('SELECT * FROM troubleshooting ORDER BY sort_order ASC, id ASC').all() as Record<
      string,
      unknown
    >[]
  ).map(mapTroubleshooting)
  const orders = (
    db.prepare('SELECT * FROM orders ORDER BY seq DESC, id DESC').all() as Record<string, unknown>[]
  ).map(mapOrder)
  const bugs = (
    db.prepare('SELECT * FROM bugs ORDER BY seq DESC, id DESC').all() as Record<string, unknown>[]
  ).map(mapBug)

  return { materials, troubleshooting, orders, bugs }
}

export function listOrdersByUser(userId: string): PrintOrder[] {
  const db = getDb()
  return (
    db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY seq DESC, id DESC')
      .all(userId) as Record<string, unknown>[]
  ).map(mapOrder)
}

/* ---------------- AUTH & USERS ---------------- */

export function registerUser(input: {
  username: string
  name: string
  password: string
}): { user: AuthUser; token: string } | { error: string } {
  const username = input.username.trim().toLowerCase()
  const name = input.name.trim()
  const password = input.password

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return { error: 'Логін має містити 3–32 символи (латинські літери, цифри, . _ -).' }
  }
  if (name.length < 2) {
    return { error: 'Вкажіть ім’я (мінімум 2 символи).' }
  }
  if (password.length < 4) {
    return { error: 'Пароль має містити щонайменше 4 символи.' }
  }

  const db = getDb()
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(username)
  if (existing) {
    return { error: 'Користувач із таким логіном уже існує.' }
  }

  const existingIds = (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((r) => r.id)
  const id = nextNumericId(existingIds, 'USR-', 1)
  const createdAt = formatToday()
  const token = generateSessionToken()

  db.exec('BEGIN')
  try {
    db.prepare(
      'INSERT INTO users (id, username, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, username, name, 'user', hashPassword(password), createdAt)
    db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
      token,
      id,
      new Date().toISOString(),
    )
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }

  return {
    user: { id, username, name, role: 'user', createdAt },
    token,
  }
}

export function loginUser(
  usernameRaw: string,
  password: string,
): { user: AuthUser; token: string } | null {
  const username = usernameRaw.trim().toLowerCase()
  const db = getDb()
  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = ?')
    .get(username) as Record<string, unknown> | undefined
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    return null
  }

  const token = generateSessionToken()
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    String(row.id),
    new Date().toISOString(),
  )
  return { user: mapPublicUser(row), token }
}

export function getUserByToken(token: string | undefined): AuthUser | null {
  if (!token) return null
  const db = getDb()
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.name, u.role, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
    )
    .get(token) as Record<string, unknown> | undefined
  return row ? mapPublicUser(row) : null
}

export function logoutToken(token: string | undefined): void {
  if (!token) return
  getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

export function updateUserProfile(
  userId: string,
  input: { name?: string; currentPassword?: string; newPassword?: string },
): AuthUser | { error: string } | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined
  if (!row) return null

  let nextName = String(row.name)
  let nextHash = String(row.password_hash)

  if (input.name !== undefined) {
    const trimmed = input.name.trim()
    if (trimmed.length < 2) {
      return { error: 'Ім’я має містити щонайменше 2 символи.' }
    }
    nextName = trimmed
  }

  if (input.newPassword !== undefined && input.newPassword.length > 0) {
    if (!input.currentPassword || !verifyPassword(input.currentPassword, nextHash)) {
      return { error: 'Поточний пароль вказано невірно.' }
    }
    if (input.newPassword.length < 4) {
      return { error: 'Новий пароль має містити щонайменше 4 символи.' }
    }
    nextHash = hashPassword(input.newPassword)
  }

  db.prepare('UPDATE users SET name = ?, password_hash = ? WHERE id = ?').run(
    nextName,
    nextHash,
    userId,
  )

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<
    string,
    unknown
  >
  return mapPublicUser(updated)
}

export function listUsers(): AuthUser[] {
  const db = getDb()
  return (
    db.prepare('SELECT id, username, name, role, created_at FROM users ORDER BY id ASC').all() as Record<
      string,
      unknown
    >[]
  ).map(mapPublicUser)
}

export function updateUserRole(userId: string, role: UserRole): AuthUser | null {
  const db = getDb()
  const res = db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId)
  if (res.changes === 0) return null
  const row = db
    .prepare('SELECT id, username, name, role, created_at FROM users WHERE id = ?')
    .get(userId) as Record<string, unknown>
  return mapPublicUser(row)
}

/* ---------------- ORDERS ---------------- */

export function calculateVolumeDiscount(quantity: number): number {
  if (quantity >= 51) return 20
  if (quantity >= 26) return 15
  if (quantity >= 10) return 10
  return 0
}

export function findOrderById(id: string): PrintOrder | null {
  const row = getDb().prepare('SELECT * FROM orders WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined
  return row ? mapOrder(row) : null
}

export function createOrder(input: {
  userId?: string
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
}): PrintOrder {
  const db = getDb()
  const matRow = (db.prepare('SELECT * FROM materials WHERE id = ?').get(input.materialId) ??
    db.prepare('SELECT * FROM materials ORDER BY sort_order ASC LIMIT 1').get()) as Record<
    string,
    unknown
  >
  const material = mapMaterial(matRow)

  const grams = Math.max(5, Math.round(Number(input.estimatedGrams) || 35))
  const qty = Math.max(1, Math.round(Number(input.quantity) || 1))
  const infill = Math.min(100, Math.max(10, Math.round(Number(input.infillPercent) || 20)))
  const layerHeightMm = normalizeLayerHeight(input.layerHeightMm)
  const layerMult = getLayerPriceMultiplier(layerHeightMm)
  const setupFee = 50
  const discountPercent = calculateVolumeDiscount(qty)
  const rawMaterialCost = grams * qty * material.pricePerGramUah * layerMult
  const totalPriceUah = Math.round(rawMaterialCost * (1 - discountPercent / 100) + setupFee)
  const estimatedMinutes = estimatePrintMinutes(grams, qty, layerHeightMm)

  const existingIds = (db.prepare('SELECT id FROM orders').all() as { id: string }[]).map((r) => r.id)
  const maxSeqRow = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM orders').get() as { m: number }
  const id = nextNumericId(existingIds, 'ORD-', 101)
  const seq = maxSeqRow.m + 1
  const createdAt = formatToday()

  const order: PrintOrder = {
    id,
    userId: input.userId,
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    partName: input.partName.trim(),
    fileName: (input.fileName ?? '').trim() || 'model.stl',
    storedFileName: input.storedFileName?.trim() || undefined,
    fileSizeBytes: input.fileSizeBytes && input.fileSizeBytes > 0 ? input.fileSizeBytes : undefined,
    dimensionsMm: input.dimensionsMm?.trim() || undefined,
    materialId: material.id,
    color: input.color?.trim() || 'Чорний',
    infillPercent: infill,
    layerHeightMm,
    estimatedMinutes,
    notes: input.notes?.trim() || undefined,
    estimatedGrams: grams,
    quantity: qty,
    discountPercent: discountPercent > 0 ? discountPercent : undefined,
    totalPriceUah,
    status: 'Новий',
    createdAt,
  }

  db.prepare(`
    INSERT INTO orders (
      id, user_id, customer_name, contact, part_name, file_name, stored_file_name,
      file_size_bytes, dimensions_mm, material_id, color, infill_percent, layer_height_mm,
      estimated_minutes, notes, estimated_grams, quantity, discount_percent, total_price_uah,
      status, created_at, seq
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    order.id,
    order.userId ?? null,
    order.customerName,
    order.contact,
    order.partName,
    order.fileName,
    order.storedFileName ?? null,
    order.fileSizeBytes ?? null,
    order.dimensionsMm ?? null,
    order.materialId,
    order.color ?? null,
    order.infillPercent ?? null,
    order.layerHeightMm ?? 0.2,
    order.estimatedMinutes ?? null,
    order.notes ?? null,
    order.estimatedGrams,
    order.quantity,
    order.discountPercent ?? null,
    order.totalPriceUah,
    order.status,
    order.createdAt,
    seq,
  )

  return order
}

export function updateOrderStatus(id: string, status: OrderStatus): PrintOrder | null {
  const db = getDb()
  const res = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id)
  if (res.changes === 0) return null
  return findOrderById(id)
}

export function deleteOrder(id: string): boolean {
  const res = getDb().prepare('DELETE FROM orders WHERE id = ?').run(id)
  return res.changes > 0
}

/* ---------------- MATERIALS ---------------- */

export function createMaterial(input: {
  name: string
  pricePerGramUah: number
  nozzleTemp: string
  bedTemp: string
  heatLimitC: number
  useCases: MaterialUseCase[]
  summary: string
}): MaterialSpec | { error: string } {
  const name = input.name.trim()
  if (name.length < 2) return { error: 'Вкажіть назву матеріалу.' }
  const price = Number(input.pricePerGramUah)
  if (!Number.isFinite(price) || price <= 0) return { error: 'Ціна за грам має бути більшою за 0.' }

  const db = getDb()
  const existingIds = new Set(
    (db.prepare('SELECT id FROM materials').all() as { id: string }[]).map((r) => r.id),
  )
  const baseId =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `mat-${existingIds.size + 1}`
  let id = baseId
  let suffix = 2
  while (existingIds.has(id)) {
    id = `${baseId}-${suffix++}`
  }

  const maxOrderRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM materials').get() as {
    m: number
  }
  const validUseCases: MaterialUseCase[] =
    input.useCases.length > 0 ? input.useCases : ['prototype']

  const mat: MaterialSpec = {
    id,
    name,
    pricePerGramUah: Number(price.toFixed(2)),
    nozzleTemp: input.nozzleTemp.trim() || '210–220 °C',
    bedTemp: input.bedTemp.trim() || '60 °C',
    heatLimitC: Math.max(30, Math.round(Number(input.heatLimitC) || 60)),
    useCases: validUseCases,
    summary: input.summary.trim() || 'Інженерний філамент для FDM 3D-друку.',
  }

  db.prepare(`
    INSERT INTO materials (id, name, price_per_gram, nozzle_temp, bed_temp, heat_limit_c, use_cases_json, summary, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    mat.id,
    mat.name,
    mat.pricePerGramUah,
    mat.nozzleTemp,
    mat.bedTemp,
    mat.heatLimitC,
    JSON.stringify(mat.useCases),
    mat.summary,
    maxOrderRow.m + 1,
  )

  return mat
}

export function updateMaterial(
  id: string,
  patch: Partial<Omit<MaterialSpec, 'id'>>,
): MaterialSpec | { error: string } | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM materials WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) return null
  const target = mapMaterial(row)

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (trimmed.length < 2) return { error: 'Назва матеріалу занадто коротка.' }
    target.name = trimmed
  }
  if (patch.pricePerGramUah !== undefined) {
    const price = Number(patch.pricePerGramUah)
    if (!Number.isFinite(price) || price <= 0) return { error: 'Ціна за грам має бути більшою за 0.' }
    target.pricePerGramUah = Number(price.toFixed(2))
  }
  if (patch.nozzleTemp !== undefined) target.nozzleTemp = patch.nozzleTemp.trim() || target.nozzleTemp
  if (patch.bedTemp !== undefined) target.bedTemp = patch.bedTemp.trim() || target.bedTemp
  if (patch.heatLimitC !== undefined) {
    const heat = Math.round(Number(patch.heatLimitC))
    if (Number.isFinite(heat) && heat >= 30) target.heatLimitC = heat
  }
  if (patch.useCases !== undefined && patch.useCases.length > 0) {
    target.useCases = patch.useCases
  }
  if (patch.summary !== undefined) target.summary = patch.summary.trim() || target.summary

  db.prepare(`
    UPDATE materials
    SET name = ?, price_per_gram = ?, nozzle_temp = ?, bed_temp = ?, heat_limit_c = ?, use_cases_json = ?, summary = ?
    WHERE id = ?
  `).run(
    target.name,
    target.pricePerGramUah,
    target.nozzleTemp,
    target.bedTemp,
    target.heatLimitC,
    JSON.stringify(target.useCases),
    target.summary,
    id,
  )

  return target
}

export function deleteMaterial(id: string): { ok: true } | { error: string } | null {
  const db = getDb()
  const exists = db.prepare('SELECT id FROM materials WHERE id = ?').get(id)
  if (!exists) return null
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM materials').get() as { cnt: number }
  if (countRow.cnt <= 1) {
    return { error: 'У каталозі має залишитися щонайменше один матеріал.' }
  }
  db.prepare('DELETE FROM materials WHERE id = ?').run(id)
  return { ok: true }
}

/* ---------------- BUGS ---------------- */

export function createBug(input: {
  title: string
  module?: string
  severity?: BugSeverity
  description: string
  reporter?: string
}): BugReport {
  const db = getDb()
  const existingIds = (db.prepare('SELECT id FROM bugs').all() as { id: string }[]).map((r) => r.id)
  const maxSeqRow = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM bugs').get() as { m: number }
  const bug: BugReport = {
    id: nextNumericId(existingIds, 'BUG-', 1),
    title: input.title.trim(),
    module: input.module?.trim() || 'Веб-сайт',
    severity: input.severity ?? 'Середня',
    status: 'Новий',
    description: input.description.trim(),
    reporter: input.reporter?.trim() || 'Користувач',
    createdAt: formatToday(),
  }

  db.prepare(`
    INSERT INTO bugs (id, title, module, severity, status, description, reporter, assigned_to, created_at, seq)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    bug.id,
    bug.title,
    bug.module,
    bug.severity,
    bug.status,
    bug.description,
    bug.reporter,
    null,
    bug.createdAt,
    maxSeqRow.m + 1,
  )

  return bug
}

export function updateBugStatus(id: string, status: BugStatus): BugReport | null {
  const db = getDb()
  const res = db.prepare('UPDATE bugs SET status = ? WHERE id = ?').run(status, id)
  if (res.changes === 0) return null
  const row = db.prepare('SELECT * FROM bugs WHERE id = ?').get(id) as Record<string, unknown>
  return mapBug(row)
}

export function claimBug(id: string, assigneeName: string): BugReport | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM bugs WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) return null
  const nextStatus = String(row.status) === 'Новий' ? 'В роботі' : String(row.status)
  db.prepare('UPDATE bugs SET assigned_to = ?, status = ? WHERE id = ?').run(
    assigneeName,
    nextStatus,
    id,
  )
  const updated = db.prepare('SELECT * FROM bugs WHERE id = ?').get(id) as Record<string, unknown>
  return mapBug(updated)
}

export function deleteBug(id: string): boolean {
  const res = getDb().prepare('DELETE FROM bugs WHERE id = ?').run(id)
  return res.changes > 0
}
