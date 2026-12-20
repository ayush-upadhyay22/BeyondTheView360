import {
  BILLING_TERMS,
  DEFAULT_PROJECT_EDITABLE_MONTHS,
  PLAN_FEATURES,
  PLAN_FEATURE_LABELS,
  type BillingTerm,
  type PlanDTO,
} from '@btv/shared';
import { formatBytes } from './upload';

export function formatPrice(cents: number, currency: string): string {
  if (cents === 0) return 'Free';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const pluralDays = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** "Local calendar day" <-> ISO helpers for <input type="date"> (end dates run to the end of that day). */
export function isoToDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function dateInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(`${value}T23:59:59`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The numbers that define a plan, for cards and tables. */
/** `withUploadSize` is for the admin view; the max image size is enforced but not advertised. */
export function planLimitLines(
  plan: Pick<PlanDTO, 'limits'>,
  { withUploadSize = false }: { withUploadSize?: boolean } = {},
): string[] {
  const { maxTours, maxScenesPerTour, maxTotalScenes, maxUploadBytes } = plan.limits;
  const editableMonths = plan.limits.projectEditableMonths ?? DEFAULT_PROJECT_EDITABLE_MONTHS;
  // A pooled cap ("30 scenes a month across your tours") replaces the per-tour line when the
  // per-tour limit is just the same number again.
  const pooled = maxTotalScenes !== undefined && maxScenesPerTour >= maxTotalScenes;
  return [
    `${maxTours.toLocaleString()} new tour${maxTours === 1 ? '' : 's'} per month`,
    pooled
      ? `${maxTotalScenes.toLocaleString()} scenes per month across all tours`
      : `${maxScenesPerTour.toLocaleString()} scenes per tour`,
    ...(maxTotalScenes !== undefined && !pooled
      ? [`${maxTotalScenes.toLocaleString()} new scenes per month`]
      : []),
    `Each tour editable for ${termLabel(editableMonths)}`,
    ...(withUploadSize ? [`Images up to ${formatBytes(maxUploadBytes)}`] : []),
  ];
}

export const termLabel = (months: number): string =>
  months === 12 ? '12 months' : months === 1 ? '1 month' : `${months} months`;

/** Price of a plan for a prepaid term, or null when the plan is not sold for that term. */
export function termPrice(plan: PlanDTO, months: number): number | null {
  const cents =
    months === 1 ? plan.priceMonthlyCents : plan.termPrices[String(months) as '3' | '12'];
  return cents && cents > 0 ? cents : null;
}

const MIN_ADVERTISED_SAVING_PERCENT = 5;

/** Per-month cost of a term, and how much cheaper it is than paying month by month (whole %). */
export function termBreakdown(plan: PlanDTO, months: number) {
  const total = termPrice(plan, months);
  if (total === null) return null;
  // Whole units (rupees/dollars) are enough for a "per month" hint.
  const perMonth = Math.round(total / months / 100) * 100;
  const full = plan.priceMonthlyCents * months;
  const rawSaving =
    full > total && plan.priceMonthlyCents > 0 ? Math.round((1 - total / full) * 100) : 0;
  // A "Save 1%" badge reads as a weak offer, so small discounts are not advertised.
  const savingPercent = rawSaving >= MIN_ADVERTISED_SAVING_PERCENT ? rawSaving : 0;
  // The struck-through "original" price and the % off it, only where it is really higher.
  const list = plan.listPrices[String(months) as '1' | '3' | '12'];
  const original = list && list > total ? list : null;
  const offPercent = original ? Math.round((1 - total / original) * 100) : 0;
  return { total, perMonth, savingPercent, original, offPercent };
}

/** Terms every paid plan is sold for, so one toggle can drive all cards. Always includes 1 month. */
export function commonTerms(plans: PlanDTO[]): BillingTerm[] {
  const paid = plans.filter((p) => p.priceMonthlyCents > 0 || Object.keys(p.termPrices).length > 0);
  const terms = BILLING_TERMS.filter((m) => paid.every((p) => termPrice(p, m) !== null));
  return terms.length ? [...terms] : [1];
}

export const FEATURE_LIST = PLAN_FEATURES.map((key) => ({ key, ...PLAN_FEATURE_LABELS[key] }));
