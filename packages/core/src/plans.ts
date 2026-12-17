import { PLAN_FEATURES, type PlanFeature, type PlanLimits } from '@btv/shared';
import type { PlanRow } from './db/schema.js';

const MB = 1024 * 1024;

/**
 * The plan catalogue lives in the `plans` table and is edited from the admin dashboard
 * (migration 0003 seeds trial / starter / pro / business). These constants are only the safety
 * net used if a user's plan row is somehow missing: the strictest sensible limits, no extras.
 */
export const FALLBACK_LIMITS: PlanLimits = {
  maxTours: 3,
  maxScenesPerTour: 20,
  maxUploadBytes: 25 * MB,
};
export const FALLBACK_FEATURES: readonly PlanFeature[] = [];

/** Limits and features of a plan row, tolerating a missing row or malformed JSON. */
export function planEntitlements(plan: PlanRow | null | undefined): {
  limits: PlanLimits;
  features: PlanFeature[];
} {
  if (!plan) return { limits: { ...FALLBACK_LIMITS }, features: [...FALLBACK_FEATURES] };
  const l: Partial<PlanLimits> = plan.limits ?? {};
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
  return {
    limits: {
      maxTours: num(l.maxTours, FALLBACK_LIMITS.maxTours),
      maxScenesPerTour: num(l.maxScenesPerTour, FALLBACK_LIMITS.maxScenesPerTour),
      ...(num(l.maxTotalScenes, 0) > 0 ? { maxTotalScenes: num(l.maxTotalScenes, 0) } : {}),
      maxUploadBytes: num(l.maxUploadBytes, FALLBACK_LIMITS.maxUploadBytes),
    },
    features: (Array.isArray(plan.features) ? plan.features : []).filter((f): f is PlanFeature =>
      (PLAN_FEATURES as readonly string[]).includes(f),
    ),
  };
}
