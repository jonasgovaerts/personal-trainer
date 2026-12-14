import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../cn'
import { ActivityIndicator } from './index'

type ToastType = 'success' | 'error' | 'info'

interface ConfirmOptions {
  title?: string
  confirmLabel?: string
  /** Destructive by default; pass false for a plain confirmation. */
  danger?: boolean
}

interface UIContextType {
  /** A short status capsule at the top of the screen. */
  toast: (message: string, type?: ToastType) => void
  /** Ask before doing something; onConfirm runs only on "yes". */
  confirm: (message: string, onConfirm: () => void | Promise<void>, options?: ConfirmOptions) => void
}

const UIContext = createContext<UIContextType | null>(null)

interface ToastItem {
  id: number
  message: string
  type: ToastType
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [pending, setPending] = useState<{ message: string; run: () => void | Promise<void>; opts: ConfirmOptions } | null>(null)
  const seq = useRef(0)

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++seq.current
    setToasts((prev) => [...prev.slice(-1), { id, message, type }])
    window.setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), type === 'error' ? 5000 : 2600)
  }, [])

  const confirm = useCallback((message: string, run: () => void | Promise<void>, opts: ConfirmOptions = {}) => {
    setPending({ message, run, opts })
  }, [])

  const icon = {
    success: <CheckCircle2 className="h-5 w-5 text-green" aria-hidden />,
    error: <XCircle className="h-5 w-5 text-red" aria-hidden />,
    info: <Info className="h-5 w-5 text-tint" aria-hidden />,
  }

  return (
    <UIContext.Provider value={{ toast, confirm }}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[70] flex flex-col items-center gap-2 px-4"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {toasts.map((x) => (
            <motion.div
              key={x.id}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="material-bar pointer-events-auto flex max-w-md items-center gap-2.5 rounded-full py-2.5 pl-3.5 pr-5 shadow-float"
              role={x.type === 'error' ? 'alert' : 'status'}
            >
              {icon[x.type]}
              <p className="text-subhead font-semibold">{x.message}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Alert pending={pending} onDone={() => setPending(null)} />
    </UIContext.Provider>
  )
}

/** The centred iOS alert: title, message, Cancel beside the action. */
function Alert({
  pending,
  onDone,
}: {
  pending: { message: string; run: () => void | Promise<void>; opts: ConfirmOptions } | null
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const close = useCallback(() => !busy && onDone(), [busy, onDone])

  useEffect(() => {
    if (!pending) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, close])

  const accept = async () => {
    if (!pending) return
    setBusy(true)
    try {
      await pending.run()
    } finally {
      setBusy(false)
      onDone()
    }
  }
  const danger = pending?.opts.danger !== false

  return (
    <AnimatePresence>
      {pending && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-6">
          <motion.div
            className="absolute inset-0 bg-black/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="alert-title"
            aria-describedby="alert-message"
            className="material-bar relative w-[280px] overflow-hidden rounded-[14px] text-center shadow-float"
            initial={{ opacity: 0, scale: 1.12 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
          >
            <div className="px-4 pb-4 pt-5">
              <h2 id="alert-title" className="text-headline">
                {pending.opts.title ?? t('common.areYouSure')}
              </h2>
              <p id="alert-message" className="mt-1 text-footnote">
                {pending.message}
              </p>
            </div>
            <div className="hairline-t grid grid-cols-2">
              <button
                type="button"
                onClick={close}
                disabled={busy}
                className="h-11 text-body text-tint transition-colors hover:bg-fill/50 active:bg-fill"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={accept}
                disabled={busy}
                autoFocus
                className={cn(
                  'flex h-11 items-center justify-center gap-2 border-l-[0.5px] border-separator text-body font-semibold transition-colors hover:bg-fill/50 active:bg-fill',
                  danger ? 'text-red' : 'text-tint',
                )}
              >
                {busy && <ActivityIndicator size={16} />}
                {pending.opts.confirmLabel ?? t('common.confirm')}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function useUI(): UIContextType {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be used inside UIProvider')
  return ctx
}
