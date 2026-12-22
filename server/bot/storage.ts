import type { ChatHistoryItem } from '../ai.ts'
import { getDb } from '../store.ts'
import type { BugReport, LayerHeightMm } from '../../src/types/index.ts'

export type ClientMode = 'ai' | 'human'
export type SessionFlow = 'idle' | 'order' | 'bug'

export interface TelegramClient {
  tgId: number
  username?: string
  fullName: string
  topicId?: number
  mode: ClientMode
  createdAt: string
  updatedAt: string
}

export interface OrderDraft {
  partName?: string
  materialId?: string
  fileName?: string
  storedFileName?: string
  fileSizeBytes?: number
  estimatedGrams?: number
  quantity?: number
  layerHeightMm?: LayerHeightMm
  contact?: string
}

export interface TelegramSession {
  tgId: number
  flow: SessionFlow
  step?: string
  draft: OrderDraft
  updatedAt: string
}

let schemaInitialized = false

export function initBotSchema(): void {
  if (schemaInitialized) return
  const db = getDb()
  db.exec(`
    CREATE TABLE IF NOT EXISTS telegram_clients (
      tg_id INTEGER PRIMARY KEY,
      username TEXT,
      full_name TEXT NOT NULL,
      topic_id INTEGER,
      mode TEXT NOT NULL DEFAULT 'ai',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tg_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tg_messages_tg_id ON telegram_messages(tg_id, id DESC);

    CREATE TABLE IF NOT EXISTS telegram_sessions (
      tg_id INTEGER PRIMARY KEY,
      flow TEXT NOT NULL DEFAULT 'idle',
      step TEXT,
      draft_json TEXT,
      updated_at TEXT NOT NULL
    );
  `)
  schemaInitialized = true
}

function mapClient(row: Record<string, unknown>): TelegramClient {
  return {
    tgId: Number(row.tg_id),
    username: row.username ? String(row.username) : undefined,
    fullName: String(row.full_name),
    topicId: row.topic_id !== null && row.topic_id !== undefined ? Number(row.topic_id) : undefined,
    mode: row.mode === 'human' ? 'human' : 'ai',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

export function upsertClient(input: {
  tgId: number
  username?: string
  fullName: string
}): TelegramClient {
  initBotSchema()
  const db = getDb()
  const now = new Date().toISOString()
  const existing = db.prepare('SELECT * FROM telegram_clients WHERE tg_id = ?').get(input.tgId) as
    | Record<string, unknown>
    | undefined

  if (existing) {
    db.prepare(
      'UPDATE telegram_clients SET username = ?, full_name = ?, updated_at = ? WHERE tg_id = ?',
    ).run(input.username ?? null, input.fullName, now, input.tgId)
  } else {
    db.prepare(
      `INSERT INTO telegram_clients (tg_id, username, full_name, topic_id, mode, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 'ai', ?, ?)`,
    ).run(input.tgId, input.username ?? null, input.fullName, now, now)
  }

  const row = db.prepare('SELECT * FROM telegram_clients WHERE tg_id = ?').get(input.tgId) as Record<
    string,
    unknown
  >
  return mapClient(row)
}

export function getClientById(tgId: number): TelegramClient | null {
  initBotSchema()
  const row = getDb().prepare('SELECT * FROM telegram_clients WHERE tg_id = ?').get(tgId) as
    | Record<string, unknown>
    | undefined
  return row ? mapClient(row) : null
}

export function getClientByTopicId(topicId: number): TelegramClient | null {
  initBotSchema()
  const row = getDb().prepare('SELECT * FROM telegram_clients WHERE topic_id = ?').get(topicId) as
    | Record<string, unknown>
    | undefined
  return row ? mapClient(row) : null
}

export function setClientTopicId(tgId: number, topicId: number | null): void {
  initBotSchema()
  const now = new Date().toISOString()
  getDb()
    .prepare('UPDATE telegram_clients SET topic_id = ?, updated_at = ? WHERE tg_id = ?')
    .run(topicId, now, tgId)
}

export function setClientMode(tgId: number, mode: ClientMode): TelegramClient | null {
  initBotSchema()
  const now = new Date().toISOString()
  const res = getDb()
    .prepare('UPDATE telegram_clients SET mode = ?, updated_at = ? WHERE tg_id = ?')
    .run(mode, now, tgId)
  if (res.changes === 0) return null
  return getClientById(tgId)
}

export function appendHistoryMessage(
  tgId: number,
  role: 'user' | 'assistant',
  content: string,
): void {
  initBotSchema()
  const now = new Date().toISOString()
  getDb()
    .prepare('INSERT INTO telegram_messages (tg_id, role, content, created_at) VALUES (?, ?, ?, ?)')
    .run(tgId, role, content, now)
}

export function getRecentHistory(tgId: number, limit = 10): ChatHistoryItem[] {
  initBotSchema()
  const rows = getDb()
    .prepare(
      `SELECT role, content FROM (
         SELECT id, role, content FROM telegram_messages WHERE tg_id = ? ORDER BY id DESC LIMIT ?
       ) ORDER BY id ASC`,
    )
    .all(tgId, limit) as { role: string; content: string }[]

  return rows.map((r) => ({
    role: r.role === 'assistant' ? 'assistant' : 'user',
    content: r.content,
  }))
}

export function getSession(tgId: number): TelegramSession {
  initBotSchema()
  const row = getDb().prepare('SELECT * FROM telegram_sessions WHERE tg_id = ?').get(tgId) as
    | Record<string, unknown>
    | undefined

  if (!row) {
    return {
      tgId,
      flow: 'idle',
      draft: {},
      updatedAt: new Date().toISOString(),
    }
  }

  let draft: OrderDraft = {}
  if (row.draft_json) {
    try {
      draft = JSON.parse(String(row.draft_json)) as OrderDraft
    } catch {
      draft = {}
    }
  }

  const flow: SessionFlow =
    row.flow === 'order' || row.flow === 'bug' ? row.flow : 'idle'

  return {
    tgId,
    flow,
    step: row.step ? String(row.step) : undefined,
    draft,
    updatedAt: String(row.updated_at),
  }
}

export function saveSession(
  tgId: number,
  flow: SessionFlow,
  step?: string,
  draft: OrderDraft = {},
): void {
  initBotSchema()
  const now = new Date().toISOString()
  getDb()
    .prepare(
      `INSERT INTO telegram_sessions (tg_id, flow, step, draft_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tg_id) DO UPDATE SET
         flow = excluded.flow,
         step = excluded.step,
         draft_json = excluded.draft_json,
         updated_at = excluded.updated_at`,
    )
    .run(tgId, flow, step ?? null, JSON.stringify(draft), now)
}

export function clearSession(tgId: number): void {
  saveSession(tgId, 'idle', undefined, {})
}

export function findBugById(id: string): BugReport | null {
  const row = getDb().prepare('SELECT * FROM bugs WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) return null
  return {
    id: String(row.id),
    title: String(row.title),
    module: String(row.module),
    severity: String(row.severity) as BugReport['severity'],
    status: String(row.status) as BugReport['status'],
    description: String(row.description),
    reporter: String(row.reporter),
    assignedTo: row.assigned_to ? String(row.assigned_to) : undefined,
    createdAt: String(row.created_at),
  }
}
