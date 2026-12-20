import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SUBSCRIPTION_STATUSES, type SubscriptionStatus } from '@btv/shared';
import { ErrorState, Spinner } from '../../components/feedback';
import { StatusBadge } from '../../components/subscription';
import { useAdminPlans, useAdminUsers, type AdminUserFilters } from '../../lib/admin';
import { errorMessage } from '../../lib/api';
import { formatDate, pluralDays, termLabel } from '../../lib/format';
import { formatBytes } from '../../lib/upload';
import { UserEditor } from './UserEditor';

const SORTS: { value: AdminUserFilters['sort']; label: string }[] = [
  { value: 'created', label: 'Newest first' },
  { value: 'email', label: 'Email A–Z' },
  { value: 'trialEnds', label: 'Trial ending soonest' },
  { value: 'tours', label: 'Most tours' },
  { value: 'scenes', label: 'Most images' },
  { value: 'storage', label: 'Most storage used' },
];

function readFilters(p: URLSearchParams): AdminUserFilters {
  const status = p.get('status');
  const sort = p.get('sort');
  return {
    query: p.get('q') ?? '',
    plan: p.get('plan') ?? '',
    status: SUBSCRIPTION_STATUSES.includes(status as SubscriptionStatus)
      ? (status as SubscriptionStatus)
      : '',
    requested: p.get('requested') === '1',
    sort: SORTS.some((s) => s.value === sort) ? (sort as AdminUserFilters['sort']) : 'created',
    page: Math.max(1, Number(p.get('page')) || 1),
  };
}

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const users = useAdminUsers(filters);
  const plans = useAdminPlans();
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState(filters.query);

  function setFilter(patch: Partial<Record<string, string | null>>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  }

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    if (search === filters.query) return;
    const t = setTimeout(() => setFilter({ q: search.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const data = users.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const hasFilters = !!(filters.query || filters.plan || filters.status || filters.requested);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Users &amp; subscriptions</h1>
        <p className="text-sm text-slate-400">
          See who is on which plan, and change plans, trial and end dates.
        </p>
      </div>

      <section aria-label="Filters" className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <label className="label" htmlFor="f-search">
            Search
          </label>
          <input
            id="f-search"
            type="search"
            className="input"
            placeholder="Email address"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="f-plan">
            Plan
          </label>
          <select
            id="f-plan"
            className="input"
            value={filters.plan}
            onChange={(e) => setFilter({ plan: e.target.value || null })}
          >
            <option value="">All plans</option>
            {plans.data?.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-status">
            Status
          </label>
          <select
            id="f-status"
            className="input"
            value={filters.status}
            onChange={(e) => setFilter({ status: e.target.value || null })}
          >
            <option value="">Any status</option>
            <option value="trialing">Trial</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-sort">
            Sort
          </label>
          <select
            id="f-sort"
            className="input"
            value={filters.sort}
            onChange={(e) =>
              setFilter({ sort: e.target.value === 'created' ? null : e.target.value })
            }
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-5">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-brand-500"
              checked={filters.requested}
              onChange={(e) => setFilter({ requested: e.target.checked ? '1' : null })}
            />
            Only users waiting for a plan to be approved
          </label>
          {hasFilters && (
            <button
              type="button"
              className="btn-ghost px-3 py-1 text-xs"
              onClick={() => {
                setSearch('');
                setParams({}, { replace: true });
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {users.isPending ? (
        <div className="grid place-items-center py-16">
          <Spinner size={28} />
        </div>
      ) : users.isError ? (
        <ErrorState message={errorMessage(users.error)} />
      ) : (
        <section aria-label="Users" className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    User
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Plan
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Ends
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Tours
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Images
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Storage
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Joined
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700">
                {data!.users.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      No users match these filters.
                    </td>
                  </tr>
                )}
                {data!.users.map((u) => {
                  const endIso =
                    u.status === 'trialing' ||
                    (u.status === 'expired' && u.storedStatus === 'trialing')
                      ? u.trialEndsAt
                      : u.currentPeriodEndsAt;
                  return (
                    <tr
                      key={u.id}
                      className="cursor-pointer hover:bg-ink-800/60"
                      onClick={() => setEditing(u.id)}
                    >
                      <td className="max-w-[16rem] truncate px-4 py-3">
                        <span className="font-medium">{u.email}</span>
                        {u.role === 'admin' && (
                          <span className="ml-2 rounded-full bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-200">
                            admin
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="whitespace-nowrap">{u.planName}</span>
                        {(u.extraTours > 0 || u.extraScenes > 0) && (
                          <span className="mt-0.5 block w-fit whitespace-nowrap rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-200">
                            {[
                              u.extraTours > 0 ? `+${u.extraTours} projects` : '',
                              u.extraScenes > 0 ? `+${u.extraScenes} frames` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                        {u.requestedPlan && (
                          <span
                            className="mt-0.5 block w-fit whitespace-nowrap rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200"
                            title={`Requested ${u.requestedPlan}${u.requestedMonths ? ` for ${termLabel(u.requestedMonths)}` : ''}`}
                          >
                            wants {u.requestedPlan}
                            {u.requestedMonths ? ` · ${u.requestedMonths} mo` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={u.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-300">
                        {endIso ? formatDate(endIso) : '—'}
                        {u.status === 'expired' && endIso && (
                          <span className="ml-1 text-xs text-red-300/80">(ended)</span>
                        )}
                        {u.daysLeft !== null && u.status !== 'expired' && (
                          <span className="ml-1 text-xs text-slate-500">
                            ({pluralDays(u.daysLeft)})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{u.tourCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{u.sceneCount}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-300">
                        {formatBytes(u.storageBytes)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className="btn-secondary px-3 py-1 text-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(u.id);
                          }}
                          aria-label={`Manage ${u.email}`}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <footer className="flex items-center justify-between gap-3 border-t border-ink-700 px-4 py-3 text-sm text-slate-400">
            <span>
              {data!.total === 0
                ? '0 users'
                : `${(data!.page - 1) * data!.pageSize + 1}–${Math.min(
                    data!.page * data!.pageSize,
                    data!.total,
                  )} of ${data!.total.toLocaleString()}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-secondary px-3 py-1"
                disabled={data!.page <= 1}
                onClick={() => setFilter({ page: String(data!.page - 1) })}
              >
                Previous
              </button>
              <span>
                Page {data!.page} of {pages}
              </span>
              <button
                type="button"
                className="btn-secondary px-3 py-1"
                disabled={data!.page >= pages}
                onClick={() => setFilter({ page: String(data!.page + 1) })}
              >
                Next
              </button>
            </div>
          </footer>
        </section>
      )}

      <UserEditor userId={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
