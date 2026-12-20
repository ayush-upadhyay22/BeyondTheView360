import { z } from 'zod';
import {
  ADMIN_ISSUE_STATUSES,
  ALLOWED_UPLOAD_TYPES,
  BILLING_TERMS,
  type BillingTerm,
  MAX_FOV,
  MAX_UPLOAD_BYTES,
  MIN_FOV,
  MIN_UPLOAD_BYTES,
  PLAN_FEATURES,
  SUBSCRIPTION_STATUSES,
  TOUR_VISIBILITIES,
  USER_ROLES,
  normalizeUploadContentType,
} from './constants.js';

const uuid = z.string().uuid();
const yaw = z.number().finite().min(-180).max(180);
const pitch = z.number().finite().min(-90).max(90);

export const httpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => /^https?:\/\//i.test(value), 'Only http(s) URLs are allowed');

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(200, 'Password is too long');

export const signupSchema = z.object({ email: emailSchema, password: passwordSchema }).strict();
export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(200) })
  .strict();

export const viewSchema = z
  .object({ yaw, pitch, fov: z.number().finite().min(MIN_FOV).max(MAX_FOV) })
  .strict();
export type View = z.infer<typeof viewSchema>;

export const createTourSchema = z.object({ title: z.string().trim().min(1).max(120) }).strict();

export const updateTourSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000),
    visibility: z.enum(TOUR_VISIBILITIES),
    startSceneId: uuid.nullable(),
    startView: viewSchema.nullable(),
  })
  .partial()
  .strict();

export const presignUploadSchema = z
  .object({
    tourId: uuid,
    filename: z.string().trim().min(1).max(255),
    contentType: z.string().trim().min(1),
    size: z.number().int().positive(),
  })
  .strict()
  .transform((input, ctx) => {
    const contentType = normalizeUploadContentType(input.contentType, input.filename);
    if (!contentType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only JPEG, PNG or WebP images are supported.',
        path: ['contentType'],
      });
      return z.NEVER;
    }
    return { ...input, contentType };
  });

/** Floor-plan pin, as a fraction of the plan's width/height. */
const mapCoord = z.number().finite().min(0).max(1);

export const updateSceneSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    startView: viewSchema.nullable(),
    northOffset: yaw,
    mapX: mapCoord.nullable(),
    mapY: mapCoord.nullable(),
  })
  .partial()
  .strict()
  .refine((v) => (v.mapX === undefined) === (v.mapY === undefined), {
    message: 'mapX and mapY must be set together',
  });

export const reorderScenesSchema = z.object({ sceneIds: z.array(uuid).min(1).max(1000) }).strict();

/** `missing` only adds absent next/back arrows; `rebuild` also removes ones that break the order. */
export const linkInOrderSchema = z
  .object({ mode: z.enum(['missing', 'rebuild']).default('missing') })
  .strict();

export const deleteSceneQuerySchema = z
  .object({ relink: z.enum(['0', '1']).optional() })
  .passthrough();

const navigationHotspotSchema = <K extends 'next' | 'back' | 'link'>(kind: K) =>
  z
    .object({
      kind: z.literal(kind),
      yaw,
      pitch,
      targetSceneId: uuid,
      title: z.string().trim().max(120).default(''),
    })
    .strict();

const infoHotspotSchema = z
  .object({
    kind: z.literal('info'),
    yaw,
    pitch,
    title: z.string().trim().min(1).max(120),
    text: z.string().trim().max(2000).default(''),
    imageUrl: httpUrlSchema.nullable().default(null),
  })
  .strict();

const hotspotUnion = z.discriminatedUnion('kind', [
  navigationHotspotSchema('next'),
  navigationHotspotSchema('back'),
  navigationHotspotSchema('link'),
  infoHotspotSchema,
]);

/** Older clients sent `type` instead of `kind`; a missing kind means "link". */
function withLegacyKind(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const { type, ...rest } = input as Record<string, unknown>;
  if (rest.kind !== undefined) return type === undefined ? input : rest;
  return { ...rest, kind: type ?? 'link' };
}

export const createHotspotSchema = z.preprocess(withLegacyKind, hotspotUnion);

export const floorPlanPresignSchema = z
  .object({
    contentType: z.literal('image/webp'),
    size: z.number().int().positive(),
  })
  .strict();

export const floorPlanCompleteSchema = z
  .object({
    key: z.string().regex(/^processed\/plans\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{8,32}\.webp$/),
    width: z.number().int().min(16).max(10_000),
    height: z.number().int().min(16).max(10_000),
  })
  .strict();

export const autoLinkNearbySchema = z
  .object({ neighbors: z.number().int().min(1).max(4).default(2) })
  .strict();

export const updateHotspotSchema = z
  .object({
    yaw,
    pitch,
    title: z.string().trim().max(120),
    text: z.string().trim().max(2000),
    imageUrl: httpUrlSchema.nullable(),
    targetSceneId: uuid,
  })
  .partial()
  .strict();

export const uuidParamSchema = z.object({ id: uuid });
export const shareIdParamSchema = z.object({ shareId: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/) });

// ---- Plans, subscriptions and the admin dashboard ----

export const planKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9_-]{1,31}$/,
    'Use 2–32 lowercase letters, digits, "-" or "_", starting with a letter',
  );

export const planLimitsSchema = z
  .object({
    maxTours: z.number().int().min(1).max(100_000),
    maxScenesPerTour: z.number().int().min(1).max(1_000_000),
    maxTotalScenes: z.number().int().min(1).max(1_000_000).optional(),
    maxUploadBytes: z.number().int().min(MIN_UPLOAD_BYTES).max(MAX_UPLOAD_BYTES),
    projectEditableMonths: z.number().int().min(1).max(120).optional(),
  })
  .strict();

const priceCents = z.number().int().min(1).max(100_000_00);
const termPricesSchema = z
  .object({ '3': priceCents.optional(), '12': priceCents.optional() })
  .strict()
  .default({});

const listPricesSchema = z
  .object({ '1': priceCents.optional(), '3': priceCents.optional(), '12': priceCents.optional() })
  .strict()
  .default({});

const planFieldsSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(''),
  priceMonthlyCents: z.number().int().min(0).max(100_000_00).default(0),
  termPrices: termPricesSchema,
  listPrices: listPricesSchema,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code')
    .default('USD'),
  limits: planLimitsSchema,
  features: z
    .array(z.enum(PLAN_FEATURES))
    .max(PLAN_FEATURES.length)
    .transform((list) => [...new Set(list)]),
  /** Shown on the Plans page and selectable by users. Hidden plans can still be assigned by an admin. */
  isPublic: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(1000).default(100),
});

export const createPlanSchema = planFieldsSchema.extend({ key: planKeySchema }).strict();
export const updatePlanSchema = planFieldsSchema.partial().strict();
export const planKeyParamSchema = z.object({ key: planKeySchema });

export const billingTermSchema = z
  .number()
  .int()
  .refine((m): m is BillingTerm => (BILLING_TERMS as readonly number[]).includes(m), {
    message: 'Choose 1, 3 or 12 months',
  });

export const requestPlanSchema = z
  .object({ plan: planKeySchema, months: billingTermSchema.default(1) })
  .strict();

const isoDate = z.string().datetime({ offset: true });

/** Everything an admin can change on a user. At least one field is required. */
export const adminUpdateUserSchema = z
  .object({
    plan: planKeySchema,
    status: z.enum(SUBSCRIPTION_STATUSES),
    trialEndsAt: isoDate.nullable(),
    currentPeriodEndsAt: isoDate.nullable(),
    /** Starts the trial over on the trial plan: ends N days from now (or from its end, if later). */
    extendTrialDays: z.number().int().min(1).max(365),
    /** Renews a paid plan by 1, 3 or 12 calendar months, preserving the original purchase day. */
    renewMonths: billingTermSchema,
    role: z.enum(USER_ROLES),
    /** Extra projects (tours) and frames (scenes) granted on top of the user's plan. */
    extraTours: z.number().int().min(0).max(100_000),
    extraScenes: z.number().int().min(0).max(1_000_000),
    /** Dismiss a pending plan request without granting it. */
    clearRequest: z.literal(true),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const adminUserListQuerySchema = z.object({
  query: z.string().trim().max(100).optional(),
  plan: planKeySchema.optional(),
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  requested: z.literal('1').optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['created', 'email', 'trialEnds', 'tours', 'scenes', 'storage']).default('created'),
});

/** Freeze a tour now, or reopen it for editing for N months from now. */
export const adminUpdateTourSchema = z.union([
  z.object({ freeze: z.literal(true) }).strict(),
  z.object({ unfreezeMonths: z.number().int().min(1).max(24) }).strict(),
]);

export const adminIssueListQuerySchema = z.object({
  status: z.enum([...ADMIN_ISSUE_STATUSES, 'all']).default('open'),
  userId: uuid.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const adminUpdateIssueSchema = z.object({ status: z.enum(ADMIN_ISSUE_STATUSES) }).strict();

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateTourInput = z.infer<typeof createTourSchema>;
export type UpdateTourInput = z.infer<typeof updateTourSchema>;
export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type UpdateSceneInput = z.infer<typeof updateSceneSchema>;
export type ReorderScenesInput = z.infer<typeof reorderScenesSchema>;
export type CreateHotspotInput = z.input<typeof hotspotUnion>;
export type LinkInOrderInput = z.input<typeof linkInOrderSchema>;
export type UpdateHotspotInput = z.infer<typeof updateHotspotSchema>;

export type CreatePlanInput = z.input<typeof createPlanSchema>;
export type UpdatePlanInput = z.input<typeof updatePlanSchema>;
export type AdminUpdateUserInput = z.input<typeof adminUpdateUserSchema>;
export type AdminUserListQuery = z.input<typeof adminUserListQuerySchema>;
export type AdminUpdateTourInput = z.input<typeof adminUpdateTourSchema>;
export type AdminIssueListQuery = z.input<typeof adminIssueListQuerySchema>;
