import { eq } from 'drizzle-orm';
import {
  canEditWith,
  cycleAnchorDay,
  daysLeft,
  effectiveStatus,
  type PlanDTO,
  type PlanFeature,
  type PlanLimits,
  type SubscriptionDTO,
  type SubscriptionStatus,
  type UserDTO,
  usageCycle,
} from '@btv/shared';
import {
  planEntitlements,
  plans,
  subscriptionEvents,
  type Database,
  type PlanRow,
  type UserRow,
} from '@btv/core';

/** The user columns the subscription logic reads (everything on `AuthUser` qualifies). */
export type SubscriptionUser = Pick<
  UserRow,
  | 'id'
  | 'email'
  | 'role'
  | 'plan'
  | 'subscriptionStatus'
  | 'trialEndsAt'
  | 'currentPeriodEndsAt'
  | 'billingAnchorDay'
  | 'requestedPlan'
  | 'requestedMonths'
  | 'extraTours'
  | 'extraScenes'
  | 'createdAt'
>;

/** What an account may do right now: its plan's limits and features, gated by its status. */
export interface Entitlements {
  /** Effective status (dates applied). */
  status: SubscriptionStatus;
  storedStatus: SubscriptionStatus;
  /** False for expired and suspended accounts: content becomes read-only. */
  canEdit: boolean;
  daysLeft: number | null;
  planKey: string;
  planName: string;
  limits: PlanLimits;
  features: PlanFeature[];
  /** Monthly usage cycle containing `now`; tour and frame quotas count from `cycle.start`. */
  cycle: { start: Date; end: Date };
}

export function resolveEntitlements(
  user: SubscriptionUser,
  plan: PlanRow | null | undefined,
  now: Date = new Date(),
): Entitlements {
  const fields = {
    status: user.subscriptionStatus,
    trialEndsAt: user.trialEndsAt,
    currentPeriodEndsAt: user.currentPeriodEndsAt,
  };
  const status = effectiveStatus(fields, now);
  const { limits: base, features } = planEntitlements(plan);
  const extraTours = Math.max(0, user.extraTours ?? 0);
  const extraScenes = Math.max(0, user.extraScenes ?? 0);
  const limits: PlanLimits = {
    ...base,
    maxTours: base.maxTours + extraTours,
    ...(base.maxTotalScenes !== undefined
      ? {
          maxTotalScenes: base.maxTotalScenes + extraScenes,
          // Keep pooled plans pooled: if a single tour could use the whole plan cap, it can use
          // the bonus frames too.
          maxScenesPerTour:
            base.maxScenesPerTour >= base.maxTotalScenes
              ? base.maxScenesPerTour + extraScenes
              : base.maxScenesPerTour,
        }
      : { maxScenesPerTour: base.maxScenesPerTour + extraScenes }),
  };
  return {
    status,
    storedStatus: user.subscriptionStatus,
    canEdit: canEditWith(status),
    daysLeft: daysLeft(fields, now),
    planKey: user.plan,
    planName: plan?.name ?? user.plan,
    limits,
    features,
    cycle: usageCycle(cycleAnchorDay(user), now),
  };
}

export function toPlanDTO(p: PlanRow): PlanDTO {
  const { limits, features } = planEntitlements(p);
  return {
    key: p.key,
    name: p.name,
    description: p.description,
    priceMonthlyCents: p.priceMonthlyCents,
    termPrices: p.termPrices ?? {},
    listPrices: p.listPrices ?? {},
    currency: p.currency,
    limits,
    features,
    isPublic: p.isPublic,
    isSystem: p.isSystem,
    sortOrder: p.sortOrder,
  };
}

export function toSubscriptionDTO(user: SubscriptionUser, e: Entitlements): SubscriptionDTO {
  return {
    status: e.status,
    storedStatus: e.storedStatus,
    planName: e.planName,
    trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    currentPeriodEndsAt: user.currentPeriodEndsAt?.toISOString() ?? null,
    daysLeft: e.daysLeft,
    canEdit: e.canEdit,
    requestedPlan: user.requestedPlan,
    requestedMonths: user.requestedMonths,
  };
}

export function toUserDTO(user: SubscriptionUser, e: Entitlements): UserDTO {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    plan: user.plan,
    limits: e.limits,
    features: e.features,
    subscription: toSubscriptionDTO(user, e),
    createdAt: user.createdAt.toISOString(),
  };
}

export async function loadPlan(db: Database, key: string): Promise<PlanRow | null> {
  const [row] = await db.select().from(plans).where(eq(plans.key, key)).limit(1);
  return row ?? null;
}

export type SubscriptionEventType =
  | 'trial_started'
  | 'plan_changed'
  | 'status_changed'
  | 'trial_extended'
  | 'period_changed'
  | 'role_changed'
  | 'limits_changed'
  | 'tour_frozen'
  | 'tour_unfrozen'
  | 'plan_requested'
  | 'plan_request_cancelled'
  | 'plan_request_dismissed';

/** Appends to the audit trail. `actorId` is the admin who acted, or undefined for the user/system. */
export async function recordEvent(
  db: Pick<Database, 'insert'>,
  event: {
    userId: string;
    actorId?: string;
    type: SubscriptionEventType;
    data?: Record<string, unknown>;
  },
): Promise<void> {
  await db.insert(subscriptionEvents).values({
    userId: event.userId,
    actorId: event.actorId ?? null,
    type: event.type,
    data: event.data ?? {},
  });
}
