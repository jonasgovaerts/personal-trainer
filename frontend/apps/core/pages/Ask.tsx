import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Paperclip, X } from 'lucide-react'
import { api, ApiError } from '@shared/api'
import { cn } from '@shared/cn'
import { Button, IconButton, PageHeader, Textarea } from '@shared/ui'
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
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-40)))
    } catch {
      /* storage unavailable */
    }
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages, busy])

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

  return (
    <div className="flex min-h-[calc(100dvh-180px)] flex-col">
      <PageHeader
        title={t('ask.title')}
        actions={
          messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => confirm(t('ask.clearConfirm'), () => setMessages([]), { confirmLabel: t('ask.clear') })}>
              {t('ask.clear')}
            </Button>
          )
        }
      />

      <div className="flex-1 space-y-5" aria-live="polite">
        {messages.length === 0 && (
          <div className="max-w-prose space-y-4 text-[15px]">
            <p>{t('ask.intro')}</p>
            <ul className="divide-y divide-line border-y border-line">
              {['ask.example1', 'ask.example2', 'ask.example3'].map((k) => (
                <li key={k}>
                  <button type="button" onClick={() => setInput(t(k))} className="w-full py-2.5 text-left text-blueline hover:underline">
                    {t(k)}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">{t('ask.files')}</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] px-4 py-3 text-[15px] leading-relaxed sm:max-w-[70%]',
                m.role === 'user' ? 'bg-ink text-ice' : 'border-l-4 border-blueline bg-board',
              )}
            >
              {m.role === 'coach' && <p className="board-label mb-1 text-blueline">{t('ask.coach')}</p>}
              {m.file && (
                <p className={cn('mb-1 flex items-center gap-1.5 text-xs', m.role === 'user' ? 'text-ice/70' : 'text-muted')}>
                  <Paperclip className="h-3 w-3" aria-hidden />
                  {m.file}
                </p>
              )}
              {render(m.text)}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="flex gap-1 border-l-4 border-blueline bg-board px-4 py-4" role="status" aria-label={t('ask.thinking')}>
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-pulse bg-muted" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        className="sticky bottom-20 mt-6 border-2 border-ink bg-board md:bottom-4"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        {file && (
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate">
              <Paperclip className="h-4 w-4 shrink-0" aria-hidden />
              {file.name}
            </span>
            <IconButton label={t('ask.removeFile')} onClick={() => setFile(null)} className="h-7 w-7">
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        )}
        <div className="flex items-end gap-2 p-2">
          <IconButton label={t('ask.attach')} onClick={() => fileInput.current?.click()} disabled={busy}>
            <Paperclip className="h-5 w-5" />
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
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder={t('ask.placeholder')}
            aria-label={t('ask.placeholder')}
            rows={1}
            className="min-h-10 flex-1 resize-none border-0 bg-transparent px-1 py-2 focus:ring-0"
          />
          <Button type="submit" variant="goal" loading={busy} disabled={!input.trim() && !file}>
            {t('ask.send')}
          </Button>
        </div>
      </form>
    </div>
  )
}
