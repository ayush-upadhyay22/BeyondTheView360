import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import {
  ADMIN_ISSUE_STATUSES,
  ADMIN_ISSUE_TYPES,
  BILLING_TERMS,
  HOTSPOT_KINDS,
  SCENE_STATUSES,
  SUBSCRIPTION_STATUSES,
  TOUR_VISIBILITIES,
  USER_ROLES,
  type PlanFeature,
  type PlanLimits,
  type PlanListPrices,
  type PlanTermPrices,
  type View,
} from '@btv/shared';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
  toDriver(value) {
    return value;
  },
  fromDriver(value) {
    return Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
  },
});

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const tourVisibility = pgEnum('tour_visibility', TOUR_VISIBILITIES);
export const sceneStatus = pgEnum('scene_status', SCENE_STATUSES);

/**
 * Plan catalogue, edited from the admin dashboard. The `trial` row is the plan every new
 * account starts on; deleting a plan that still has users is blocked by the foreign keys.
 */
export const plans = pgTable('plans', {
  /** Stable slug (`pro`); referenced by users.plan. */
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  /** Display price only; no payment provider is connected yet. */
  priceMonthlyCents: integer('price_monthly_cents').notNull().default(0),
  /** Prepaid 3 / 12 month prices (the 1 month price is `priceMonthlyCents`). */
  termPrices: jsonb('term_prices').$type<PlanTermPrices>().notNull().default({}),
  /** Original prices for a strike-through "X% off" display; purely cosmetic. */
  listPrices: jsonb('list_prices').$type<PlanListPrices>().notNull().default({}),
  currency: text('currency').notNull().default('USD'),
  limits: jsonb('limits').$type<PlanLimits>().notNull(),
  features: jsonb('features').$type<PlanFeature[]>().notNull().default([]),
  /** Listed on the Plans page for users to pick. Hidden plans can still be assigned by an admin. */
  isPublic: boolean('is_public').notNull().default(false),
  /** System plans (the trial) cannot be deleted. */
  isSystem: boolean('is_system').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(100),
  ...timestamps,
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Always stored lower-cased and trimmed. */
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: USER_ROLES }).notNull().default('user'),
    /** Plan key, see the `plans` table. Changed by admins (or a billing webhook later). */
    plan: text('plan')
      .notNull()
      .default('trial')
      .references(() => plans.key, { onUpdate: 'cascade' }),
    /** Stored state; the effective state also depends on the dates below (see shared/subscription.ts). */
    subscriptionStatus: text('subscription_status', { enum: SUBSCRIPTION_STATUSES })
      .notNull()
      .default('trialing'),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    /** End of the paid/assigned period; null means it does not end until an admin changes it. */
    currentPeriodEndsAt: timestamp('current_period_ends_at', { withTimezone: true }),
    /** Day of month (1..31) the paid plan was purchased, so renewals return to it after short months (e.g. Feb). */
    billingAnchorDay: integer('billing_anchor_day'),
    /** Plan the user asked for on the Plans page, waiting for an admin to approve it. */
    requestedPlan: text('requested_plan').references(() => plans.key, {
      onUpdate: 'cascade',
      onDelete: 'set null',
    }),
    /** Term (months) of the pending request; the approval extends the paid period by this much. */
    requestedMonths: integer('requested_months'),
    planRequestedAt: timestamp('plan_requested_at', { withTimezone: true }),
    /** Per-user bonus projects (tours) and frames (scenes) granted on top of the plan. */
    extraTours: integer('extra_tours').notNull().default(0),
    extraScenes: integer('extra_scenes').notNull().default(0),
    /** Last time the monthly usage check ran; it runs again once a new usage cycle has started. */
    usageCheckedAt: timestamp('usage_checked_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    index('users_plan_idx').on(t.plan),
    check(
      'users_role_check',
      sql`${t.role} in (${sql.raw(USER_ROLES.map((r) => `'${r}'`).join(', '))})`,
    ),
    check(
      'users_requested_months_check',
      sql`${t.requestedMonths} is null or ${t.requestedMonths} in (${sql.raw(BILLING_TERMS.join(', '))})`,
    ),
    check(
      'users_subscription_status_check',
      sql`${t.subscriptionStatus} in (${sql.raw(SUBSCRIPTION_STATUSES.map((x) => `'${x}'`).join(', '))})`,
    ),
    check('users_extra_tours_check', sql`${t.extraTours} >= 0`),
    check('users_extra_scenes_check', sql`${t.extraScenes} >= 0`),
    check(
      'users_billing_anchor_day_check',
      sql`${t.billingAnchorDay} is null or (${t.billingAnchorDay} >= 1 and ${t.billingAnchorDay} <= 31)`,
    ),
  ],
);

/** Audit trail of everything that happened to a user's subscription (shown in the admin panel). */
export const subscriptionEvents = pgTable(
  'subscription_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The admin who made the change; null for the user themselves or the system. */
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('subscription_events_user_idx').on(t.userId, t.createdAt)],
);

/** Problems found by the monthly usage check, listed in the admin dashboard's Issues page. */
export const adminIssues = pgTable(
  'admin_issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tourId: uuid('tour_id').references((): AnyPgColumn => tours.id, { onDelete: 'set null' }),
    type: text('type', { enum: ADMIN_ISSUE_TYPES }).notNull(),
    message: text('message').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status', { enum: ADMIN_ISSUE_STATUSES }).notNull().default('open'),
    /** Start of the usage cycle the problem was found in. */
    cycleStart: timestamp('cycle_start', { withTimezone: true }).notNull(),
    /** type:user:tour:cycle, so re-running a check never files the same problem twice. */
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('admin_issues_dedupe_key').on(t.dedupeKey),
    index('admin_issues_status_idx').on(t.status, t.createdAt),
    index('admin_issues_user_idx').on(t.userId),
    check(
      'admin_issues_status_check',
      sql`${t.status} in (${sql.raw(ADMIN_ISSUE_STATUSES.map((x) => `'${x}'`).join(', '))})`,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the session token; the raw token only ever lives in the user's cookie. */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

export const tours = pgTable(
  'tours',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Short, unguessable id used in public links (/t/:shareId, /embed/:shareId). */
    shareId: text('share_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    visibility: tourVisibility('visibility').notNull().default('private'),
    startSceneId: uuid('start_scene_id').references((): AnyPgColumn => scenes.id, {
      onDelete: 'set null',
    }),
    startView: jsonb('start_view').$type<View>(),
    viewCount: integer('view_count').notNull().default(0),
    /** Optional floor plan (WebP in the bucket) with its pixel size, for the mini-map. */
    floorPlanKey: text('floor_plan_key'),
    floorPlanWidth: integer('floor_plan_width'),
    floorPlanHeight: integer('floor_plan_height'),
    /** After this the tour is frozen (read-only for the owner) until an admin moves it forward. */
    editableUntil: timestamp('editable_until', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '2 months'`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('tours_share_id_key').on(t.shareId),
    index('tours_owner_idx').on(t.ownerId, t.createdAt),
  ],
);

export const scenes = pgTable(
  'scenes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tourId: uuid('tour_id')
      .notNull()
      .references(() => tours.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    position: integer('position').notNull().default(0),
    status: sceneStatus('status').notNull().default('pending'),
    /** 0-100, updated by the worker. */
    progress: integer('progress').notNull().default(0),
    error: text('error'),
    originalKey: text('original_key').notNull(),
    contentType: text('content_type').notNull(),
    /** Size declared at presign time, replaced by the real object size on completion. */
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    width: integer('width'),
    height: integer('height'),
    /** Widths of the WebP variants available under processed/<sceneId>/. */
    variants: jsonb('variants').$type<number[]>().notNull().default([]),
    /** Tiny blurred WebP as a data: URL, shown instantly while the real image loads. */
    placeholder: text('placeholder'),
    thumbKey: text('thumb_key'),
    startView: jsonb('start_view').$type<View>(),
    /** Yaw (degrees) that points north; used by the compass. */
    northOffset: real('north_offset').notNull().default(0),
    /** Floor-plan pin as fractions (0..1) of the plan's width and height. */
    mapX: real('map_x'),
    mapY: real('map_y'),
    queuedAt: timestamp('queued_at', { withTimezone: true }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('scenes_tour_position_idx').on(t.tourId, t.position),
    index('scenes_status_updated_idx').on(t.status, t.updatedAt),
  ],
);

export const hotspots = pgTable(
  'hotspots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sceneId: uuid('scene_id')
      .notNull()
      .references(() => scenes.id, { onDelete: 'cascade' }),
    /**
     * Column is named `type` for backwards compatibility (old rows are `link` or `info`). Plain
     * text + CHECK rather than an enum, so it can carry a partial unique index.
     */
    kind: text('type', { enum: HOTSPOT_KINDS }).notNull(),
    yaw: real('yaw').notNull(),
    pitch: real('pitch').notNull(),
    /** Navigation hotspots are removed together with the scene they point to. */
    targetSceneId: uuid('target_scene_id').references(() => scenes.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default(''),
    text: text('text').notNull().default(''),
    imageUrl: text('image_url'),
    ...timestamps,
  },
  (t) => [
    index('hotspots_scene_idx').on(t.sceneId),
    index('hotspots_target_idx').on(t.targetSceneId),
    // At most one next/back arrow per (scene, target): makes auto-linking idempotent.
    uniqueIndex('hotspots_chain_key')
      .on(t.sceneId, t.kind, t.targetSceneId)
      .where(sql`${t.kind} in ('next', 'back')`),
    check(
      'hotspots_kind_check',
      sql`${t.kind} in (${sql.raw(HOTSPOT_KINDS.map((k) => `'${k}'`).join(', '))})`,
    ),
  ],
);

/** Privacy-friendly analytics: one aggregated counter per tour per day, no personal data. */
export const tourViewsDaily = pgTable(
  'tour_views_daily',
  {
    tourId: uuid('tour_id')
      .notNull()
      .references(() => tours.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tourId, t.day] })],
);

/** Image blobs when STORAGE_DRIVER=database (no S3 / MinIO). */
export const storedObjects = pgTable('stored_objects', {
  key: text('key').primaryKey(),
  contentType: text('content_type').notNull(),
  body: bytea('body').notNull(),
  ...timestamps,
});

export type UserRow = typeof users.$inferSelect;
export type PlanRow = typeof plans.$inferSelect;
export type SubscriptionEventRow = typeof subscriptionEvents.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type AdminIssueRow = typeof adminIssues.$inferSelect;
export type TourRow = typeof tours.$inferSelect;
export type SceneRow = typeof scenes.$inferSelect;
export type HotspotRow = typeof hotspots.$inferSelect;
