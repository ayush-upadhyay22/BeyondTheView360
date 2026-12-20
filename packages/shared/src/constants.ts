export const TOUR_VISIBILITIES = ['private', 'unlisted', 'public'] as const;
export type TourVisibility = (typeof TOUR_VISIBILITIES)[number];

export const SCENE_STATUSES = ['pending', 'queued', 'processing', 'ready', 'failed'] as const;
export type SceneStatus = (typeof SCENE_STATUSES)[number];

/**
 * - next / back: the walk-through chain (floor arrows, created automatically in upload order)
 * - link: a custom jump to any scene (labelled pill)
 * - info: a point of interest with title, text and optional image
 */
export const HOTSPOT_KINDS = ['next', 'back', 'link', 'info'] as const;
export type HotspotKind = (typeof HOTSPOT_KINDS)[number];
export const NAVIGATION_KINDS: readonly HotspotKind[] = ['next', 'back', 'link'];
export const isNavigationKind = (kind: HotspotKind) => kind !== 'info';

/** Auto-created chain arrows sit on the floor: -0.3 rad below the horizon. */
export const CHAIN_ARROW_PITCH = -17.19;
/** "next" points straight ahead (yaw 0); "back" points behind the visitor. */
export const NEXT_ARROW_YAW = 0;
export const BACK_ARROW_YAW = 180;

export const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/**
 * Browser → API database storage: keep each request small so free hosts do not time out and so
 * it fits under reverse proxies that cap request bodies at 1 MB (the nginx default).
 */
export const UPLOAD_CHUNK_BYTES = 512 * 1024;
export type AllowedUploadType = (typeof ALLOWED_UPLOAD_TYPES)[number];

/**
 * Map browser/OS MIME quirks to a canonical allowed type.
 * Some environments report `.jpg` as `image/jpg` or leave `File.type` empty.
 */
export function normalizeUploadContentType(
  type: string | undefined | null,
  filename?: string,
): AllowedUploadType | null {
  const raw = (type ?? '').trim().toLowerCase();
  const mapped =
    raw === 'image/jpg' || raw === 'image/pjpeg'
      ? 'image/jpeg'
      : raw === 'image/x-png'
        ? 'image/png'
        : raw;

  if ((ALLOWED_UPLOAD_TYPES as readonly string[]).includes(mapped)) {
    return mapped as AllowedUploadType;
  }

  const ext = filename?.includes('.')
    ? filename.slice(filename.lastIndexOf('.')).toLowerCase()
    : '';
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.jpe') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return null;
}

/** Widths (px) of the WebP variants the worker produces, smallest first. */
export const VARIANT_WIDTHS = [1024, 2048, 4096, 8192] as const;
export const THUMBNAIL_WIDTH = 320;
export const MIN_PANORAMA_WIDTH = 2048;
/** Icons and truncated files below this on either side are rejected. */
export const MIN_SOURCE_SIDE = 32;
/** Must be at least as wide as it is tall (portraits are rejected). */
export const MIN_ASPECT_RATIO = 1;
/** Long phone pans (often 10–20:1) are accepted and letterboxed to 2:1. */
export const MAX_ASPECT_RATIO = 24;
/** Sphere mapping is always a 2:1 equirectangular canvas. */
export const TARGET_ASPECT_RATIO = 2;

export const MAX_HOTSPOTS_PER_SCENE = 50;

/** Floor plans are re-encoded to WebP in the browser before upload. */
export const FLOOR_PLAN_CONTENT_TYPE = 'image/webp';
export const FLOOR_PLAN_MAX_BYTES = 5 * 1024 * 1024;
export const FLOOR_PLAN_MAX_SIDE = 4096;

/** Header that every state-changing request must carry (CSRF defence, see docs/DECISIONS.md). */
export const CSRF_HEADER = 'x-btv-csrf';
export const CSRF_HEADER_VALUE = '1';

export const DEFAULT_FOV = 75;
export const MIN_FOV = 30;
export const MAX_FOV = 100;

/** Roles: `admin` can open the admin dashboard (granted with `npm run admin:grant`). */
export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Stored subscription state. What the user actually gets is the *effective* status, which also
 * looks at the dates (see `effectiveStatus` in subscription.ts): a trial or paid period that
 * has run out counts as `expired` without anything having to flip the column.
 */
export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'expired', 'suspended'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Capabilities a plan can switch on or off. Numeric limits live in `PlanLimits`. */
export const PLAN_FEATURES = ['floorPlan', 'embedding', 'analytics', 'autoLinking'] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];

export const PLAN_FEATURE_LABELS: Record<PlanFeature, { label: string; description: string }> = {
  floorPlan: {
    label: 'Floor plans',
    description: 'Upload a floor plan, pin scenes on it and show the mini-map.',
  },
  embedding: {
    label: 'Embedding',
    description: 'Embed tours on other websites with an iframe.',
  },
  analytics: { label: 'View analytics', description: 'Daily view charts for each tour.' },
  autoLinking: {
    label: 'Auto-linking',
    description: 'Link all scenes in order and link nearby scenes from the floor plan.',
  },
};

/** Prepaid periods (in months) a plan can be bought for. Prices per term are set on the plan. */
export const BILLING_TERMS = [1, 3, 12] as const;
export type BillingTerm = (typeof BILLING_TERMS)[number];

/** Plan every new account starts on, for TRIAL_DAYS days. */
export const TRIAL_PLAN_KEY = 'trial';
export const DEFAULT_TRIAL_DAYS = 7;

/** Months a new tour (project) stays editable when its plan does not say otherwise. */
export const DEFAULT_PROJECT_EDITABLE_MONTHS = 2;

/** Problems the monthly usage check can raise for an admin to look at. */
export const ADMIN_ISSUE_TYPES = [
  'projects_over_limit',
  'frames_over_limit',
  'project_over_frame_limit',
] as const;
export type AdminIssueType = (typeof ADMIN_ISSUE_TYPES)[number];

export const ADMIN_ISSUE_STATUSES = ['open', 'resolved'] as const;
export type AdminIssueStatus = (typeof ADMIN_ISSUE_STATUSES)[number];

export const MIN_UPLOAD_BYTES = 1024 * 1024;
/** Hard ceiling of the upload pipeline (multer + nginx), whatever a plan says. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
