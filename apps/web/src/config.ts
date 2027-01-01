/**
 * Branding lives here so the product can be renamed in one place.
 * (index.html has a matching <title>/meta fallback for the first paint.)
 */
export const BRAND = {
  name: 'BeyondTheView360',
  shortName: 'BTV360',
  tagline: 'Step inside every space.',
  description:
    'Upload 360° photos, connect them with clickable hotspots and share immersive tours anywhere.',
  supportEmail: 'support@example.com',
} as const;

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || '/api';

/** Hosted sample tours visitors can walk before creating an account. */
export const SAMPLE_HOST =
  'http://beyondtheview360prod-env.eba-wuh5mimi.ap-south-1.elasticbeanstalk.com';

export const SAMPLE_TOURS = [
  {
    key: 'row-house',
    label: 'Row house',
    title: 'Row house',
    shareId: 'P6i9R6PG5e',
    blurb: 'A 20×50 row house, walked from the entrance through the rooms.',
    poster: '/samples/row-house.webp',
  },
  {
    key: 'villa',
    label: 'Villa',
    title: 'Villa',
    shareId: 'BKSWNS9byM',
    blurb: 'A villa with hall, dining, kitchen, master bedroom and a floor plan.',
    poster: '/samples/villa.webp',
  },
] as const;

export type SampleTour = (typeof SAMPLE_TOURS)[number];

function sampleOrigin(): string {
  if (typeof window === 'undefined') return SAMPLE_HOST;
  try {
    if (window.location.hostname === new URL(SAMPLE_HOST).hostname) return window.location.origin;
  } catch {
    // Fall through to the hosted origin.
  }
  return SAMPLE_HOST;
}

export function sampleTourHref(shareId: string): string {
  const path = `/t/${shareId}`;
  const origin = sampleOrigin();
  return origin === (typeof window !== 'undefined' ? window.location.origin : '')
    ? path
    : `${origin}${path}`;
}

function sampleEmbedPath(shareId: string, ui: boolean): string {
  const path = ui ? `/embed/${shareId}` : `/embed/${shareId}?ui=0&autoplay=1`;
  const origin = sampleOrigin();
  return origin === (typeof window !== 'undefined' ? window.location.origin : '')
    ? path
    : `${origin}${path}`;
}

/** Chrome-less autoplaying embed used as the landing hero background. */
export function sampleEmbedSrc(shareId: string): string {
  return sampleEmbedPath(shareId, false);
}

/** Full viewer embed used by the studio demo page. */
export function sampleDemoEmbedSrc(shareId: string): string {
  return sampleEmbedPath(shareId, true);
}

export function sampleTourIsExternal(shareId: string): boolean {
  return /^https?:\/\//i.test(sampleTourHref(shareId));
}
