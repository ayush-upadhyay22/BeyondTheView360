import sharp from 'sharp';
import {
  equirectCanvasSize,
  isStackedStereo,
  THUMBNAIL_WIDTH,
  variantWidthsFor,
} from '@btv/shared';
import { PermanentError } from '../errors.js';
import { assertPanoramaDimensions, detectImageType, orientedDimensions } from './validate.js';

export interface ProcessedPanorama {
  width: number;
  height: number;
  variants: { width: number; data: Buffer }[];
  thumbnail: Buffer;
  placeholder: Buffer;
  /** `data:image/webp;base64,…` of the placeholder, stored on the scene row. */
  placeholderDataUrl: string;
}

export interface PipelineOptions {
  /** Sharp decode bomb-guard (width × height). Oversized panoramas are downsampled, not rejected. */
  maxInputPixels: number;
  /** Cap the 2:1 output canvas (4096 on small hosts) so a 1 MB 6K JPEG still processes. */
  maxOutputWidth?: number;
  /** Called with 0–100 as work progresses. */
  onProgress?: (percent: number) => Promise<void> | void;
}

/** Allow reading 8K panoramas even when the host caps *output* below that. */
const DECODE_PIXELS = 67_108_864;

const SHARP_FORMATS: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Validates an uploaded original and renders everything the viewer needs.
 * Output never carries metadata: sharp drops EXIF/GPS/XMP unless `withMetadata` is used,
 * and `.rotate()` bakes the EXIF orientation into the pixels first.
 *
 * EXTENSION POINT (AI enhancement): an optional enhance/denoise/auto-level step would run on the
 * validated, oriented image before variants are rendered, as its own retryable job stage.
 */
export async function processPanorama(
  original: Buffer,
  opts: PipelineOptions,
): Promise<ProcessedPanorama> {
  const report = async (p: number) => opts.onProgress?.(Math.round(p));

  const type = detectImageType(original);
  if (!type) {
    throw new PermanentError('Unsupported file. Please upload a JPEG, PNG or WebP image.');
  }

  const decodeLimit = Math.max(opts.maxInputPixels, DECODE_PIXELS);
  const decoder = () =>
    sharp(original, {
      limitInputPixels: decodeLimit,
      failOn: 'error',
      sequentialRead: true,
    });

  let meta: sharp.Metadata;
  try {
    meta = await decoder().metadata();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/pixel limit/i.test(msg)) {
      throw new PermanentError('This image is too large to process. Please use a smaller file.');
    }
    throw new PermanentError('We could not read this image. The file may be corrupted.');
  }
  if (meta.format !== SHARP_FORMATS[type]) {
    throw new PermanentError('The file contents do not match a JPEG, PNG or WebP image.');
  }
  const { width, height } = orientedDimensions(meta);
  assertPanoramaDimensions({ width, height });
  // Over/under stereo 360 (square, two 2:1 frames stacked): keep only the left-eye half.
  const stereo = isStackedStereo({ width, height });
  const canvas = stereo
    ? equirectCanvasSize(width, Math.floor(height / 2), opts.maxOutputWidth)
    : equirectCanvasSize(width, height, opts.maxOutputWidth);
  await report(15);

  // rotate() disables JPEG shrink-on-load, which OOMs 8K files on 512 MB hosts.
  // Only bake EXIF orientation when the file actually has one.
  const needsRotate = (meta.orientation ?? 1) !== 1;
  const input = () => (needsRotate ? decoder().rotate() : decoder());

  /** Letterbox onto 2:1 so a 4:1 phone pan or a 4:3 export is not stretched on the sphere. */
  const toEquirect = (w: number, h: number) =>
    stereo
      ? // Resize the whole stack first (keeps JPEG shrink-on-load), then cut the top eye out.
        input()
          .resize({
            width: w,
            height: h * 2,
            fit: 'fill',
            kernel: 'lanczos3',
            fastShrinkOnLoad: true,
          })
          .extract({ left: 0, top: 0, width: w, height: h })
      : input().resize({
          width: w,
          height: h,
          fit: 'contain',
          background: { r: 11, g: 18, b: 32 },
          kernel: 'lanczos3',
          fastShrinkOnLoad: true,
        });

  const widths = variantWidthsFor(canvas.width);
  const variants: ProcessedPanorama['variants'] = [];
  try {
    for (const [i, w] of widths.entries()) {
      // effort 5 is heavy on 1 GB free-tier hosts; allow override via SHARP_WEBP_EFFORT.
      const effort = Math.min(6, Math.max(0, Number(process.env.SHARP_WEBP_EFFORT ?? 3)));
      const data = await toEquirect(w, w / 2)
        .webp({
          quality: w >= 4096 ? 90 : 88,
          effort: Number.isFinite(effort) ? effort : 3,
          smartSubsample: false,
          preset: 'photo',
        })
        .toBuffer();
      variants.push({ width: w, data });
      await report(15 + ((i + 1) / widths.length) * 70);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }

    const thumbnail = await toEquirect(THUMBNAIL_WIDTH, THUMBNAIL_WIDTH / 2)
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
    const placeholder = await toEquirect(48, 24).blur(1.2).webp({ quality: 40 }).toBuffer();
    await report(95);

    return {
      width: canvas.width,
      height: canvas.height,
      variants,
      thumbnail,
      placeholder,
      placeholderDataUrl: `data:image/webp;base64,${placeholder.toString('base64')}`,
    };
  } catch (err) {
    if (err instanceof PermanentError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/out of memory|ENOMEM/i.test(msg)) throw err; // resource problem: worth retrying
    // libvips decode errors mean a truncated/corrupt file — retrying will not help.
    if (
      /corrupt|premature|truncat|unsupported|bad|invalid|read error|load|decode|vips/i.test(msg)
    ) {
      throw new PermanentError(
        'The image appears to be damaged or incomplete. Please re-upload it.',
      );
    }
    throw err;
  }
}
