import { useState } from 'react';
import {
  SUBSCRIPTION_STATUSES,
  USER_ROLES,
  type AdminPlanDTO,
  type AdminUpdateUserInput,
  type AdminUserDetailDTO,
  type SubscriptionEventDTO,
  type SubscriptionStatus,
  type UserRole,
} from '@btv/shared';
import { Dialog } from '../../components/Dialog';
import { ErrorState, InlineError, Spinner } from '../../components/feedback';
import { StatusBadge } from '../../components/subscription';
import { useAdminPlans, useAdminUser, useUpdateAdminUser } from '../../lib/admin';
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
  const [extendDays, setExtendDays] = useState(7);
  const [saved, setSaved] = useState(false);

  const planName = (key: string) => plans.find((p) => p.key === key)?.name ?? key;

  const changes: AdminUpdateUserInput = {};
  if (plan !== user.plan) changes.plan = plan;
  if (status !== user.storedStatus) changes.status = status;
  if (trialEnd !== isoToDateInput(user.trialEndsAt)) changes.trialEndsAt = dateInputToIso(trialEnd);
  if (periodEnd !== isoToDateInput(user.currentPeriodEndsAt)) {
    changes.currentPeriodEndsAt = dateInputToIso(periodEnd);
  }
  if (role !== user.role) changes.role = role;
  const dirty = Object.keys(changes).length > 0;

  function run(body: AdminUpdateUserInput) {
    setSaved(false);
    update.mutate(body, { onSuccess: () => setSaved(true) });
  }

  const mismatch = user.status !== user.storedStatus;
  const canExtend = user.plan === 'trial' || user.status === 'expired';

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
            user.data.requestedPlan,
          ].join('|')}
          user={user.data}
          plans={plans.data}
        />
      )}
    </Dialog>
  );
}
