import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, ImageUp, ScanText } from 'lucide-react'
import { ActivityIndicator, Button, Group, Segmented } from '@shared/ui'
import { codeInPhoto } from '../../lib/barcode'
import { food, MAX_PHOTO_BYTES } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import { fromProduct, type Candidate } from './candidate'

export type PhotoMode = 'plate' | 'label'

/**
 * Photo analysis: `plate` estimates a whole meal, `label` reads a nutrition
 * table exactly. A label photo is first checked for a barcode on the device;
 * when the pack is known, that exact lookup is used and no photo is uploaded.
 *
 * Security: this is user-supplied file processing. The client accepts only
 * image/* up to 10 MB (the server enforces the same), never logs image data,
 * and only sends it to the food service.
 */
export function PhotoTab({ onPick, initialMode = 'plate' }: { onPick: (c: Candidate) => void; initialMode?: PhotoMode }) {
  const { t } = useTranslation()
  const fail = useFail()
  const [mode, setMode] = useState<PhotoMode>(initialMode)
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const captureRef = useRef<HTMLInputElement>(null)

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setLive(false)
  }

  // Release the camera when the picker closes or the tab changes.
  useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), [])

  useEffect(() => {
    if (live && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current
  }, [live])

  const analyze = async (image: Blob) => {
    setProblem(null)
    if (!image.type.startsWith('image/')) {
      setProblem(t('food.err.photoType'))
      return
    }
    if (image.size > MAX_PHOTO_BYTES) {
      setProblem(t('food.err.photoTooBig'))
      return
    }
    setBusy(true)
    try {
      if (mode === 'label' && (await pickByBarcode(image))) return
      const r = await food.analyze(image, mode, mode === 'plate' ? prompt : '')
      const c = fromProduct(r)
      onPick({
        ...c,
        // A label is per 100 g/ml; a plate is the whole meal.
        basis: mode === 'label' ? 'per100' : 'total',
        servingGrams: undefined,
        missing: mode === 'label' ? c.missing : undefined,
        note: mode === 'label' ? t('food.photo.fromLabel') : t('food.photo.estimate'),
      })
      setPrompt('')
    } catch (err) {
      if ((err as { status?: number }).status === 422) {
        console.info('food: no nutrition label in the photo')
        setProblem(t('food.err.noLabel'))
      } else {
        fail(err, t('food.err.aiFailed'), 'photo analysis')
      }
    } finally {
      setBusy(false)
    }
  }

  /**
   * If the label photo also shows a barcode we know, use that product: exact,
   * and nothing to upload. Only a miss (or the lookup being down) falls
   * through to reading the label.
   */
  const pickByBarcode = async (image: Blob): Promise<boolean> => {
    const code = await codeInPhoto(image)
    if (!code) return false
    try {
      const p = await food.barcode(code)
      onPick({ ...fromProduct(p, code), note: t('food.photo.fromBarcode') })
      return true
    } catch (err) {
      const status = (err as { status?: number }).status
      if (status === 401) throw err
      console.info(`food: barcode in label photo not usable (${status ?? 'network'}), reading the label`)
      return false
    }
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) analyze(file)
  }

  const startCamera = async () => {
    setProblem(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia not available')
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      setLive(true)
    } catch (err) {
      // No camera access (permission, desktop, http): fall back to the OS picker.
      console.warn('food: camera unavailable, falling back to file capture', err)
      captureRef.current?.click()
    }
  }

  const capture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        stopCamera()
        if (blob) analyze(blob)
      },
      'image/jpeg',
      0.9,
    )
  }

  if (busy) {
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-xl bg-black text-white">
        <ActivityIndicator size={28} className="text-white" />
        <p className="text-subhead text-white/80">{t(mode === 'label' ? 'food.photo.busyLabel' : 'food.photo.busy')}</p>
      </div>
    )
  }

  if (live) {
    return (
      <div className="overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" />
        <div className="grid grid-cols-3 items-center px-4 py-3">
          <button
            type="button"
            onClick={stopCamera}
            className="justify-self-start rounded-full px-2 py-2 text-body text-white hover:bg-white/10"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={capture}
            aria-label={t('food.photo.capture')}
            title={t('food.photo.capture')}
            className="flex h-[66px] w-[66px] items-center justify-center justify-self-center rounded-full border-[3px] border-white transition-transform active:scale-95"
          >
            <span className="h-[54px] w-[54px] rounded-full bg-white" />
          </button>
          <span />
        </div>
      </div>
    )
  }

  return (
    <div>
      <Segmented
        className="mb-2 flex w-full"
        label={t('food.photo.mode')}
        value={mode}
        onChange={(m) => {
          setMode(m)
          setProblem(null)
        }}
        options={[
          { value: 'plate', label: t('food.photo.plate') },
          { value: 'label', label: t('food.photo.label') },
        ]}
      />
      <p className="mb-5 px-4 text-footnote text-label2">{mode === 'plate' ? t('food.photo.plateHint') : t('food.photo.labelHint')}</p>

      {mode === 'plate' && (
        <Group header={t('food.photo.details')} footer={t('food.photo.detailsHint')}>
          <div className="px-4">
            <input
              aria-label={t('food.photo.details')}
              value={prompt}
              maxLength={200}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t('food.photo.detailsPlaceholder')}
              className="h-11 w-full bg-transparent text-body text-label placeholder:text-label3 focus:outline-none"
            />
          </div>
        </Group>
      )}

      <div className="flex aspect-[16/9] flex-col items-center justify-center gap-4 rounded-xl bg-black px-6">
        {mode === 'label' ? (
          <ScanText className="h-12 w-12 text-white/70" strokeWidth={1.5} aria-hidden />
        ) : (
          <Camera className="h-12 w-12 text-white/70" strokeWidth={1.5} aria-hidden />
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="gray" icon={<Camera />} className="bg-white text-black hover:bg-white/90" onClick={startCamera}>
            {t('food.photo.take')}
          </Button>
          <Button
            variant="gray"
            icon={<ImageUp />}
            className="bg-white/15 text-white hover:bg-white/25"
            onClick={() => uploadRef.current?.click()}
          >
            {t('food.photo.upload')}
          </Button>
        </div>
      </div>
      {problem && <p className="mt-2 px-4 text-footnote text-red">{problem}</p>}

      <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
      <input ref={captureRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
    </div>
  )
}
