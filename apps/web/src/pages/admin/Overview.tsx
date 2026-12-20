import { Link } from 'react-router-dom';
import { ErrorState, Spinner } from '../../components/feedback';
import { errorMessage } from '../../lib/api';
import { useAdminOverview } from '../../lib/admin';
import { formatBytes } from '../../lib/upload';

function Stat({
  label,
  value,
  to,
  tone = 'default',
  hint,
}: {
  label: string;
  value: number;
  to?: string;
  tone?: 'default' | 'good' | 'warn' | 'bad';
  hint?: string;
}) {
  const color = {
    default: 'text-white',
    good: 'text-emerald-300',
    warn: 'text-amber-300',
    bad: 'text-red-300',
  }[tone];
  const body = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-3xl font-semibold ${color}`}>{value.toLocaleString()}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </>
  );
  return to ? (
    <Link to={to} className="card block p-4 transition hover:border-brand-400/50">
      {body}
    </Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

export default function AdminOverview() {
  const overview = useAdminOverview();

  if (overview.isPending) {
    return (
      <div className="grid place-items-center py-24">
        <Spinner size={28} />
      </div>
    );
  }
  if (overview.isError) return <ErrorState message={errorMessage(overview.error)} />;
  const o = overview.data;
  const maxPlan = Math.max(1, ...o.byPlan.map((p) => p.count));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="text-sm text-slate-400">Who is using the product, and on which plan.</p>
      </div>

      <section aria-label="Subscriptions" className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat
          label="Total users"
          value={o.totalUsers}
          to="/admin/users"
          hint={`${o.newLast7Days} new in 7 days`}
        />
        <Stat
          label="Active"
          value={o.byStatus.active}
          tone="good"
          to="/admin/users?status=active"
        />
        <Stat label="On trial" value={o.byStatus.trialing} to="/admin/users?status=trialing" />
        <Stat
          label="Expired"
          value={o.byStatus.expired}
          tone="bad"
          to="/admin/users?status=expired"
        />
        <Stat
          label="Trials ending soon"
          value={o.trialsEndingSoon}
          tone="warn"
          to="/admin/users?status=trialing&sort=trialEnds"
          hint="within 3 days"
        />
        <Stat
          label="Plan requests"
          value={o.pendingRequests}
          tone={o.pendingRequests ? 'warn' : 'default'}
          to="/admin/users?requested=1"
          hint="waiting for approval"
        />
        <Stat label="Suspended" value={o.byStatus.suspended} to="/admin/users?status=suspended" />
        <Stat
          label="Open issues"
          value={o.openIssues}
          tone={o.openIssues ? 'bad' : 'default'}
          to="/admin/issues"
          hint="found by the monthly usage check"
        />
      </section>

      <section aria-label="Content" className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Tours" value={o.totalTours} to="/admin/users?sort=tours" />
        <Stat label="Images" value={o.totalScenes} to="/admin/users?sort=scenes" />
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Storage used</p>
          <p className="mt-1 text-3xl font-semibold">{formatBytes(o.totalStorageBytes)}</p>
          <Link to="/admin/users?sort=storage" className="mt-1 block text-xs text-brand-300">
            Biggest users first
          </Link>
        </div>
      </section>

      <section aria-labelledby="by-plan" className="card p-5">
        <h2 id="by-plan" className="mb-4 font-semibold">
          Users by plan
        </h2>
        <ul className="space-y-3">
          {o.byPlan.map((p) => (
            <li key={p.plan}>
              <Link to={`/admin/users?plan=${encodeURIComponent(p.plan)}`} className="group block">
                <div className="mb-1 flex justify-between text-sm">
                  <span className="group-hover:text-brand-200">{p.name}</span>
                  <span className="text-slate-400">{p.count.toLocaleString()}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-ink-800">
                  <div
                    className="h-full rounded-full bg-brand-400/80"
                    style={{ width: `${(p.count / maxPlan) * 100}%` }}
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
