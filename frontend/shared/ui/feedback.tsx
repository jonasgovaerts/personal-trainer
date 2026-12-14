import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { cn } from '../cn'
import { Button, Sheet } from './index'

type ToastType = 'success' | 'error' | 'info'

interface ConfirmOptions {
  title?: string
  confirmLabel?: string
  danger?: boolean
}

interface UIContextType {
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
  const { t } = useTranslation()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [pending, setPending] = useState<{ message: string; run: () => void | Promise<void>; opts: ConfirmOptions } | null>(null)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++seq.current
    setToasts((prev) => [...prev.slice(-2), { id, message, type }])
    window.setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), type === 'error' ? 5000 : 3000)
  }, [])

  const confirm = useCallback((message: string, run: () => void | Promise<void>, opts: ConfirmOptions = {}) => {
    setPending({ message, run, opts })
  }, [])

  const close = () => !busy && setPending(null)
  const accept = async () => {
    if (!pending) return
    setBusy(true)
    try {
      await pending.run()
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  const bar = { success: 'bg-good', error: 'bg-goal', info: 'bg-blueline' }

  return (
    <UIContext.Provider value={{ toast, confirm }}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {toasts.map((x) => (
            <motion.div
              key={x.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-auto flex w-full max-w-sm overflow-hidden rounded bg-sb text-sb-ink shadow-lift"
              role={x.type === 'error' ? 'alert' : 'status'}
            >
              <span className={cn('w-1.5 shrink-0', bar[x.type])} />
              <p className="px-4 py-3 text-sm">{x.message}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Sheet
        open={!!pending}
        onClose={close}
        title={pending?.opts.title ?? t('common.areYouSure')}
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button variant={pending?.opts.danger === false ? 'primary' : 'goal'} onClick={accept} loading={busy}>
              {pending?.opts.confirmLabel ?? t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-[15px]">{pending?.message}</p>
      </Sheet>
    </UIContext.Provider>
  )
}

export function useUI(): UIContextType {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be used inside UIProvider')
  return ctx
}
