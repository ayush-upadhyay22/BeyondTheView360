import {
  ALLOWED_UPLOAD_TYPES,
  UPLOAD_CHUNK_BYTES,
  normalizeUploadContentType,
  validatePanoramaDimensions,
  type AllowedUploadType,
  type PresignUploadResponse,
  type SceneDTO,
} from '@btv/shared';
import { ApiError, del, post } from './api';

export type AllowedType = AllowedUploadType;

export function isAllowedType(type: string, filename?: string): type is AllowedType {
  return normalizeUploadContentType(type, filename) !== null;
}

export function contentTypeForUpload(file: File): AllowedType | null {
  return normalizeUploadContentType(file.type, file.name);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

type ImageSize = { width: number; height: number };

/** Pixel size from the first bytes of a JPEG/PNG/WebP file, without decoding the image. */
export function sizeFromHeader(bytes: Uint8Array): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.length;
  // PNG: IHDR holds width/height at fixed offsets.
  if (len >= 24 && view.getUint32(0) === 0x89504e47) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  // JPEG: walk segments until a start-of-frame marker.
  if (len > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < len) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1]!;
      if (marker === 0xff) {
        i += 1;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const segment = view.getUint16(i + 2);
      const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isFrame) return { width: view.getUint16(i + 7), height: view.getUint16(i + 5) };
      i += 2 + segment;
    }
    return null;
  }
  // WebP: RIFF container with VP8 / VP8L / VP8X chunk.
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (len >= 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const kind = tag(12);
    if (kind === 'VP8X') {
      const w = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const h = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return { width: w, height: h };
    }
    if (kind === 'VP8L') {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8 ') {
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
  }
  return null;
}

/**
 * Reads the pixel size from the file header. Never decodes the image: an 8192×8192 JPEG is
 * ~270 MB as a bitmap and makes some browsers fail, which wrongly blocked valid uploads.
 */
async function readImageSize(file: File): Promise<ImageSize | null> {
  try {
    const head = new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer());
    return sizeFromHeader(head);
  } catch {
    return null;
  }
}

/** Client-side pre-checks; the worker re-validates everything from the actual bytes. */
export async function precheckFile(file: File, maxBytes: number): Promise<string | null> {
  if (!contentTypeForUpload(file)) return 'Only JPEG, PNG or WebP images are supported.';
  if (file.size > maxBytes) {
    return `File is ${formatBytes(file.size)}; the limit is ${formatBytes(maxBytes)}.`;
  }
  const size = await readImageSize(file);
  if (!size) return null; // unknown layout: let the server validate the real bytes
  try {
    validatePanoramaDimensions(size);
  } catch (err) {
    return err instanceof Error ? err.message : 'This image is not a valid panorama.';
  }
  return null;
}

function isApiStorageUrl(url: string): boolean {
  return url.includes('/storage/upload');
}

class StorageUploadError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'StorageUploadError';
  }
}

function errorFromXhr(xhr: XMLHttpRequest): StorageUploadError {
  try {
    const data = JSON.parse(xhr.responseText) as {
      error?: { code?: string; message?: string };
    };
    if (data.error?.code === 'upload_restart') {
      return new StorageUploadError(
        data.error.message ?? 'The upload session expired.',
        'upload_restart',
        xhr.status,
      );
    }
    if (data.error?.message) {
      return new StorageUploadError(data.error.message, data.error.code, xhr.status);
    }
  } catch {
    /* ignore non-JSON */
  }
  if (xhr.status === 413) {
    return new StorageUploadError(
      'The server or a proxy in front of it rejected the upload as too large (HTTP 413).',
      'file_too_large',
      413,
    );
  }
  if (xhr.status === 0) {
    return new StorageUploadError(
      'The upload timed out. Try a 4K export or a stronger connection.',
      'timeout',
    );
  }
  return new StorageUploadError(
    `Storage rejected the upload (HTTP ${xhr.status}).`,
    undefined,
    xhr.status,
  );
}

function postForm(
  url: string,
  form: FormData,
  onProgress: (fraction: number) => void,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(errorFromXhr(xhr));
    xhr.onerror = () =>
      reject(new StorageUploadError('Upload failed. Check your connection and try again.'));
    xhr.ontimeout = () =>
      reject(
        new StorageUploadError('The upload timed out. Try a 4K export or a stronger connection.'),
      );
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    xhr.send(form);
  });
}

function buildForm(
  fields: Record<string, string>,
  file: Blob,
  extra: Record<string, string> = {},
  filename = 'upload.bin',
): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  // Pass an explicit filename so multer/originalname is not "blob" on sliced chunks.
  const named =
    file instanceof File
      ? file
      : new File([file], filename, {
          type: fields['Content-Type'] || file.type || 'application/octet-stream',
        });
  form.append('file', named, named.name);
  return form;
}

async function postChunked(
  upload: PresignUploadResponse['upload'],
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  filename = 'upload.bin',
): Promise<void> {
  const total = Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_BYTES));
  let restart = 0;
  for (let i = 0; i < total;) {
    const start = i * UPLOAD_CHUNK_BYTES;
    const part = file.slice(start, Math.min(file.size, start + UPLOAD_CHUNK_BYTES));
    const form = buildForm(
      upload.fields,
      part,
      {
        chunkIndex: String(i),
        chunkTotal: String(total),
        size: String(file.size),
      },
      filename,
    );
    try {
      await postForm(upload.url, form, (frac) => onProgress((i + frac) / total), signal, 90_000);
      i += 1;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof StorageUploadError && err.code === 'upload_restart') {
        restart += 1;
        if (restart > 2) throw err;
        i = 0;
        continue;
      }
      const retryable =
        err instanceof StorageUploadError &&
        (err.status === 0 || err.status >= 500 || err.code === 'timeout');
      if (retryable && restart < 3) {
        restart += 1;
        await new Promise((r) => setTimeout(r, 800 * restart));
        continue;
      }
      throw err;
    }
  }
}

export async function postToStorage(
  upload: PresignUploadResponse['upload'],
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const filename = file instanceof File && file.name ? file.name : 'upload.bin';
  if (isApiStorageUrl(upload.url) && file.size > UPLOAD_CHUNK_BYTES) {
    await postChunked(upload, file, onProgress, signal, filename);
    return;
  }
  await postForm(
    upload.url,
    buildForm(upload.fields, file, { size: String(file.size) }, filename),
    onProgress,
    signal,
    5 * 60_000,
  );
}

export function presignUpload(tourId: string, file: File): Promise<PresignUploadResponse> {
  const contentType = contentTypeForUpload(file);
  if (!contentType) {
    return Promise.reject(new Error('Only JPEG, PNG or WebP images are supported.'));
  }
  return post<PresignUploadResponse>('/scenes/presign', {
    tourId,
    filename: file.name,
    contentType,
    size: file.size,
  });
}

/**
 * presign → direct browser-to-storage POST → complete (queues processing).
 * Pass `presigned` to reuse a presign issued earlier (the uploader presigns in drop order so
 * scene positions match the order files were added).
 */
export async function uploadPanorama(
  tourId: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  presigned?: Promise<PresignUploadResponse>,
): Promise<SceneDTO> {
  const { scene, upload } = await (presigned ?? presignUpload(tourId, file));
  try {
    await postToStorage(upload, file, (p) => onProgress(Math.min(0.97, p * 0.97)), signal);
    onProgress(0.98);
  } catch (err) {
    // The scene was already reserved and linked into the walk-through: remove it and reconnect
    // its neighbours so a cancelled upload doesn't leave a gap.
    await del(`/scenes/${scene.id}?relink=1`).catch(() => undefined);
    throw err;
  }
  try {
    const done = (await post<{ scene: SceneDTO }>(`/scenes/${scene.id}/complete`)).scene;
    onProgress(1);
    return done;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'upload_missing') {
      throw new Error('The upload did not reach storage. Please try again.');
    }
    throw err;
  }
}
