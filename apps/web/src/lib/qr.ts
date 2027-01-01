import QRCode from 'qrcode';

/** Side of the downloaded image in pixels; large enough to print or scan from a screen. */
export const QR_DOWNLOAD_SIZE = 1024;

const PREVIEW_SIZE = 320;
const memory = new Map<string, string>();

function cacheKey(text: string, size: number): string {
  return `${size}:${text}`;
}

function storageKey(key: string): string {
  return `btv:qr:${key}`;
}

/** Return a previously generated PNG data URL, if this browser already made one. */
export function cachedQrPng(text: string, size = PREVIEW_SIZE): string | null {
  const key = cacheKey(text, size);
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const stored = localStorage.getItem(storageKey(key)) ?? sessionStorage.getItem(storageKey(key));
    if (stored) {
      memory.set(key, stored);
      return stored;
    }
  } catch {
    // Private mode can block storage; memory cache still helps for this visit.
  }
  return null;
}

function rememberQr(text: string, size: number, dataUrl: string): void {
  const key = cacheKey(text, size);
  memory.set(key, dataUrl);
  try {
    localStorage.setItem(storageKey(key), dataUrl);
  } catch {
    try {
      sessionStorage.setItem(storageKey(key), dataUrl);
    } catch {
      // Ignore quota / private-mode failures; the in-memory cache is enough for this page.
    }
  }
}

/** Drop a cached code so the next request draws a fresh one. */
export function forgetQr(text: string, size = PREVIEW_SIZE): void {
  const key = cacheKey(text, size);
  memory.delete(key);
  try {
    localStorage.removeItem(storageKey(key));
    sessionStorage.removeItem(storageKey(key));
  } catch {
    // Ignore storage failures.
  }
}

/** "Riverside loft, 2nd floor" -> "riverside-loft-2nd-floor-qr.jpg" */
export function qrFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'tour'}-qr.jpg`;
}

/** PNG data URL of the QR code; reused after the first successful draw. */
export async function qrPngDataUrl(
  text: string,
  size = PREVIEW_SIZE,
  fresh = false,
): Promise<string> {
  if (!fresh) {
    const hit = cachedQrPng(text, size);
    if (hit) return hit;
  } else {
    forgetQr(text, size);
  }
  const data = await QRCode.toDataURL(text, { width: size, margin: 2, errorCorrectionLevel: 'M' });
  rememberQr(text, size, data);
  return data;
}

async function canvasJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not create the QR image.'))),
      'image/jpeg',
      0.95,
    ),
  );
}

/**
 * JPEG file of the QR code. JPEG has no transparency, so the code is drawn on white, and the
 * quality is high so compression artefacts never blur the module edges.
 */
export async function qrJpegBlob(text: string, size = QR_DOWNLOAD_SIZE): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  await QRCode.toCanvas(canvas, text, { width: size, margin: 2, errorCorrectionLevel: 'M' });
  return canvasJpeg(canvas);
}

/** Starts a browser download of the blob under the given name. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
