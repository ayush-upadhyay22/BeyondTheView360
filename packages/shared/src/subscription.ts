import type { SubscriptionStatus } from './constants.js';

export interface SubscriptionFields {
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEndsAt: Date | null;
}

const DAY_MS = 24 * 3600 * 1000;

/**
 * The status the user really has right now. Dates win over the stored value, so a trial that
 * ended yesterday is `expired` even though nobody has touched the row.
 */
export function effectiveStatus(
  sub: SubscriptionFields,
  now: Date = new Date(),
): SubscriptionStatus {
  switch (sub.status) {
    case 'suspended':
    case 'expired':
      return sub.status;
    case 'trialing':
      return sub.trialEndsAt && sub.trialEndsAt.getTime() > now.getTime() ? 'trialing' : 'expired';
    case 'active':
      return !sub.currentPeriodEndsAt || sub.currentPeriodEndsAt.getTime() > now.getTime()
        ? 'active'
        : 'expired';
  }
}

/** Only trialing and active accounts may create or change content. */
export const canEditWith = (status: SubscriptionStatus) =>
  status === 'trialing' || status === 'active';

/** Whole days left until the date that ends the current state; null when it never ends. */
export function daysLeft(sub: SubscriptionFields, now: Date = new Date()): number | null {
  const status = effectiveStatus(sub, now);
  const end =
    status === 'trialing' ? sub.trialEndsAt : status === 'active' ? sub.currentPeriodEndsAt : null;
  if (!end) return null;
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));
}

export const addDays = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY_MS);

/**
 * Calendar months, clamped to the end of shorter months (31 Jan + 1 month = 28/29 Feb).
 * Pass `anchorDay` (the original purchase day, 1..31) when renewing so 31 Jan -> 28 Feb -> 31 Mar
 * instead of drifting permanently to the 28th.
 */
export function addMonths(from: Date, months: number, anchorDay?: number): Date {
  const d = new Date(from.getTime());
  const day = anchorDay ?? d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/** Midnight UTC on `anchorDay` of the given month, clamped to the month's last day. */
function anchorDate(year: number, month: number, anchorDay: number): Date {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDay)));
}

/**
 * The monthly usage cycle containing `now`: it starts on the billing day (the purchase day,
 * clamped in short months) and ends on the next one. Usage counters reset at `start`.
 */
export function usageCycle(anchorDay: number, now: Date = new Date()): { start: Date; end: Date } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  let start = anchorDate(y, m, anchorDay);
  if (start.getTime() > now.getTime()) start = anchorDate(y, m - 1, anchorDay);
  const end = anchorDate(start.getUTCFullYear(), start.getUTCMonth() + 1, anchorDay);
  return { start, end };
}

/** The day usage cycles start on: the billing day, else the paid period's day, else the signup day. */
export function cycleAnchorDay(user: {
  billingAnchorDay: number | null;
  currentPeriodEndsAt: Date | null;
  createdAt: Date;
}): number {
  return (
    user.billingAnchorDay ?? user.currentPeriodEndsAt?.getUTCDate() ?? user.createdAt.getUTCDate()
  );
}

/** "15 Jan 2027" (UTC), for messages about cycle and freeze dates. */
export const formatDay = (d: Date) =>
  d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** A tour is frozen (read-only) once its editing window has passed. */
export const isTourFrozen = (editableUntil: Date, now: Date = new Date()) =>
  editableUntil.getTime() <= now.getTime();
