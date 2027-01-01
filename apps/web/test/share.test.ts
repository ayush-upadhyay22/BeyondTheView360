import { describe, expect, it } from 'vitest';
import {
  SAMPLE_HOST,
  SAMPLE_TOURS,
  sampleDemoEmbedSrc,
  sampleEmbedSrc,
  sampleTourHref,
} from '../src/config';
import { qrFileName } from '../src/lib/qr';
import { embedSnippet, embedUrl, shareUrl } from '../src/lib/share';

const origin = 'https://tours.example.com';

describe('share links', () => {
  it('builds public and embed URLs from the share id', () => {
    expect(shareUrl('abc123XYZ_', origin)).toBe('https://tours.example.com/t/abc123XYZ_');
    expect(embedUrl('abc123XYZ_', origin)).toBe('https://tours.example.com/embed/abc123XYZ_');
  });

  it('escapes the tour title inside the iframe snippet', () => {
    const html = embedSnippet('abc123', `"><script>alert(1)</script>&`, origin);
    expect(html).not.toContain('<script>');
    expect(html).toContain('title="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;"');
    expect(html).toMatch(/^<iframe src="https:\/\/tours\.example\.com\/embed\/abc123"/);
    expect(html).toContain('allowfullscreen');
  });

  it('adds walk-through options as query parameters', () => {
    expect(shareUrl('abc123', origin, { autoplay: true })).toBe(
      'https://tours.example.com/t/abc123?autoplay=1',
    );
    const html = embedSnippet('abc123', 'Home', origin, { autoplay: true, ui: false });
    expect(html).toContain('src="https://tours.example.com/embed/abc123?autoplay=1&amp;ui=0"');
  });
});

describe('sample tours', () => {
  it('points at the hosted row house and villa', () => {
    expect(SAMPLE_TOURS.map((tour) => tour.shareId)).toEqual(['P6i9R6PG5e', 'BKSWNS9byM']);
    expect(sampleTourHref('P6i9R6PG5e')).toBe(`${SAMPLE_HOST}/t/P6i9R6PG5e`);
    expect(sampleEmbedSrc('BKSWNS9byM')).toBe(`${SAMPLE_HOST}/embed/BKSWNS9byM?ui=0&autoplay=1`);
    expect(sampleDemoEmbedSrc('P6i9R6PG5e')).toBe(`${SAMPLE_HOST}/embed/P6i9R6PG5e`);
  });
});

describe('QR download name', () => {
  it('turns the tour title into a safe JPEG file name', () => {
    expect(qrFileName('Riverside loft, 2nd floor')).toBe('riverside-loft-2nd-floor-qr.jpg');
    expect(qrFileName('  ../../etc/passwd  ')).toBe('etc-passwd-qr.jpg');
    expect(qrFileName('!!!')).toBe('tour-qr.jpg');
  });
});
