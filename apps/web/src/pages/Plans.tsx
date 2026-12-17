import type { PlanDTO } from '@btv/shared';
import { PageShell } from '../components/Layout';
import { ErrorState, InlineError, Spinner } from '../components/feedback';
import { StatusBadge } from '../components/subscription';
import { errorMessage } from '../lib/api';
import { FEATURE_LIST, formatDate, formatPrice, planLimitLines, pluralDays } from '../lib/format';
import {
  useCancelPlanRequest,
  useEntitlements,
  usePlans,
  useRequestPlan,
} from '../lib/subscription';

function CurrentPlan() {
  const { me, subscription: sub } = useEntitlements();
  if (!me || !sub) return null;
  const endLabel =
    sub.status === 'trialing'
      ? `Trial ends ${formatDate(sub.trialEndsAt)}`
      : sub.status === 'active'
        ? sub.currentPeriodEndsAt
          ? `Renews / ends ${formatDate(sub.currentPeriodEndsAt)}`
          : 'No end date'
        : sub.status === 'expired'
          ? `Ended ${formatDate(sub.currentPeriodEndsAt ?? sub.trialEndsAt)}`
          : null;
  return (
    <section
      className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-5"
      aria-label="Your plan"
    >
      <div>
        <p className="label mb-0.5">Your plan</p>
        <p className="text-lg font-semibold">{sub.planName}</p>
      </div>
      <StatusBadge status={sub.status} />
      <div className="text-sm text-slate-400">
        {endLabel}
        {sub.daysLeft !== null && sub.status !== 'expired' && (
          <span className="text-slate-300"> · {pluralDays(sub.daysLeft)} left</span>
        )}
      </div>
    </section>
  );
}

function PlanCard({ plan }: { plan: PlanDTO }) {
  const { me, subscription: sub } = useEntitlements();
  const request = useRequestPlan();
  const cancel = useCancelPlanRequest();
  if (!me || !sub) return null;

  const isCurrent = me.plan === plan.key && sub.status === 'active';
  const isRequested = sub.requestedPlan === plan.key;
  const suspended = sub.status === 'suspended';

  return (
    <li
      className={`card flex flex-col p-5 ${isCurrent ? 'border-brand-400/60' : ''}`}
      aria-label={plan.name}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        {isCurrent && (
          <span className="rounded-full bg-brand-500/20 px-2 py-0.5 text-xs text-brand-200">
            Current
          </span>
        )}
      </div>
      <p className="mt-2">
        <span className="text-3xl font-semibold">
          {formatPrice(plan.priceMonthlyCents, plan.currency)}
        </span>
        {plan.priceMonthlyCents > 0 && <span className="text-sm text-slate-400"> / month</span>}
      </p>
      {plan.description && <p className="mt-2 text-sm text-slate-400">{plan.description}</p>}

      <ul className="mt-4 space-y-1.5 text-sm">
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

      <div className="mt-auto pt-5">
        {isCurrent ? (
          <button type="button" className="btn-secondary w-full" disabled>
            Your current plan
          </button>
        ) : isRequested ? (
          <div className="space-y-2 text-center">
            <button type="button" className="btn-secondary w-full" disabled>
              Request sent
            </button>
            <button
              type="button"
              className="text-xs text-slate-400 underline hover:text-white"
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
            >
              Cancel request
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary w-full"
            disabled={suspended || request.isPending}
            onClick={() => request.mutate(plan.key)}
          >
            {request.isPending
              ? 'Sending…'
              : sub.requestedPlan
                ? `Switch request to ${plan.name}`
                : `Choose ${plan.name}`}
          </button>
        )}
        {request.isError && <InlineError>{errorMessage(request.error)}</InlineError>}
      </div>
    </li>
  );
}

export default function Plans() {
  const plans = usePlans();
  const { subscription: sub } = useEntitlements();
  const pending = sub?.requestedPlan ? plans.data?.find((p) => p.key === sub.requestedPlan) : null;

  return (
    <PageShell>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold">Plans</h1>
          <p className="text-sm text-slate-400">
            Every account starts with a free trial. Pick the plan that fits how many tours you
            publish.
          </p>
        </div>

        <CurrentPlan />

        {pending && (
          <p
            role="status"
            className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100"
          >
            You asked for the <strong>{pending.name}</strong> plan. We will activate it shortly and
            it will appear here as soon as it is on.
          </p>
        )}

        {plans.isPending ? (
          <div className="grid place-items-center py-16">
            <Spinner size={28} />
          </div>
        ) : plans.isError ? (
          <ErrorState message={errorMessage(plans.error)} />
        ) : plans.data.length === 0 ? (
          <p className="text-sm text-slate-400">No plans are available right now.</p>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {plans.data.map((p) => (
              <PlanCard key={p.key} plan={p} />
            ))}
          </ul>
        )}
      </div>
    </PageShell>
  );
}
