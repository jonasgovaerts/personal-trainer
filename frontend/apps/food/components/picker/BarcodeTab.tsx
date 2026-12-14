import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, ScanBarcode } from 'lucide-react'
import { Button, FieldRow, Group, Row } from '@shared/ui'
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
    <div>
      {scanning ? (
        <div className="mb-6 overflow-hidden rounded-xl bg-black">
          <div id={READER_ID} className="w-full [&_video]:!w-full [&_video]:object-cover" />
          <div className="flex justify-center p-3">
            <Button variant="gray" className="bg-white/15 text-white hover:bg-white/25" onClick={() => setScanning(false)}>
              {t('food.barcode.stop')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex aspect-[16/9] flex-col items-center justify-center gap-4 rounded-xl bg-black px-6 text-center">
          <ScanBarcode className="h-12 w-12 text-white/70" strokeWidth={1.5} aria-hidden />
          <Button
            variant="gray"
            icon={<Camera />}
            className="bg-white/15 text-white hover:bg-white/25"
            onClick={() => setScanning(true)}
          >
            {t('food.barcode.scan')}
          </Button>
        </div>
      )}
      {scanError && <p className="-mt-4 mb-6 px-4 text-footnote text-red">{t('food.err.camera')}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          lookup(code)
        }}
      >
        <Group
          header={t('food.barcode.manualHeader')}
          footer={code && !valid ? <span className="text-red">{t('food.err.badBarcode')}</span> : t('food.barcode.scanHint')}
        >
          <FieldRow label={t('food.barcode.label')}>
            {(id, cls) => (
              <input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  setNotFound(false)
                }}
                placeholder="5410000000000"
                className={`num ${cls}`}
              />
            )}
          </FieldRow>
        </Group>
        <Button type="submit" variant="tinted" block disabled={!valid} loading={busy}>
          {t('food.barcode.lookup')}
        </Button>
      </form>

      {notFound && (
        <Group className="mb-0 mt-6">
          <Row title={t('food.err.notFound')} subtitle={t('food.barcode.notFoundBody')} />
          <Row
            icon={<Camera className="h-[22px] w-[22px] text-tint" aria-hidden />}
            title={t('food.barcode.tryPhoto')}
            onClick={onTryPhoto}
          />
        </Group>
      )}
    </div>
  )
}
