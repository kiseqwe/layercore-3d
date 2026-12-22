import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from '../env.ts'

loadEnv()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export interface BotConfig {
  token: string
  adminGroupId?: number
  ordersTopicId?: number
  bugsTopicId?: number
  adminUsernames: Set<string>
  uploadsDir: string
  maxFileSizeBytes: number
  allowed3DExts: Set<string>
}

function parseOptionalInt(raw: string | undefined): number | undefined {
  const cleaned = (raw ?? '').trim()
  if (!cleaned) return undefined
  const num = Number(cleaned)
  return Number.isSafeInteger(num) ? num : undefined
}

export function getBotConfig(): BotConfig {
  loadEnv()
  const adminUsernames = new Set(
    (process.env.TELEGRAM_ADMIN_USERNAMES ?? '')
      .split(',')
      .map((u) => u.trim().replace(/^@/, '').toLowerCase())
      .filter(Boolean),
  )

  return {
    token: (process.env.TELEGRAM_BOT_TOKEN ?? '').trim(),
    adminGroupId: parseOptionalInt(process.env.TELEGRAM_ADMIN_GROUP_ID),
    ordersTopicId: parseOptionalInt(process.env.TELEGRAM_ORDERS_TOPIC_ID),
    bugsTopicId: parseOptionalInt(process.env.TELEGRAM_BUGS_TOPIC_ID),
    adminUsernames,
    uploadsDir: path.resolve(__dirname, '..', 'uploads'),
    maxFileSizeBytes: 20 * 1024 * 1024, // Telegram Bot API getFile limit
    allowed3DExts: new Set(['.stl', '.step', '.stp', '.obj', '.3mf']),
  }
}
