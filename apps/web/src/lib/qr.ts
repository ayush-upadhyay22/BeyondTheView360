import QRCode from 'qrcode';

/** Side of the downloaded image in pixels; large enough to print or scan from a screen. */
export const QR_DOWNLOAD_SIZE = 1024;

/** "Riverside loft, 2nd floor" -> "riverside-loft-2nd-floor-qr.jpg" */
export function qrFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'tour'}-qr.jpg`;
}

/** PNG data URL of the QR code; used for the on-screen preview. */
export function qrPngDataUrl(text: string, size = 320): Promise<string> {
  return QRCode.toDataURL(text, { width: size, margin: 2, errorCorrectionLevel: 'M' });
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
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not create the QR image.'))),
      'image/jpeg',
      0.95,
    ),
  );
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
