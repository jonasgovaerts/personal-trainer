import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, ImageUp } from 'lucide-react'
import { Button, Field, Input, Segmented, Spinner } from '@shared/ui'
import { asKind } from '../../lib/calc'
import { food, MAX_PHOTO_BYTES } from '../../lib/data'
import { useFail } from '../../lib/hooks'
import type { Candidate } from './Review'

type Mode = 'plate' | 'barcode'

/**
 * Photo analysis. Security: this is user-supplied file processing. The client
 * accepts only image/* up to 10 MB (the server enforces the same), never logs
 * image data, and only sends it to the food service.
 */
export function PhotoTab({ onPick }: { onPick: (c: Candidate) => void }) {
  const { t } = useTranslation()
  const fail = useFail()
  const [mode, setMode] = useState<Mode>('plate')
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
      const r = await food.analyze(image, mode, prompt)
      onPick({
        name: r.name?.trim() || '',
        type: asKind(r.type),
        basis: mode === 'plate' ? 'total' : 'per100',
        calories: Number(r.calories) || 0,
        protein: Number(r.protein) || 0,
        carbs: Number(r.carbs) || 0,
        fat: Number(r.fat) || 0,
        fiber: Number(r.fiber) || 0,
        note: t('food.photo.estimate'),
      })
      setPrompt('')
    } catch (err) {
      fail(err, t('food.err.aiFailed'), 'photo analysis')
    } finally {
      setBusy(false)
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

  if (busy) return <Spinner label={t('food.photo.busy')} className="py-12" />

  if (live) {
    return (
      <div className="border border-line bg-sb">
        <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" />
        <div className="flex gap-2 p-2">
          <Button variant="ghost" className="flex-1 text-sb-ink hover:bg-transparent hover:text-sb-ink" onClick={stopCamera}>
            {t('common.cancel')}
          </Button>
          <Button variant="goal" className="flex-[2]" icon={<Camera className="h-4 w-4" />} onClick={capture}>
            {t('food.photo.capture')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'plate', label: t('food.photo.plate') },
            { value: 'barcode', label: t('food.photo.label') },
          ]}
        />
        <p className="text-sm text-muted">{mode === 'plate' ? t('food.photo.plateHint') : t('food.photo.labelHint')}</p>
      </div>

      <Field label={t('food.photo.details')} hint={t('food.photo.detailsHint')}>
        {(id) => (
          <Input
            id={id}
            value={prompt}
            maxLength={200}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('food.photo.detailsPlaceholder')}
          />
        )}
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Camera className="h-4 w-4" />} onClick={startCamera}>
          {t('food.photo.take')}
        </Button>
        <Button variant="line" icon={<ImageUp className="h-4 w-4" />} onClick={() => uploadRef.current?.click()}>
          {t('food.photo.upload')}
        </Button>
      </div>
      {problem && <p className="text-sm text-goal">{problem}</p>}

      <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
      <input ref={captureRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
    </div>
  )
}
