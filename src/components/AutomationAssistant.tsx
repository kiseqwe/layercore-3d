import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Box, Send, Terminal, X } from 'lucide-react'
import { api } from '../api/client'
import type { BugReport, StlChatContext, TabId } from '../types'

interface AutomationAssistantProps {
  open: boolean
  onClose: () => void
  pendingPrompt: { id: number; text: string } | null
  onConsumePrompt: () => void
  stlContext?: StlChatContext
  onNavigate: (tab: TabId) => void
  onSelectMaterial: (materialId: string) => void
  onBugCreated: (bug: BugReport) => void
}

interface ChatMessage {
  id: string
  sender: 'bot' | 'user'
  text: string
  actionTab?: TabId
  actionLabel?: string
  recommendedMaterialId?: string
  recommendedMaterialName?: string
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[var(--lc-text)]">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="mx-0.5 inline-block rounded-[2px] border border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-1.5 py-0.2 font-mono text-[11px] font-medium text-[var(--lc-text)]"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    return <span key={i}>{part}</span>
  })
}

function renderMarkdownBlocks(text: string) {
  const lines = text.split('\n')
  const blocks: React.ReactNode[] = []
  let listItems: { ordered: boolean; items: { num?: string; text: string }[] } | null = null

  const flushList = (keyBase: number) => {
    if (!listItems) return
    if (listItems.ordered) {
      blocks.push(
        <ol key={`ol-${keyBase}`} className="my-1.5 space-y-1.5">
          {listItems.items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span className="font-mono text-[10px] font-bold text-[var(--lc-accent)] mt-0.5 shrink-0 tabular-nums">
                {item.num ?? String(idx + 1)}.
              </span>
              <span>{renderInlineMarkdown(item.text)}</span>
            </li>
          ))}
        </ol>,
      )
    } else {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="my-1.5 space-y-1">
          {listItems.items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span className="mt-1.5 h-1 w-1 shrink-0 bg-[var(--lc-accent)]" />
              <span>{renderInlineMarkdown(item.text)}</span>
            </li>
          ))}
        </ul>,
      )
    }
    listItems = null
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim()
    if (!line) {
      flushList(idx)
      return
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushList(idx)
      blocks.push(<hr key={`hr-${idx}`} className="my-2 border-[var(--lc-border)]" />)
      return
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/)
    if (headingMatch) {
      flushList(idx)
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="mt-2 mb-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--lc-text)]"
        >
          {renderInlineMarkdown(headingMatch[1])}
        </h4>,
      )
      return
    }

    const orderedMatch = line.match(/^(\d+)[.)]\s+(.+)$/)
    if (orderedMatch) {
      if (!listItems || !listItems.ordered) {
        flushList(idx)
        listItems = { ordered: true, items: [] }
      }
      listItems.items.push({ num: orderedMatch[1], text: orderedMatch[2] })
      return
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/)
    if (bulletMatch) {
      if (!listItems || listItems.ordered) {
        flushList(idx)
        listItems = { ordered: false, items: [] }
      }
      listItems.items.push({ text: bulletMatch[1] })
      return
    }

    flushList(idx)
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>,
    )
  })

  flushList(lines.length)
  return <div className="space-y-1.5">{blocks}</div>
}

export function AutomationAssistant({
  open,
  onClose,
  pendingPrompt,
  onConsumePrompt,
  stlContext,
  onNavigate,
  onSelectMaterial,
  onBugCreated,
}: AutomationAssistantProps) {
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [awaitingBugText, setAwaitingBugText] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init',
      sender: 'bot',
      text: 'Допоможу обрати пластик (у т.ч. спецпластики `PA-CF`, `PC`, `Nylon`), провести поглиблену діагностику дефектів, перевірити DFM-допуски або зафіксувати помилку в ПЗ.',
    },
  ])

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const messagesRef = useRef<ChatMessage[]>(messages)
  const awaitingBugRef = useRef(awaitingBugText)
  const sendingRef = useRef(sending)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    awaitingBugRef.current = awaitingBugText
  }, [awaitingBugText])

  useEffect(() => {
    sendingRef.current = sending
  }, [sending])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, sending, open])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60)
    }
  }, [open])

  const handleUserText = useCallback(
    async (raw: string) => {
      const text = raw.trim()
      if (!text || sendingRef.current) return

      const history = messagesRef.current
        .filter((m) => m.id !== 'init')
        .slice(-8)
        .map((m) => ({
          role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: m.text,
        }))

      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text }])
      setSending(true)

      try {
        const res = await api.sendBotMessage(text, awaitingBugRef.current, history, stlContext)
        setAwaitingBugText(res.awaitingBugText)
        if (res.createdBug) {
          onBugCreated(res.createdBug)
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: 'bot',
            text: res.reply,
            actionTab: res.actionTab,
            actionLabel: res.actionLabel,
            recommendedMaterialId: res.recommendedMaterialId,
            recommendedMaterialName: res.recommendedMaterialName,
          },
        ])
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: 'bot',
            text: 'Не вдалося з’єднатися з сервером. Перевірте, що бекенд запущено.',
          },
        ])
      } finally {
        setSending(false)
      }
    },
    [onBugCreated, stlContext],
  )

  useEffect(() => {
    if (open && pendingPrompt) {
      const text = pendingPrompt.text
      onConsumePrompt()
      void handleUserText(text)
    }
  }, [open, pendingPrompt, onConsumePrompt, handleUserText])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim()) return
    const text = input
    setInput('')
    void handleUserText(text)
  }

  if (!open) return null

  return (
    <>
      {/* Subtle click-away backdrop (starts below header on desktop so header/logo stay unobstructed) */}
      <div
        className="fixed inset-x-0 bottom-0 top-14 z-40 bg-black/35 sm:bg-black/20"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right-docked Engineering Console Drawer (Desktop) / Full-height Overlay (Mobile) */}
      <aside
        role="dialog"
        aria-label="LAYERCORE AI інженерна консоль"
        className="animate-drawer-in fixed inset-x-0 bottom-0 top-14 sm:left-auto sm:w-[430px] z-50 flex flex-col border-t sm:border-t-0 sm:border-l border-[var(--lc-border-strong)] bg-[var(--lc-surface)] shadow-[-12px_0_36px_-18px_rgba(0,0,0,0.45)]"
      >
        {/* Console header */}
        <div className="flex items-center justify-between border-b border-[var(--lc-border)] bg-[var(--lc-surface-2)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-[2px] bg-[var(--lc-accent)] text-white">
              <Terminal className="h-3.5 w-3.5" />
            </span>
            <div className="leading-none">
              <span className="font-mono block text-[11px] font-bold tracking-wide text-[var(--lc-text)]">
                LAYERCORE AI
              </span>
              <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-wider text-[var(--lc-text-subtle)]">
                Інженерна консоль · Esc закрити
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lc-btn-ghost flex h-7 w-7 items-center justify-center cursor-pointer"
            aria-label="Закрити консоль"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Active STL Context Strip when user has loaded a 3D model */}
        {stlContext && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--lc-border)] bg-[var(--lc-accent-soft)] px-4 py-1.5 font-mono text-[10px] text-[var(--lc-text)]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Box className="h-3 w-3 shrink-0 text-[var(--lc-accent)]" />
              <span className="truncate font-semibold">{stlContext.fileName}</span>
            </span>
            <span className="shrink-0 text-[var(--lc-text-muted)] tabular-nums">
              {stlContext.widthMm}×{stlContext.depthMm}×{stlContext.heightMm} · {stlContext.estimatedGrams}г · {stlContext.materialName} · {stlContext.layerHeightMm}мм
            </span>
          </div>
        )}

        {/* Transcript stream */}
        <div
          ref={scrollRef}
          className="flex-1 divide-y divide-[var(--lc-border)] overflow-y-auto bg-[var(--lc-bg)] text-xs"
        >
          {messages.map((m) => (
            <div
              key={m.id}
              className={`animate-view-enter px-4 py-3.5 ${
                m.sender === 'user' ? 'bg-[var(--lc-surface-2)]/75' : 'bg-[var(--lc-surface)]'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    m.sender === 'user' ? 'text-[var(--lc-text-muted)]' : 'text-[var(--lc-accent)]'
                  }`}
                >
                  {m.sender === 'user' ? 'Запит' : 'LAYERCORE AI'}
                </span>
              </div>

              <div className="text-[var(--lc-text)]">{renderMarkdownBlocks(m.text)}</div>

              {(m.recommendedMaterialId || (m.actionTab && m.actionLabel)) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {m.recommendedMaterialId && m.recommendedMaterialName && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMaterial(m.recommendedMaterialId!)
                        onClose()
                      }}
                      className="lc-btn-primary inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-semibold cursor-pointer"
                    >
                      Обрати {m.recommendedMaterialName} в калькуляторі
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  )}
                  {m.actionTab && m.actionLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(m.actionTab!)
                        onClose()
                      }}
                      className="inline-flex items-center gap-1 border border-[var(--lc-border-strong)] bg-[var(--lc-surface-2)] px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--lc-text)] transition-colors hover:border-[var(--lc-accent)] hover:text-[var(--lc-accent)] rounded-[2px] cursor-pointer"
                    >
                      {m.actionLabel}
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {sending && (
            <div className="bg-[var(--lc-surface)] px-4 py-3.5 animate-view-enter">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lc-accent)] mb-1.5">
                LAYERCORE AI
              </span>
              <div className="inline-flex items-center gap-1">
                <span className="h-2.5 w-1 bg-[var(--lc-accent)] typing-dot-1" />
                <span className="h-2.5 w-1 bg-[var(--lc-accent)] typing-dot-2" />
                <span className="h-2.5 w-1 bg-[var(--lc-accent)] typing-dot-3" />
              </div>
            </div>
          )}
        </div>

        {/* Quick command prompts */}
        <div className="grid grid-cols-2 gap-px border-t border-[var(--lc-border)] bg-[var(--lc-border)]">
          {['Вибір пластику', 'Проблема друку', 'Замовлення', 'Помилка в ПЗ'].map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => void handleUserText(label)}
              className="bg-[var(--lc-surface)] px-3 py-2 text-left font-mono text-[10px] font-medium text-[var(--lc-text-muted)] transition-colors hover:bg-[var(--lc-surface-2)] hover:text-[var(--lc-text)] cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>

        {/* Input bar */}
        <form
          onSubmit={handleSubmit}
          className="flex gap-2 border-t border-[var(--lc-border)] bg-[var(--lc-surface)] p-3"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              awaitingBugText ? 'Опишіть помилку в ПЗ...' : 'Питання щодо пластику, DFM, дефектів...'
            }
            className="lc-input flex-1 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={sending}
            className="lc-btn-primary px-3.5 py-2 disabled:opacity-60 cursor-pointer"
            aria-label="Надіслати"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </aside>
    </>
  )
}
