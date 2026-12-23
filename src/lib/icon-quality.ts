/** Chromium sometimes returns a 16 or 32 pixel favicon repeated into a 128px bitmap.
 * Count the grid on which the pixels actually change before deciding how to display it. */
export function inspectIcon(data: Uint8ClampedArray, side: number) {
  let red = 0,
    green = 0,
    blue = 0,
    total = 0
  let boundary = side
  const pixels = new Uint32Array(data.buffer, data.byteOffset, side * side)
  function mark(edge: number) {
    while (boundary > 1 && edge % boundary !== 0) boundary /= 2
  }
  if ((side & (side - 1)) !== 0) boundary = 1
  for (let i = 0; i < pixels.length; i++) {
    const x = i % side,
      y = Math.floor(i / side)
    if (x && pixels[i] !== pixels[i - 1]) mark(x)
    if (y && pixels[i] !== pixels[i - side]) mark(y)
    const r = data[i * 4],
      g = data[i * 4 + 1],
      b = data[i * 4 + 2],
      alpha = data[i * 4 + 3]
    if (alpha < 110) continue
    // Suppress white margins so the plate follows the mark's own colour.
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255
    const weight = 0.025 + chroma * chroma
    red += r * weight
    green += g * weight
    blue += b * weight
    total += weight
  }
  const block = Math.max(1, Math.min(boundary, side / 16))
  return {
    pixels: side / block,
    empty: !total,
    color: total
      ? `rgb(${Math.round(red / total)} ${Math.round(green / total)} ${Math.round(blue / total)})`
      : undefined,
  }
}

export function nativeIcon(url: string) {
  if (!globalThis.chrome?.runtime?.id) return
  const src = new URL(chrome.runtime.getURL("/_favicon/"))
  src.searchParams.set("pageUrl", url)
  src.searchParams.set("size", "128")
  return src.href
}

export type IconSource = { src: string; pixels: number; color?: string }
function loadImage(
  src: string,
  signal: AbortSignal
): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(undefined)
    const img = new Image()
    const timer = setTimeout(cancel, 3000)
    function finish(result?: HTMLImageElement) {
      clearTimeout(timer)
      signal.removeEventListener("abort", cancel)
      img.onload = null
      img.onerror = null
      resolve(result)
    }
    function cancel() {
      finish()
      img.removeAttribute("src")
    }
    img.referrerPolicy = "no-referrer"
    img.onload = () => finish(img)
    img.onerror = () => finish()
    signal.addEventListener("abort", cancel, { once: true })
    img.src = src
  })
}

function sample(img: HTMLImageElement, side: number) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = side
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) return
  context.drawImage(img, 0, 0, side, side)
  return context.getImageData(0, 0, side, side).data
}

// Compare against the browser's own placeholder, which differs by platform and theme.
// This is a local _favicon lookup only. A missing bookmark never triggers a network probe.
let placeholder: Promise<Uint8ClampedArray | undefined> | undefined
async function readNative(
  src: string,
  signal: AbortSignal
): Promise<IconSource | undefined> {
  const img = await loadImage(src, signal)
  if (!img || signal.aborted) return
  const side = Math.min(img.naturalHeight, img.naturalWidth, 128)
  if (side < 8) return
  try {
    const data = sample(img, side)
    if (!data) return
    const { pixels, color, empty } = inspectIcon(data, side)
    if (empty) return
    if (side <= 64) {
      placeholder ??= loadImage(
        nativeIcon("https://no-icon.invalid/")!,
        new AbortController().signal
      ).then((image) =>
        image ? sample(image, Math.min(image.naturalWidth, 128)) : undefined
      )
      const missing = await placeholder
      if (
        missing?.length === data.length &&
        data.every((v, i) => v === missing[i])
      )
        return
    }
    if (pixels === side) return { src, pixels, color }
    // Recover the original pixel grid once. Never resample the browser's enlarged copy.
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = pixels
    const context = canvas.getContext("2d")
    if (!context) return
    context.imageSmoothingEnabled = false
    context.drawImage(img, 0, 0, pixels, pixels)
    return { src: canvas.toDataURL(), pixels, color }
  } catch {
    return { src, pixels: Math.min(side, 24) }
  }
}

// Keep a short-lived per-tab result, including missing icons. Returning to a
// folder should not decode and sample every Chrome favicon all over again.
const nativeCache = new Map<
  string,
  { icon: IconSource | null; expires: number }
>()

// undefined = lookup pending, null = all permitted sources were exhausted.
export function initialIcon(url: string, online: boolean) {
  const hit = nativeCache.get(url)
  if (hit && hit.expires > performance.now())
    return hit.icon ?? (online ? undefined : null)
  if (!globalThis.chrome?.runtime?.id && !online) return null
  return undefined
}

async function cachedNative(url: string, signal: AbortSignal) {
  const local = nativeIcon(url)
  if (!local) return
  const hit = nativeCache.get(url)
  if (hit && hit.expires > performance.now()) return hit.icon ?? undefined
  const icon = await readNative(local, signal)
  if (!signal.aborted) {
    if (nativeCache.size >= 256)
      nativeCache.delete(nativeCache.keys().next().value!)
    nativeCache.set(url, {
      icon: icon ?? null,
      expires: performance.now() + (icon ? 300000 : 10000),
    })
  }
  return icon
}

export async function resolveIcon(
  url: string,
  online: boolean,
  signal: AbortSignal,
  onIcon: (icon: IconSource) => void
) {
  let best = await cachedNative(url, signal)
  if (signal.aborted) return
  if (best) onIcon(best)
  if (!online || (best && best.pixels >= 96)) return
  const origin = new URL(url)
  if (!["https:", "http:"].includes(origin.protocol)) return
  for (const path of [
    "/apple-touch-icon.png",
    "/favicon.svg",
    "/favicon.ico",
  ]) {
    if (signal.aborted) return
    const img = await loadImage(origin.origin + path, signal)
    if (!img || signal.aborted) continue
    const pixels = Math.min(img.naturalWidth, img.naturalHeight)
    if (pixels < 12 || pixels <= (best?.pixels || 0)) continue
    best = { src: img.src, pixels, color: best?.color }
    onIcon(best)
    if (pixels >= 96) return
  }
}
