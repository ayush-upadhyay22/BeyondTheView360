import { PLAN_FEATURES, PLAN_FEATURE_LABELS, type PlanDTO } from '@btv/shared';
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
export function planLimitLines(plan: Pick<PlanDTO, 'limits'>): string[] {
  const { maxTours, maxScenesPerTour, maxUploadBytes } = plan.limits;
  return [
    `${maxTours.toLocaleString()} tour${maxTours === 1 ? '' : 's'}`,
    `${maxScenesPerTour.toLocaleString()} scenes per tour`,
    `Images up to ${formatBytes(maxUploadBytes)}`,
  ];
}

export const FEATURE_LIST = PLAN_FEATURES.map((key) => ({ key, ...PLAN_FEATURE_LABELS[key] }));
