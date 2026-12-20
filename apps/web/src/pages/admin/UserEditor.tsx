import { useState } from 'react';
import {
  BILLING_TERMS,
  SUBSCRIPTION_STATUSES,
  USER_ROLES,
  type AdminPlanDTO,
  type AdminUpdateUserInput,
  type AdminUserDetailDTO,
  type BillingTerm,
  type SubscriptionEventDTO,
  type SubscriptionStatus,
  type UserRole,
} from '@btv/shared';
import { Dialog } from '../../components/Dialog';
import { ErrorState, InlineError, Spinner } from '../../components/feedback';
import { StatusBadge } from '../../components/subscription';
import {
  useAdminPlans,
  useAdminTourAction,
  useAdminUser,
  useCheckUsage,
  useUpdateAdminUser,
} from '../../lib/admin';
import { errorMessage } from '../../lib/api';
import { formatBytes } from '../../lib/upload';
import {
  dateInputToIso,
  formatDate,
  formatDateTime,
  isoToDateInput,
  pluralDays,
  termLabel,
} from '../../lib/format';

const STATUS_OPTIONS: Record<SubscriptionStatus, string> = {
  trialing: 'Trial',
  active: 'Active',
  expired: 'Expired',
  suspended: 'Suspended',
};

const statusLabel = (s: string) => STATUS_OPTIONS[s as SubscriptionStatus] ?? s;

function eventText(e: SubscriptionEventDTO, planName: (key: string) => string): string {
  const d = e.data;
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
  switch (e.type) {
    case 'trial_started':
      return `Free trial started (${pluralDays(Number(d.days) || 0)})`;
    case 'plan_changed':
      return `Plan changed from ${planName(str('from'))} to ${planName(str('to'))}`;
    case 'status_changed':
      return `Status changed from ${statusLabel(str('from'))} to ${statusLabel(str('to'))}`;
    case 'trial_extended':
      return `Trial extended by ${pluralDays(Number(d.days) || 0)} (until ${formatDate(str('endsAt'))})`;
    case 'period_changed': {
      const field = str('field') === 'trialEndsAt' ? 'Trial end' : 'Plan end';
      const to = str('to');
      return `${field} ${to ? `set to ${formatDate(to)}` : 'cleared'}`;
    }
    case 'role_changed':
      return `Role changed from ${str('from')} to ${str('to')}`;
    case 'limits_changed': {
      const label = str('field') === 'extraTours' ? 'Extra projects' : 'Extra frames';
      return `${label} changed from ${Number(d.from) || 0} to ${Number(d.to) || 0}`;
    }
    case 'tour_frozen':
      return `Project “${str('title')}” frozen`;
    case 'tour_unfrozen':
      return `Project “${str('title')}” made editable until ${formatDate(str('to'))}`;
    case 'plan_requested':
      return `Requested the ${planName(str('plan'))} plan`;
    case 'plan_request_cancelled':
      return `Cancelled the request for ${planName(str('plan'))}`;
    case 'plan_request_dismissed':
      return `Request for ${planName(str('plan'))} dismissed`;
    default:
      return e.type;
  }
}

function UserForm({ user, plans }: { user: AdminUserDetailDTO; plans: AdminPlanDTO[] }) {
  const update = useUpdateAdminUser(user.id);
  const [plan, setPlan] = useState(user.plan);
  const [status, setStatus] = useState<SubscriptionStatus>(user.storedStatus);
  const [trialEnd, setTrialEnd] = useState(isoToDateInput(user.trialEndsAt));
  const [periodEnd, setPeriodEnd] = useState(isoToDateInput(user.currentPeriodEndsAt));
  const [role, setRole] = useState<UserRole>(user.role);
  const [extraTours, setExtraTours] = useState(String(user.extraTours));
  const [extraScenes, setExtraScenes] = useState(String(user.extraScenes));
  const [extendDays, setExtendDays] = useState(7);
  const [renewMonths, setRenewMonths] = useState<BillingTerm>(1);
  const [saved, setSaved] = useState(false);

  const planName = (key: string) => plans.find((p) => p.key === key)?.name ?? key;
  const selectedPlan = plans.find((p) => p.key === plan);
  const parsedExtraTours = Math.max(0, Math.round(Number(extraTours) || 0));
  const parsedExtraScenes = Math.max(0, Math.round(Number(extraScenes) || 0));

  const changes: AdminUpdateUserInput = {};
  if (plan !== user.plan) changes.plan = plan;
  if (status !== user.storedStatus) changes.status = status;
  if (trialEnd !== isoToDateInput(user.trialEndsAt)) changes.trialEndsAt = dateInputToIso(trialEnd);
  if (periodEnd !== isoToDateInput(user.currentPeriodEndsAt)) {
    changes.currentPeriodEndsAt = dateInputToIso(periodEnd);
  }
  if (role !== user.role) changes.role = role;
  if (parsedExtraTours !== user.extraTours) changes.extraTours = parsedExtraTours;
  if (parsedExtraScenes !== user.extraScenes) changes.extraScenes = parsedExtraScenes;
  const dirty = Object.keys(changes).length > 0;

  function run(body: AdminUpdateUserInput) {
    setSaved(false);
    update.mutate(body, { onSuccess: () => setSaved(true) });
  }

  const mismatch = user.status !== user.storedStatus;
  const canExtend = user.plan === 'trial' || user.status === 'expired';
  const canRenew = user.plan !== 'trial' && user.status !== 'suspended';

  return (
    <div className="space-y-6 text-sm">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-base font-semibold">{user.email}</p>
        <StatusBadge status={user.status} />
        {user.role === 'admin' && (
          <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-xs text-brand-200">
            Admin
          </span>
        )}
        <p className="basis-full text-xs text-slate-400">
          Joined {formatDate(user.createdAt)} · {user.tourCount} tour
          {user.tourCount === 1 ? '' : 's'} · {user.sceneCount} scene
          {user.sceneCount === 1 ? '' : 's'} · {formatBytes(user.storageBytes)}
          {user.daysLeft !== null && ` · ${pluralDays(user.daysLeft)} left`}
        </p>
      </header>

      {mismatch && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
          Stored as <strong>{STATUS_OPTIONS[user.storedStatus]}</strong>, but its end date has
          passed, so the account counts as <strong>{STATUS_OPTIONS[user.status]}</strong>. Extend
          the date or assign a plan to reactivate it.
        </p>
      )}

      {user.requestedPlan && (
        <section
          aria-label="Plan request"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5"
        >
          <p className="flex-1 text-sky-100">
            Requested the <strong>{planName(user.requestedPlan)}</strong> plan
            {user.requestedMonths && ` for ${termLabel(user.requestedMonths)}`}
            {user.planRequestedAt && ` on ${formatDate(user.planRequestedAt)}`}.
            {user.requestedMonths && (
              <span className="block text-xs text-sky-200/80">
                Approving also sets the paid period to {termLabel(user.requestedMonths)} (added to
                the current period if it is still running). Confirm that you received the payment.
              </span>
            )}
          </p>
          <button
            type="button"
            className="btn-primary px-3 py-1.5"
            disabled={update.isPending}
            onClick={() => run({ plan: user.requestedPlan! })}
          >
            Approve
          </button>
          <button
            type="button"
            className="btn-ghost px-3 py-1.5"
            disabled={update.isPending}
            onClick={() => run({ clearRequest: true })}
          >
            Dismiss
          </button>
        </section>
      )}

      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) run(changes);
        }}
      >
        <div>
          <label className="label" htmlFor="u-plan">
            Plan
          </label>
          <select
            id="u-plan"
            className="input"
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          >
            {plans.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
                {!p.isPublic ? ' (hidden)' : ''}
              </option>
            ))}
          </select>
          {plan !== user.plan && plan !== 'trial' && status === user.storedStatus && (
            <p className="mt-1 text-xs text-slate-400">The account will be set to Active.</p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="u-status">
            Status
          </label>
          <select
            id="u-status"
            className="input"
            value={status}
            onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
          >
            {SUBSCRIPTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_OPTIONS[s]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="u-trial">
            Trial ends
          </label>
          <input
            id="u-trial"
            type="date"
            className="input"
            value={trialEnd}
            onChange={(e) => setTrialEnd(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="u-period">
            Plan ends
          </label>
          <input
            id="u-period"
            type="date"
            className="input"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500">Leave empty for no end date.</p>
        </div>
        <div>
          <label className="label" htmlFor="u-role">
            Role
          </label>
          <select
            id="u-role"
            className="input"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'admin' ? 'Admin' : 'User'}
              </option>
            ))}
          </select>
        </div>
        <div className="hidden sm:block" aria-hidden="true" />
        <div>
          <label className="label" htmlFor="u-extra-tours">
            Extra projects (tours)
          </label>
          <input
            id="u-extra-tours"
            type="number"
            inputMode="numeric"
            min={0}
            max={100000}
            step={1}
            className="input"
            value={extraTours}
            onChange={(e) => setExtraTours(e.target.value)}
          />
          {selectedPlan && (
            <p className="mt-1 text-xs text-slate-500">
              Plan ({selectedPlan.limits.maxTours}) + {parsedExtraTours} extra ={' '}
              {selectedPlan.limits.maxTours + parsedExtraTours} total
            </p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="u-extra-scenes">
            Extra frames (scenes)
          </label>
          <input
            id="u-extra-scenes"
            type="number"
            inputMode="numeric"
            min={0}
            max={1000000}
            step={1}
            className="input"
            value={extraScenes}
            onChange={(e) => setExtraScenes(e.target.value)}
          />
          {selectedPlan && (
            <p className="mt-1 text-xs text-slate-500">
              {selectedPlan.limits.maxTotalScenes !== undefined
                ? `Plan (${selectedPlan.limits.maxTotalScenes}) + ${parsedExtraScenes} extra = ${selectedPlan.limits.maxTotalScenes + parsedExtraScenes} across tours`
                : `Plan (${selectedPlan.limits.maxScenesPerTour}/tour) + ${parsedExtraScenes} extra = ${selectedPlan.limits.maxScenesPerTour + parsedExtraScenes}/tour`}
            </p>
          )}
        </div>
        <div className="flex items-end justify-end gap-3 sm:col-span-2">
          {saved && !dirty && (
            <span role="status" className="text-sm text-emerald-300">
              Saved
            </span>
          )}
          <button type="submit" className="btn-primary" disabled={!dirty || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      {canRenew && (
        <section
          aria-label="Renew plan"
          className="flex flex-wrap items-center gap-3 border-t border-ink-700 pt-4"
        >
          <span className="text-slate-300">Renew current plan:</span>
          <select
            aria-label="Months to add"
            className="input w-auto"
            value={renewMonths}
            onChange={(e) => setRenewMonths(Number(e.target.value) as BillingTerm)}
          >
            {BILLING_TERMS.map((m) => (
              <option key={m} value={m}>
                {termLabel(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary"
            disabled={update.isPending}
            onClick={() => run({ renewMonths })}
          >
            Renew
          </button>
        </section>
      )}

      {canExtend && (
        <section
          aria-label="Extend trial"
          className="flex flex-wrap items-center gap-3 border-t border-ink-700 pt-4"
        >
          <span className="text-slate-300">Give more trial time:</span>
          <select
            aria-label="Days to add"
            className="input w-auto"
            value={extendDays}
            onChange={(e) => setExtendDays(Number(e.target.value))}
          >
            {[3, 7, 14, 30].map((n) => (
              <option key={n} value={n}>
                {pluralDays(n)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary"
            disabled={update.isPending || dirty}
            title={dirty ? 'Save or discard your other changes first' : undefined}
            onClick={() => run({ extendTrialDays: extendDays })}
          >
            Extend trial
          </button>
        </section>
      )}

      {update.isError && <InlineError>{errorMessage(update.error)}</InlineError>}

      <UsageAndProjects user={user} />

      <section aria-labelledby="history" className="border-t border-ink-700 pt-4">
        <h3 id="history" className="mb-2 font-semibold">
          History
        </h3>
        {user.events.length === 0 ? (
          <p className="text-slate-500">Nothing recorded yet.</p>
        ) : (
          <ol className="space-y-2">
            {user.events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <time className="w-36 shrink-0 text-xs text-slate-500" dateTime={e.createdAt}>
                  {formatDateTime(e.createdAt)}
                </time>
                <span>
                  {eventText(e, planName)}
                  {e.actorEmail && <span className="text-slate-500"> · by {e.actorEmail}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function UsageAndProjects({ user }: { user: AdminUserDetailDTO }) {
  const action = useAdminTourAction(user.id);
  const check = useCheckUsage(user.id);
  const [months, setMonths] = useState(1);
  const u = user.usage;
  const over = (used: number, max: number | null) => max !== null && used > max;

  return (
    <>
      <section aria-labelledby="usage" className="space-y-2 border-t border-ink-700 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="usage" className="flex-1 font-semibold">
            This month&apos;s usage
          </h3>
          <button
            type="button"
            className="btn-secondary px-3 py-1 text-xs"
            disabled={check.isPending}
            onClick={() => check.mutate()}
          >
            {check.isPending ? 'Checking…' : 'Run usage check'}
          </button>
        </div>
        <p className="text-slate-300">
          <span className={over(u.toursCreated, u.maxTours) ? 'text-red-300' : ''}>
            {u.toursCreated} / {u.maxTours} new projects
          </span>{' '}
          ·{' '}
          <span className={over(u.scenesUploaded, u.maxTotalScenes) ? 'text-red-300' : ''}>
            {u.scenesUploaded}
            {u.maxTotalScenes !== null ? ` / ${u.maxTotalScenes}` : ''} frames
          </span>
          <span className="block text-xs text-slate-500">
            Cycle {formatDate(u.cycleStart)} – {formatDate(u.cycleEnd)}; resets on{' '}
            {formatDate(u.cycleEnd)}.
          </span>
        </p>
        {check.isSuccess && (
          <p role="status" className="text-xs text-slate-400">
            {check.data.filed
              ? `${check.data.filed} new issue${check.data.filed === 1 ? '' : 's'} filed — see Issues.`
              : 'No new issues found.'}
          </p>
        )}
        {check.isError && <InlineError>{errorMessage(check.error)}</InlineError>}
      </section>

      <section aria-labelledby="projects" className="space-y-2 border-t border-ink-700 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="projects" className="flex-1 font-semibold">
            Projects
          </h3>
          {user.tours.some((t) => t.frozen) && (
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Reopen for
              <select
                className="input w-auto py-1 text-xs"
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
              >
                {[1, 2, 3, 6, 12].map((m) => (
                  <option key={m} value={m}>
                    {termLabel(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {user.tours.length === 0 ? (
          <p className="text-slate-500">No projects yet.</p>
        ) : (
          <ul className="divide-y divide-ink-700">
            {user.tours.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{t.title}</span>
                  <span className="block text-xs text-slate-500">
                    {t.sceneCount} frame{t.sceneCount === 1 ? '' : 's'} · created{' '}
                    {formatDate(t.createdAt)} ·{' '}
                    {t.frozen
                      ? `frozen since ${formatDate(t.editableUntil)}`
                      : `editable until ${formatDate(t.editableUntil)}`}
                  </span>
                </span>
                {t.frozen ? (
                  <>
                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-200">
                      Frozen
                    </span>
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1 text-xs"
                      disabled={action.isPending}
                      onClick={() => action.mutate({ tourId: t.id, unfreezeMonths: months })}
                    >
                      Make editable
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-ghost px-3 py-1 text-xs"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ tourId: t.id, freeze: true })}
                  >
                    Freeze now
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {action.isError && <InlineError>{errorMessage(action.error)}</InlineError>}
      </section>
    </>
  );
}

export function UserEditor({ userId, onClose }: { userId: string | null; onClose: () => void }) {
  const user = useAdminUser(userId);
  const plans = useAdminPlans();

  return (
    <Dialog open={!!userId} onClose={onClose} title="Manage subscription" wide>
      {user.isPending || plans.isPending ? (
        <div className="grid place-items-center py-16">
          <Spinner size={28} />
        </div>
      ) : user.isError || plans.isError ? (
        <ErrorState message={errorMessage(user.error ?? plans.error)} />
      ) : (
        <UserForm
          key={[
            user.data.plan,
            user.data.storedStatus,
            user.data.trialEndsAt,
            user.data.currentPeriodEndsAt,
            user.data.role,
            user.data.extraTours,
            user.data.extraScenes,
            user.data.requestedPlan,
          ].join('|')}
          user={user.data}
          plans={plans.data}
        />
      )}
    </Dialog>
  );
}
