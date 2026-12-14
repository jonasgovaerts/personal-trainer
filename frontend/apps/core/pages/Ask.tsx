import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp, FileText, Paperclip, Plus, Sparkles, X } from 'lucide-react'
import { api, ApiError } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, Group, IconButton, IconTile, PageHeader, Row } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'

interface Message {
  role: 'user' | 'coach'
  text: string
  file?: string
}

interface ChatReply {
  reply: string
  burned_calories?: number
  activity_name?: string
}

const MAX_FILE_BYTES = 10 << 20
const ACCEPT = '.fit,.gpx,.tcx'
const STORE = 'pt_chat'

// Bold (**x**) and line breaks only; everything else is rendered as text.
function render(text: string): ReactNode {
  return text.split(/\*\*([^*]+)\*\*/g).map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      <Fragment key={i}>
        {part.split('\n').map((line, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </Fragment>
    ),
  )
}

function loadHistory(): Message[] {
  try {
    const raw = sessionStorage.getItem(STORE)
    return raw ? (JSON.parse(raw) as Message[]) : []
  } catch {
    return []
  }
}

export default function Ask() {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const [messages, setMessages] = useState<Message[]>(loadHistory)
  const [input, setInput] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-40)))
    } catch {
      /* storage unavailable */
    }
    if (messages.length || busy) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages, busy])

  // Grow the field with its text, up to about six lines.
  useLayoutEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [input])

  const pick = (f: File | undefined) => {
    if (!f) return
    if (!/\.(fit|gpx|tcx)$/i.test(f.name)) {
      toast(t('ask.fileType'), 'error')
      return
    }
    if (f.size > MAX_FILE_BYTES) {
      toast(t('ask.fileSize'), 'error')
      return
    }
    setFile(f)
  }

  // Security: activity files are user-supplied. They're type/size checked here
  // and again on the server, which parses them in memory only.
  const send = async () => {
    const text = input.trim()
    if ((!text && !file) || busy) return
    setMessages((m) => [...m, { role: 'user', text: text || t('ask.analyse', { name: file?.name }), file: file?.name }])
    const fd = new FormData()
    fd.append('message', text)
    if (file) fd.append('file', file)
    setInput('')
    setFile(null)
    setBusy(true)
    try {
      const data = await api.core.post<ChatReply>('/api/ai/chat', fd)
      setMessages((m) => [...m, { role: 'coach', text: data.reply }])
      if (data.burned_calories) {
        toast(t('ask.logged', { kcal: data.burned_calories, name: data.activity_name || t('ask.workout') }), 'success')
      }
    } catch (err) {
      console.error(err)
      toast(err instanceof ApiError ? err.message : t('common.error'), 'error')
      setMessages((m) => m.slice(0, -1))
      setInput(text)
    } finally {
      setBusy(false)
    }
  }

  const canSend = (!!input.trim() || !!file) && !busy

  return (
    // Fill the viewport so the input bar rests on the bottom; the negative
    // margin cancels the shell's bottom padding, which the bar replaces.
    <div className="-mb-10 flex min-h-[calc(100dvh-96px)] flex-col md:-mb-12 md:min-h-[calc(100dvh-24px)]">
      <PageHeader
        title={t('ask.title')}
        actions={
          messages.length > 0 && (
            <Button variant="plain" onClick={() => confirm(t('ask.clearConfirm'), () => setMessages([]), { confirmLabel: t('ask.clear') })}>
              {t('ask.clear')}
            </Button>
          )
        }
      />

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-1 flex-col justify-center pb-6">
            <div className="mb-6 flex flex-col items-center px-6 text-center">
              <IconTile tone="tint" size={56}>
                <Sparkles />
              </IconTile>
              <p className="mt-3 max-w-sm text-subhead text-label2">{t('ask.intro')}</p>
            </div>
            <Group header={t('ask.try')} footer={t('ask.files')}>
              {['ask.example1', 'ask.example2', 'ask.example3'].map((k) => (
                <Row
                  key={k}
                  title={t(k)}
                  onClick={() => {
                    setInput(t(k))
                    textarea.current?.focus()
                  }}
                />
              ))}
            </Group>
          </div>
        )}

        <div className="flex flex-col">
          {messages.map((m, i) => {
            const user = m.role === 'user'
            const first = i === 0 || messages[i - 1].role !== m.role
            const last = i === messages.length - 1 || messages[i + 1].role !== m.role
            return (
              <div key={i} className={cn('flex', user ? 'justify-end' : 'justify-start', first ? 'mt-3 first:mt-0' : 'mt-0.5')}>
                <div
                  className={cn(
                    'max-w-[80%] break-words rounded-[20px] px-3.5 py-2 text-body sm:max-w-[70%]',
                    user ? 'whitespace-pre-wrap bg-tint text-white' : 'bg-card text-label',
                    last && (user ? 'rounded-br-md' : 'rounded-bl-md'),
                  )}
                >
                  {m.file && (
                    <span
                      className={cn(
                        'mb-1 flex items-center gap-1.5 text-footnote',
                        user ? 'text-white/80' : 'text-label2',
                      )}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{m.file}</span>
                    </span>
                  )}
                  {user ? m.text : render(m.text)}
                </div>
              </div>
            )
          })}
          {busy && (
            <div className="mt-3 flex justify-start">
              <div className="flex gap-1 rounded-[20px] rounded-bl-md bg-card px-4 py-3.5" role="status" aria-label={t('ask.thinking')}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-label3" style={{ animationDelay: `${i * 200}ms` }} />
                ))}
              </div>
            </div>
          )}
          <div ref={end} className="h-2" />
        </div>
      </div>

      {/* Input bar: a capsule field with attach on the leading side and send inside the trailing edge. */}
      <form
        className="sticky bottom-[88px] z-10 mx-auto mt-2 w-full max-w-3xl pb-2 pt-1 md:bottom-0 md:pb-6"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <div className="flex items-end gap-2">
          <IconButton label={t('ask.attach')} variant="gray" tone="secondary" onClick={() => fileInput.current?.click()} disabled={busy} className="-ml-1.5 shrink-0">
            <Plus />
          </IconButton>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <div className="min-w-0 flex-1 rounded-[22px] bg-card shadow-float ring-[0.5px] ring-black/10 dark:ring-white/15">
            {file && (
              <div className="flex items-center gap-2 px-2 pt-2">
                <span className="flex min-w-0 items-center gap-2 rounded-xl bg-fill py-1.5 pl-2.5 pr-1 text-subhead">
                  <Paperclip className="h-4 w-4 shrink-0 text-label2" aria-hidden />
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    aria-label={t('ask.removeFile')}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-label2 hover:bg-label3/30"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </button>
                </span>
              </div>
            )}
            <div className="flex items-end gap-1 py-1 pl-4 pr-1">
              <textarea
                ref={textarea}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    send()
                  }
                }}
                placeholder={t('ask.placeholder')}
                aria-label={t('ask.placeholder')}
                rows={1}
                className="scroll-thin min-h-9 flex-1 resize-none bg-transparent py-[7px] text-body text-label placeholder:text-label3 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label={t('ask.send')}
                className="mb-[2px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-white transition-opacity disabled:opacity-30"
              >
                <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.75} />
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
