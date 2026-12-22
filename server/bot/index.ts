import { Bot } from 'grammy'
import { registerAdminHandlers } from './admin.ts'
import { getBotConfig } from './config.ts'
import { registerClientHandlers } from './handlers.ts'
import { initBotSchema } from './storage.ts'

const config = getBotConfig()

if (!config.token) {
  console.warn(
    '[bot] TELEGRAM_BOT_TOKEN is not set in .env — Telegram bot will stay idle. Set TELEGRAM_BOT_TOKEN and run `npm run bot`.',
  )
  process.exit(0)
}

initBotSchema()

const bot = new Bot(config.token)

bot.catch((err) => {
  console.error('[bot] Unhandled error in update handler:', err.error)
})

// Register admin group handlers before client handlers so topic messages are intercepted first
registerAdminHandlers(bot, config)
registerClientHandlers(bot, config)

const stop = () => {
  console.log('[bot] Stopping Telegram bot...')
  void bot.stop()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)

void bot.start({
  onStart: (me) => {
    console.log(`[bot] LayerCore 3D Telegram bot started as @${me.username}`)
    if (!config.adminGroupId) {
      console.warn(
        '[bot] TELEGRAM_ADMIN_GROUP_ID is not set yet. Add the bot to your Topics supergroup and send /chatid inside each topic.',
      )
    }
  },
})
