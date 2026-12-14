// Barcode reading for the scanner and for label photos.
//
// Uses the browser's own BarcodeDetector when it reads EAN-13 (Chrome on
// Android, some desktop builds). Everywhere else (iPhone, Firefox) it loads the
// `barcode-detector` ponyfill on demand, which runs ZXing as WebAssembly.
//
// The .wasm is self-hosted: Vite emits it next to the app (`?url`) and
// `locateFile` points ZXing at it, so the default jsDelivr URL baked into the
// library is never requested.
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

/** EAN/UPC are what food packs carry; Code 128 shows up on some shop labels. */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] as const

/** What we accept as a product code; the lookup checks the same. */
export const BARCODE = /^[0-9]{6,14}$/

export interface Detector {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]>
}

interface NativeDetectorClass {
  new (options?: { formats?: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}

async function nativeDetector(): Promise<Detector | null> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector
  if (!Native?.getSupportedFormats) return null
  try {
    const supported = await Native.getSupportedFormats()
    if (!supported.includes('ean_13')) return null
    return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) })
  } catch (err) {
    console.warn('food: native BarcodeDetector unusable, using ZXing', err)
    return null
  }
}

async function zxingDetector(): Promise<Detector> {
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill')
  // Must run before the detector is constructed: the constructor starts
  // loading the module with whatever overrides are set at that point.
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
    fireImmediately: true,
  })
  return new BarcodeDetector({ formats: [...FORMATS] }) as unknown as Detector
}

let pending: Promise<Detector> | null = null

/** One shared detector; a failed load is forgotten so the next call retries. */
export function getDetector(): Promise<Detector> {
  if (!pending) {
    pending = (async () => (await nativeDetector()) ?? zxingDetector())()
    pending.catch(() => {
      pending = null
    })
  }
  return pending
}

/** The first product code in a detect() result, if any. */
export function firstCode(found: { rawValue: string }[]): string | null {
  for (const f of found) {
    const v = f.rawValue?.replace(/\s/g, '')
    if (v && BARCODE.test(v)) return v
  }
  return null
}

const MAX_SIDE = 2000

/**
 * Look for a product barcode in a still photo. Returns null when there is none
 * or the photo can't be decoded here (HEIC on Chrome, no detector); callers then
 * carry on without it. Never throws.
 */
export async function codeInPhoto(image: Blob, timeoutMs = 4000): Promise<string | null> {
  let bitmap: ImageBitmap | null = null
  const work = (async () => {
    const detector = await getDetector()
    bitmap = await createImageBitmap(image)
    const side = Math.max(bitmap.width, bitmap.height)
    if (side > MAX_SIDE) {
      const k = MAX_SIDE / side
      const full = bitmap
      bitmap = await createImageBitmap(full, {
        resizeWidth: Math.round(full.width * k),
        resizeHeight: Math.round(full.height * k),
        resizeQuality: 'high',
      })
      full.close()
    }
    return firstCode(await detector.detect(bitmap))
  })()
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
  try {
    return await Promise.race([work, timeout])
  } catch (err) {
    console.info('food: no barcode read from photo', err)
    return null
  } finally {
    work.finally(() => (bitmap as ImageBitmap | null)?.close()).catch(() => {})
  }
}
