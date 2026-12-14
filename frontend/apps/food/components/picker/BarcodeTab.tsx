import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Flashlight, FlashlightOff, ScanBarcode } from 'lucide-react'
import { cn } from '@shared/cn'
import { ActivityIndicator, Button, FieldRow, Group, Row } from '@shared/ui'
import { BARCODE, firstCode, getDetector } from '../../lib/barcode'
import { food } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import { fromProduct, type Candidate } from './candidate'

/** ~9 detections a second is plenty for a pack held still, and light on phones. */
const SCAN_INTERVAL_MS = 110

export function BarcodeTab({ onPick, onPhotoLabel }: { onPick: (c: Candidate) => void; onPhotoLabel: () => void }) {
  const { t } = useTranslation()
  const fail = useFail()
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)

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

  const valid = BARCODE.test(code.replace(/\s/g, ''))

  return (
    <div>
      {scanning ? (
        <LiveScanner
          onDetected={(value) => {
            setScanning(false)
            setCode(value)
            lookup(value)
          }}
          onFail={(message) => {
            setScanning(false)
            setScanError(message)
          }}
          onStop={() => setScanning(false)}
        />
      ) : (
        <Viewfinder dim>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {busy ? (
              <>
                <ActivityIndicator size={28} className="text-white" />
                <p className="num text-subhead text-white/80">{t('food.barcode.looking', { code })}</p>
              </>
            ) : (
              <Button
                variant="gray"
                icon={<ScanBarcode />}
                className="bg-white text-black hover:bg-white/90"
                onClick={() => {
                  setScanError(null)
                  setNotFound(false)
                  setScanning(true)
                }}
              >
                {t('food.barcode.scan')}
              </Button>
            )}
          </div>
        </Viewfinder>
      )}
      {scanError && <p className="-mt-4 mb-6 px-4 text-footnote text-red">{scanError}</p>}

      {notFound && (
        <Group footer={t('food.barcode.notFoundBody')}>
          <Row title={t('food.err.notFound')} subtitle={<span className="num">{code}</span>} />
          <Row
            icon={<Camera className="h-[22px] w-[22px] text-tint" aria-hidden />}
            title={t('food.barcode.photoLabel')}
            onClick={onPhotoLabel}
          />
        </Group>
      )}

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
    </div>
  )
}

/** Black camera frame with the centred guide, as in the Camera and Wallet code scanners. */
function Viewfinder({ dim, children }: { dim?: boolean; children?: ReactNode }) {
  return (
    <div className="relative mb-6 aspect-[4/3] w-full overflow-hidden rounded-xl bg-black">
      {children}
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute left-1/2 top-[42%] aspect-[2/1] w-[72%] max-w-[360px] -translate-x-1/2 -translate-y-1/2 transition-opacity',
          dim ? 'opacity-30' : 'opacity-100',
        )}
      >
        <span className="absolute left-0 top-0 h-6 w-6 rounded-tl-[10px] border-l-[3px] border-t-[3px] border-white" />
        <span className="absolute right-0 top-0 h-6 w-6 rounded-tr-[10px] border-r-[3px] border-t-[3px] border-white" />
        <span className="absolute bottom-0 left-0 h-6 w-6 rounded-bl-[10px] border-b-[3px] border-l-[3px] border-white" />
        <span className="absolute bottom-0 right-0 h-6 w-6 rounded-br-[10px] border-b-[3px] border-r-[3px] border-white" />
      </div>
    </div>
  )
}

/**
 * Owns the camera while mounted: opens the back camera, reads frames until a
 * product code turns up, then stops every track. Unmounting always stops too.
 */
function LiveScanner({
  onDetected,
  onFail,
  onStop,
}: {
  onDetected: (code: string) => void
  onFail: (message: string) => void
  onStop: () => void
}) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [track, setTrack] = useState<MediaStreamTrack | null>(null)
  const [torchOn, setTorchOn] = useState(false)
  // Latest callbacks without restarting the camera when the parent re-renders.
  const cb = useRef({ onDetected, onFail })
  cb.current = { onDetected, onFail }

  useEffect(() => {
    let stream: MediaStream | null = null
    let done = false
    let timer: number | undefined

    const stopAll = () => {
      done = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((tr) => tr.stop())
      stream = null
      if (videoRef.current) videoRef.current.srcObject = null
    }

    // Start loading the detector while the camera permission prompt is up.
    const detectorReady = getDetector()
    detectorReady.catch(() => {})

    ;(async () => {
      let stage: 'camera' | 'detector' = 'camera'
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia not available')
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (done) {
          s.getTracks().forEach((tr) => tr.stop())
          return
        }
        stream = s
        const video = videoRef.current
        if (!video) throw new Error('video element missing')
        video.srcObject = s
        await video.play().catch(() => {})

        // Torch is a non-standard capability (Chrome on Android); only offer it when reported.
        const vt = s.getVideoTracks()[0]
        const caps = vt?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined
        if (caps?.torch) setTrack(vt)

        stage = 'detector'
        const detector = await detectorReady
        if (done) return
        setReady(true)

        let failures = 0
        const tick = async () => {
          if (done) return
          if (video.readyState >= 2 && video.videoWidth > 0) {
            try {
              const hit = firstCode(await detector.detect(video))
              failures = 0
              if (hit && !done) {
                stopAll()
                navigator.vibrate?.(30)
                cb.current.onDetected(hit)
                return
              }
            } catch (err) {
              // One bad frame is normal while the camera warms up; many means the detector is broken.
              if (++failures > 20) throw err
            }
          }
          if (!done) timer = window.setTimeout(() => tick().catch(fatal), SCAN_INTERVAL_MS)
        }
        const fatal = (err: unknown) => {
          console.error('food: barcode detection failed', err)
          stopAll()
          cb.current.onFail(t('food.err.scanner'))
        }
        tick().catch(fatal)
      } catch (err) {
        if (done) return
        console.warn(`food: barcode scanner could not start (${stage})`, err)
        stopAll()
        cb.current.onFail(stage === 'camera' ? t('food.err.camera') : t('food.err.scanner'))
      }
    })()

    return stopAll
  }, [])

  const toggleTorch = async () => {
    if (!track) return
    const next = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      setTorchOn(next)
    } catch (err) {
      console.warn('food: torch toggle failed', err)
    }
  }

  return (
    <Viewfinder>
      <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center">
          <ActivityIndicator size={28} className="text-white" />
        </div>
      )}
      <p className="absolute inset-x-0 top-3 px-6 text-center text-subhead text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
        {t('food.barcode.aim')}
      </p>
      <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
        <Button variant="gray" className="bg-white/20 text-white backdrop-blur-md hover:bg-white/30" onClick={onStop}>
          {t('food.barcode.stop')}
        </Button>
        {track && (
          <button
            type="button"
            onClick={toggleTorch}
            aria-pressed={torchOn}
            aria-label={t('food.barcode.torch')}
            title={t('food.barcode.torch')}
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition-colors [&_svg]:h-5 [&_svg]:w-5',
              torchOn ? 'bg-white text-black' : 'bg-white/20 text-white hover:bg-white/30',
            )}
          >
            {torchOn ? <Flashlight /> : <FlashlightOff />}
          </button>
        )}
      </div>
    </Viewfinder>
  )
}
