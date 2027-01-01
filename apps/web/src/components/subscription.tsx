import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { BillingTerm, PlanDTO, SubscriptionStatus } from '@btv/shared';
import {
  FEATURE_LIST,
  formatPrice,
  planLimitLines,
  pluralDays,
  termBreakdown,
  termLabel,
} from '../lib/format';
import { useEntitlements } from '../lib/subscription';

const STATUS_STYLE: Record<SubscriptionStatus, string> = {
  trialing: 'bg-sky-500/15 text-sky-200',
  active: 'bg-emerald-500/15 text-emerald-200',
  expired: 'bg-red-500/15 text-red-200',
  suspended: 'bg-slate-500/25 text-slate-300',
};

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: 'Trial',
  active: 'Active',
  expired: 'Expired',
  suspended: 'Suspended',
};

export function StatusBadge({ status }: { status: SubscriptionStatus }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Picks the prepaid term (1 / 3 / 12 months) that every plan card then shows its price for. */
export function TermToggle({
  terms,
  value,
  onChange,
  plans,
}: {
  terms: BillingTerm[];
  value: BillingTerm;
  onChange: (months: BillingTerm) => void;
  plans: PlanDTO[];
}) {
  if (terms.length < 2) return null;
  const bestSaving = (months: number) =>
    Math.max(0, ...plans.map((p) => termBreakdown(p, months)?.savingPercent ?? 0));
  return (
    <div
      role="radiogroup"
      aria-label="Billing period"
      className="mx-auto inline-flex rounded-full border border-white/10 bg-white/5 p-1"
    >
      {terms.map((m) => {
        const saving = bestSaving(m);
        const on = m === value;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(m)}
            className={`rounded-full px-4 py-1.5 text-sm transition ${
              on ? 'bg-ember-400 text-ink-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            {termLabel(m)}
            {saving > 0 && (
              <span className={`ml-1.5 text-xs ${on ? 'text-white/90' : 'text-emerald-300'}`}>
                Save {saving}%
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A plan's price for the chosen term, with the per-month equivalent and the saving. */
export function PlanPrice({
  plan,
  months,
  className = 'text-3xl',
}: {
  plan: PlanDTO;
  months: number;
  className?: string;
}) {
  const b = termBreakdown(plan, months);
  if (!b) {
    return (
      <div className="mt-2">
        <p>
          <span className={`${className} font-semibold`}>
            {formatPrice(plan.priceMonthlyCents, plan.currency)}
          </span>
          {plan.priceMonthlyCents > 0 && <span className="text-sm text-slate-400"> / month</span>}
        </p>
        {plan.priceMonthlyCents > 0 && <p className="mt-1 text-xs text-slate-400">GST extra</p>}
      </div>
    );
  }
  return (
    <div className="mt-2">
      {b.original && (
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <s aria-label={`Original price ${formatPrice(b.original, plan.currency)}`}>
            {formatPrice(b.original, plan.currency)}
          </s>
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-medium text-amber-200">
            {b.offPercent}% OFF
          </span>
        </p>
      )}
      <p>
        <span className={`${className} font-semibold`}>{formatPrice(b.total, plan.currency)}</span>
        <span className="text-sm text-slate-400">
          {months === 1 ? ' / month' : ` for ${termLabel(months)}`}
        </span>
      </p>
      {plan.priceMonthlyCents > 0 && <p className="mt-1 text-xs text-slate-400">GST extra</p>}
      {months > 1 && (
        <p className="mt-1 text-sm text-slate-400">
          {formatPrice(b.perMonth, plan.currency)} / month
          {b.savingPercent > 0 && (
            <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">
              Save {b.savingPercent}%
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** What a plan includes: its limits, then every feature with a tick or a dash. */
export function PlanIncludes({ plan }: { plan: PlanDTO }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {planLimitLines(plan).map((line) => (
        <li key={line} className="flex gap-2">
          <span className="text-emerald-300" aria-hidden="true">
            ✓
          </span>
          {line}
        </li>
      ))}
      {FEATURE_LIST.map((f) => {
        const on = plan.features.includes(f.key);
        return (
          <li key={f.key} className={`flex gap-2 ${on ? '' : 'text-slate-500'}`}>
            <span className={on ? 'text-emerald-300' : 'text-slate-600'} aria-hidden="true">
              {on ? '✓' : '–'}
            </span>
            <span>
              {f.label}
              {!on && <span className="sr-only"> (not included)</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A feature the user's plan lacks: explains why and points at the Plans page. */
export function UpgradeNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
      {children}{' '}
      <Link to="/app/plans" className="font-medium underline underline-offset-2">
        View plans
      </Link>
    </p>
  );
}

/** Trial countdown, expiry and suspension notices, shown at the top of every signed-in page. */
export function SubscriptionBanner() {
  const { subscription: sub } = useEntitlements();
  if (!sub) return null;

  let tone: 'info' | 'warn' | 'danger' | null = null;
  let message: ReactNode = null;

  if (sub.status === 'suspended') {
    tone = 'danger';
    message = 'Your account is suspended. Your tours are read-only. Please contact support.';
  } else if (sub.status === 'expired') {
    tone = 'danger';
    message =
      sub.storedStatus === 'trialing'
        ? 'Your free trial has ended. Your tours are read-only until you choose a plan.'
        : 'Your subscription has ended. Your tours are read-only until you renew.';
  } else if (sub.status === 'trialing') {
    const days = sub.daysLeft ?? 0;
    tone = days <= 2 ? 'warn' : 'info';
    message = (
      <>
        Free trial: <strong>{days === 0 ? 'ends today' : `${pluralDays(days)} left`}</strong>.
      </>
    );
  } else if (sub.status === 'active' && sub.daysLeft !== null && sub.daysLeft <= 7) {
    tone = 'warn';
    message = (
      <>
        Your {sub.planName} plan ends in <strong>{pluralDays(sub.daysLeft)}</strong>.
      </>
    );
  }
  if (!tone) return null;

  const style = {
    info: 'border-sky-500/30 bg-sky-500/10 text-sky-100',
    warn: 'border-amber-500/30 bg-amber-500/10 text-amber-100',
    danger: 'border-red-500/30 bg-red-500/10 text-red-100',
  }[tone];

  return (
    <div role="status" className={`border-b px-4 py-2 text-center text-sm ${style}`}>
      {message}{' '}
      {sub.requestedPlan ? (
        <Link to="/app/plans" className="underline underline-offset-2">
          Your plan request is waiting for approval
        </Link>
      ) : (
        sub.status !== 'suspended' && (
          <Link to="/app/plans" className="font-medium underline underline-offset-2">
            Choose a plan
          </Link>
        )
      )}
    </div>
  );
}
