import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ADMIN_ISSUE_STATUSES, type AdminIssueStatus, type AdminIssueType } from '@btv/shared';
import { ErrorState, InlineError, Spinner } from '../../components/feedback';
import { useAdminIssues, useUpdateIssue, type AdminIssueFilters } from '../../lib/admin';
import { errorMessage } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { UserEditor } from './UserEditor';

const TYPE_LABELS: Record<AdminIssueType, string> = {
  projects_over_limit: 'Too many projects',
  frames_over_limit: 'Too many frames',
  project_over_frame_limit: 'Project over frame limit',
};

const STATUS_TABS: { value: AdminIssueFilters['status']; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All' },
];

function readFilters(p: URLSearchParams): AdminIssueFilters {
  const status = p.get('status');
  return {
    status:
      status === 'all' || ADMIN_ISSUE_STATUSES.includes(status as AdminIssueStatus)
        ? (status as AdminIssueFilters['status'])
        : 'open',
    page: Math.max(1, Number(p.get('page')) || 1),
  };
}

export default function AdminIssues() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const issues = useAdminIssues(filters);
  const update = useUpdateIssue();
  const [editing, setEditing] = useState<string | null>(null);

  function setFilter(next: Partial<Record<'status' | 'page', string>>) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) p.set(k, v);
    if (!('page' in next)) p.delete('page');
    setParams(p, { replace: true });
  }

  const data = issues.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Issues</h1>
        <p className="text-sm text-slate-400">
          On every renewal (and each monthly cycle) projects and frames are recounted against the
          user&apos;s plan. Anything over a limit shows up here.
        </p>
      </div>

      <div className="flex gap-1" role="tablist" aria-label="Issue status">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={filters.status === t.value}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              filters.status === t.value
                ? 'bg-brand-500/15 text-brand-200'
                : 'text-slate-400 hover:bg-ink-800 hover:text-white'
            }`}
            onClick={() => setFilter({ status: t.value })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {update.isError && <InlineError>{errorMessage(update.error)}</InlineError>}

      {issues.isPending ? (
        <div className="grid place-items-center py-16">
          <Spinner size={28} />
        </div>
      ) : issues.isError ? (
        <ErrorState message={errorMessage(issues.error)} />
      ) : (
        <section aria-label="Issues" className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Found
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    User
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Issue
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Details
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700">
                {data!.issues.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      {filters.status === 'open' ? 'No open issues.' : 'No issues.'}
                    </td>
                  </tr>
                )}
                {data!.issues.map((i) => (
                  <tr key={i.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                      {formatDateTime(i.createdAt)}
                      <span className="block text-xs text-slate-500">
                        cycle from {formatDate(i.cycleStart)}
                      </span>
                    </td>
                    <td className="max-w-[14rem] truncate px-4 py-3">
                      <button
                        type="button"
                        className="font-medium text-brand-200 hover:underline"
                        onClick={() => setEditing(i.userId)}
                      >
                        {i.userEmail}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          i.status === 'open'
                            ? 'bg-red-500/15 text-red-200'
                            : 'bg-ink-700 text-slate-300'
                        }`}
                      >
                        {TYPE_LABELS[i.type] ?? i.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {i.message}
                      {i.status === 'resolved' && (
                        <span className="block text-xs text-slate-500">
                          Resolved {i.resolvedAt ? formatDate(i.resolvedAt) : ''}
                          {i.resolvedByEmail ? ` by ${i.resolvedByEmail}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        className="btn-secondary px-3 py-1 text-xs"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({
                            id: i.id,
                            status: i.status === 'open' ? 'resolved' : 'open',
                          })
                        }
                      >
                        {i.status === 'open' ? 'Resolve' : 'Reopen'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <footer className="flex items-center justify-end gap-2 border-t border-ink-700 px-4 py-3 text-sm text-slate-400">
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
            </footer>
          )}
        </section>
      )}

      <UserEditor userId={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
