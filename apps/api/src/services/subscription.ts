import { eq } from 'drizzle-orm';
import {
  canEditWith,
  daysLeft,
  effectiveStatus,
  type PlanDTO,
  type PlanFeature,
  type PlanLimits,
  type SubscriptionDTO,
  type SubscriptionStatus,
  type UserDTO,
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
  | 'requestedPlan'
  | 'requestedMonths'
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
  const { limits, features } = planEntitlements(plan);
  return {
    status,
    storedStatus: user.subscriptionStatus,
    canEdit: canEditWith(status),
    daysLeft: daysLeft(fields, now),
    planKey: user.plan,
    planName: plan?.name ?? user.plan,
    limits,
    features,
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
