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

/** Calendar months, clamped to the end of shorter months (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}
