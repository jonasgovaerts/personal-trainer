import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScanBarcode } from 'lucide-react'
import { Button, Field, Input } from '@shared/ui'
import { food } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import type { Candidate } from './Review'
import { fromProduct } from './SearchTab'

const READER_ID = 'food-barcode-reader'
const BARCODE = /^[0-9]{6,14}$/

type Scanner = { isScanning: boolean; stop: () => Promise<void>; clear: () => void }

export function BarcodeTab({ onPick, onTryPhoto }: { onPick: (c: Candidate) => void; onTryPhoto: () => void }) {
  const { t } = useTranslation()
  const fail = useFail()
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [scanError, setScanError] = useState(false)
  const lookupRef = useRef<(c: string) => void>(() => {})

  const lookup = async (raw: string) => {
    const value = raw.replace(/\s/g, '')
    setNotFound(false)
    if (!BARCODE.test(value) || busy) return
    setBusy(true)
    try {
      const p = await food.barcode(value)
      onPick(fromProduct(p, value))
    } catch (err) {
      if ((err as { status?: number }).status === 404) {
        console.info('food: barcode not found')
        setNotFound(true)
      } else {
        fail(err, t('food.err.barcode'), 'barcode lookup')
      }
    } finally {
      setBusy(false)
    }
  }
  lookupRef.current = lookup

  // The scanner owns the camera while `scanning` is on; html5-qrcode is loaded
  // on demand so the rest of the app doesn't pay for it.
  useEffect(() => {
    if (!scanning) return
    let scanner: Scanner | null = null
    let started: Promise<unknown> | null = null
    let cancelled = false
    setScanError(false)

    import('html5-qrcode')
      .then(({ Html5Qrcode }) => {
        if (cancelled) return
        const s = new Html5Qrcode(READER_ID, { verbose: false })
        scanner = s
        started = s.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 150 } },
          (decoded) => {
            setCode(decoded)
            setScanning(false)
            lookupRef.current(decoded)
          },
          () => {
            /* no code in this frame */
          },
        )
        return started
      })
      .catch((err) => {
        console.error('food: barcode scanner failed to start', err)
        if (!cancelled) {
          setScanError(true)
          setScanning(false)
        }
      })

    return () => {
      cancelled = true
      const s = scanner
      if (!s || !started) return
      // Wait for start() to settle, otherwise the camera can stay on.
      started
        .then(() => (s.isScanning ? s.stop() : undefined))
        .then(() => s.clear())
        .catch((e) => console.warn('food: scanner cleanup', e))
    }
  }, [scanning])

  const valid = BARCODE.test(code.replace(/\s/g, ''))

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          lookup(code)
        }}
      >
        <Field
          label={t('food.barcode.label')}
          className="min-w-0 flex-1"
          hint={code && !valid ? t('food.err.badBarcode') : undefined}
        >
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              value={code}
              onChange={(e) => {
                setCode(e.target.value)
                setNotFound(false)
              }}
              placeholder="5410000000000"
              className="num tracking-wider"
            />
          )}
        </Field>
        <Button type="submit" variant="primary" className="h-11" disabled={!valid} loading={busy}>
          {t('food.barcode.lookup')}
        </Button>
      </form>

      {notFound && (
        <div className="border-l-2 border-warn pl-3 text-sm">
          <p>{t('food.err.notFound')}</p>
          <button type="button" onClick={onTryPhoto} className="mt-1 font-medium text-blueline underline-offset-2 hover:underline">
            {t('food.barcode.tryPhoto')}
          </button>
        </div>
      )}

      {scanning ? (
        <div className="border border-line bg-sb">
          <div id={READER_ID} className="w-full" />
          <Button variant="ghost" className="w-full text-sb-ink hover:bg-transparent hover:text-sb-ink" onClick={() => setScanning(false)}>
            {t('food.barcode.stop')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 border border-dashed border-line p-5">
          <p className="text-sm text-muted">{t('food.barcode.scanHint')}</p>
          <Button variant="line" icon={<ScanBarcode className="h-4 w-4" />} onClick={() => setScanning(true)}>
            {t('food.barcode.scan')}
          </Button>
          {scanError && <p className="text-sm text-goal">{t('food.err.camera')}</p>}
        </div>
      )}
    </div>
  )
}
