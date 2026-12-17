import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { PermanentError } from '../../src/errors.js';
import { processPanorama } from '../../src/image/pipeline.js';
import {
  detectImageType,
  orientedDimensions,
  validatePanoramaDimensions,
} from '../../src/image/validate.js';
import { isFinalAttempt } from '../../src/processor.js';

const MAX_PIXELS = 268_435_456;

function solid(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 40, g: 120, b: 200 } },
  });
}

describe('detectImageType (magic bytes)', () => {
  it('recognises JPEG, PNG and WebP', async () => {
    const img = solid(16, 8);
    expect(detectImageType(await img.clone().jpeg().toBuffer())).toBe('image/jpeg');
    expect(detectImageType(await img.clone().png().toBuffer())).toBe('image/png');
    expect(detectImageType(await img.clone().webp().toBuffer())).toBe('image/webp');
  });

  it('rejects other content regardless of file name', async () => {
    expect(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a......'))).toBeNull();
    expect(detectImageType(await solid(16, 8).gif().toBuffer())).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('validatePanoramaDimensions', () => {
  it('accepts 2:1 images, other landscapes, and small photos that will be upscaled', () => {
    expect(() => validatePanoramaDimensions({ width: 2048, height: 1024 })).not.toThrow();
    expect(() => validatePanoramaDimensions({ width: 4000, height: 1000 })).not.toThrow(); // 4:1
    expect(() => validatePanoramaDimensions({ width: 4000, height: 3000 })).not.toThrow(); // 4:3
    expect(() => validatePanoramaDimensions({ width: 615, height: 325 })).not.toThrow();
  });

  it('rejects portraits, thumbnails and extreme strips', () => {
    expect(() => validatePanoramaDimensions({ width: 2000, height: 3000 })).toThrow(/portrait/);
    expect(() => validatePanoramaDimensions({ width: 16, height: 8 })).toThrow(/too small/);
    expect(() => validatePanoramaDimensions({ width: 30000, height: 1000 })).toThrow(
      /extremely wide/,
    );
  });

  it('swaps dimensions for rotated EXIF orientations', () => {
    expect(orientedDimensions({ width: 1000, height: 2000, orientation: 6 })).toEqual({
      width: 2000,
      height: 1000,
    });
    expect(orientedDimensions({ width: 2000, height: 1000, orientation: 1 })).toEqual({
      width: 2000,
      height: 1000,
    });
  });
});

describe('processPanorama', () => {
  it('creates only variants <= original width, a thumbnail and a placeholder', async () => {
    const input = await solid(4096, 2048).jpeg({ quality: 80 }).toBuffer();
    const progress: number[] = [];
    const out = await processPanorama(input, {
      maxInputPixels: MAX_PIXELS,
      onProgress: (p) => {
        progress.push(p);
      },
    });

    expect(out.width).toBe(4096);
    expect(out.height).toBe(2048);
    expect(out.variants.map((v) => v.width)).toEqual([1024, 2048, 4096]);
    for (const v of out.variants) {
      const m = await sharp(v.data).metadata();
      expect(m.format).toBe('webp');
      expect(m.width).toBe(v.width);
      expect(m.height).toBe(v.width / 2);
    }
    const thumb = await sharp(out.thumbnail).metadata();
    expect([thumb.format, thumb.width, thumb.height]).toEqual(['jpeg', 320, 160]);
    expect(out.placeholderDataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(out.placeholder.length).toBeLessThan(2000);
    expect(progress.at(-1)).toBe(95);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
  }, 30_000);

  it('strips EXIF and GPS metadata from every output', async () => {
    const input = await solid(2048, 1024)
      .withExif({
        IFD0: { Make: 'TestCam', Model: 'Secret Model' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const out = await processPanorama(input, { maxInputPixels: MAX_PIXELS });
    for (const buf of [...out.variants.map((v) => v.data), out.thumbnail, out.placeholder]) {
      const m = await sharp(buf).metadata();
      expect(m.exif).toBeUndefined();
      expect(m.xmp).toBeUndefined();
      expect(buf.includes(Buffer.from('Secret Model'))).toBe(false);
    }
  }, 30_000);

  it('upscales a small landscape onto a 2048-wide canvas', async () => {
    const input = await solid(615, 325).jpeg().toBuffer();
    const out = await processPanorama(input, { maxInputPixels: MAX_PIXELS });
    expect(out.width).toBe(2048);
    expect(out.height).toBe(1024);
    const meta = await sharp(out.variants.at(-1)!.data).metadata();
    expect(meta.width).toBe(2048);
    expect(meta.height).toBe(1024);
  }, 30_000);

  it('letterboxes a 4:1 strip onto a 2:1 canvas instead of rejecting it', async () => {
    const input = await solid(4000, 1000).jpeg().toBuffer();
    const out = await processPanorama(input, { maxInputPixels: MAX_PIXELS });
    expect(out.width).toBe(4000);
    expect(out.height).toBe(2000);
    expect(out.variants.map((v) => v.width)).toEqual([1024, 2048, 4000]);
    const meta = await sharp(out.variants.at(-1)!.data).metadata();
    expect(meta.width).toBe(4000);
    expect(meta.height).toBe(2000);
  }, 30_000);

  it('fails permanently for a portrait photo', async () => {
    const input = await solid(2000, 3000).jpeg().toBuffer();
    await expect(processPanorama(input, { maxInputPixels: MAX_PIXELS })).rejects.toThrow(
      /portrait/,
    );
  });

  it('fails permanently for non-images and truncated files', async () => {
    await expect(
      processPanorama(Buffer.from('definitely not an image'), { maxInputPixels: MAX_PIXELS }),
    ).rejects.toThrow(/JPEG, PNG or WebP/);

    const full = await solid(2048, 1024).png().toBuffer();
    const truncated = full.subarray(0, Math.floor(full.length / 3));
    await expect(processPanorama(truncated, { maxInputPixels: MAX_PIXELS })).rejects.toBeInstanceOf(
      PermanentError,
    );
  });

  it('downsamples a 6K panorama onto a 4096 canvas instead of rejecting it', async () => {
    const input = await solid(6080, 3040).jpeg({ quality: 40 }).toBuffer();
    const out = await processPanorama(input, {
      maxInputPixels: 16_777_216,
      maxOutputWidth: 4096,
    });
    expect(out.width).toBe(4096);
    expect(out.height).toBe(2048);
    expect(out.variants.map((v) => v.width)).toEqual([1024, 2048, 4096]);
  }, 30_000);

  it('uses only the top (left-eye) half of an over/under stereo square', async () => {
    const top = await solid(2048, 1024).raw().toBuffer(); // blue-ish left eye
    const bottom = await sharp({
      create: { width: 2048, height: 1024, channels: 3, background: { r: 220, g: 30, b: 30 } },
    })
      .raw()
      .toBuffer();
    const stack = await sharp(Buffer.concat([top, bottom]), {
      raw: { width: 2048, height: 2048, channels: 3 },
    })
      .jpeg({ quality: 95 })
      .toBuffer();

    const out = await processPanorama(stack, { maxInputPixels: MAX_PIXELS, maxOutputWidth: 4096 });
    expect(out.width).toBe(2048);
    expect(out.height).toBe(1024);
    const { data, info } = await sharp(out.variants.at(-1)!.data)
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.height).toBe(1024);
    // Every sampled row is the left-eye colour; no red from the right eye and no letterbox bars.
    for (const row of [0, 512, 1023]) {
      const i = (row * info.width + 1000) * info.channels;
      expect(data[i + 2]!).toBeGreaterThan(150);
      expect(data[i]!).toBeLessThan(100);
    }
  }, 30_000);
});

describe('isFinalAttempt', () => {
  it('detects the last of N attempts', () => {
    expect(isFinalAttempt({ attemptsMade: 0, opts: { attempts: 3 } })).toBe(false);
    expect(isFinalAttempt({ attemptsMade: 1, opts: { attempts: 3 } })).toBe(false);
    expect(isFinalAttempt({ attemptsMade: 2, opts: { attempts: 3 } })).toBe(true);
    expect(isFinalAttempt({ attemptsMade: 0, opts: {} })).toBe(true);
  });
});
