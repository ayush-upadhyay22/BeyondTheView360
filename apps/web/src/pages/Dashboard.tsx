import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { TourSummaryDTO, TourVisibility } from '@btv/shared';
import { PageShell } from '../components/Layout';
import { Dialog } from '../components/Dialog';
import { SharePanel } from '../components/SharePanel';
import { EmptyState, ErrorState, InlineError } from '../components/feedback';
import { EyeIcon, ImagesIcon, LinkIcon, PlusIcon, TrashIcon } from '../components/icons';
import { errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { useEntitlements, useUsage } from '../lib/subscription';
import { formatDate } from '../lib/format';
import { useCreateTour, useDeleteTour, useTours } from '../lib/queries';

const VISIBILITY_STYLE: Record<TourVisibility, string> = {
  private: 'bg-slate-500/20 text-slate-300',
  unlisted: 'bg-amber-500/15 text-amber-200',
  public: 'bg-emerald-500/15 text-emerald-200',
};

export function VisibilityBadge({ visibility }: { visibility: TourVisibility }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${VISIBILITY_STYLE[visibility]}`}
    >
      {visibility}
    </span>
  );
}

function CreateTourForm({
  used,
  max,
  resetsOn,
}: {
  used: number;
  max: number;
  resetsOn: string | null;
}) {
  const [title, setTitle] = useState('');
  const create = useCreateTour();
  const navigate = useNavigate();
  const { canEdit } = useEntitlements();
  const atLimit = max > 0 && used >= max;
  const blocked = atLimit || !canEdit;

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    create.mutate(t, {
      onSuccess: (tour) => navigate(`/app/tours/${tour.id}`),
    });
  }

  return (
    <form
      onSubmit={submit}
      className="card flex flex-col gap-3 rounded-[1.5rem] p-4 sm:flex-row sm:items-end"
    >
      <div className="flex-1">
        <label className="label" htmlFor="new-tour">
          New tour
        </label>
        <input
          id="new-tour"
          className="input"
          placeholder="e.g. Riverside loft, 2nd floor"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={blocked}
        />
      </div>
      <button
        type="submit"
        className="btn-primary"
        disabled={blocked || !title.trim() || create.isPending}
      >
        <PlusIcon size={16} />
        {create.isPending ? 'Creating…' : 'Create tour'}
      </button>
      <div className="text-xs text-slate-500 sm:w-40 sm:text-right">
        {used} of {max} new tours used this month
        {resetsOn && <span className="block">Resets on {formatDate(resetsOn)}</span>}
        {canEdit && !atLimit && !title.trim() && (
          <span className="block text-slate-400">Type a name to enable the button</span>
        )}
        {canEdit && atLimit && (
          <span className="block text-amber-300">
            Monthly limit reached ·{' '}
            <Link to="/app/plans" className="underline">
              upgrade
            </Link>
          </span>
        )}
        {!canEdit && <span className="block text-amber-300">Choose a plan to create tours</span>}
      </div>
      {create.isError && (
        <div className="sm:basis-full">
          <InlineError>{errorMessage(create.error)}</InlineError>
        </div>
      )}
    </form>
  );
}

function TourCard({
  tour,
  onShare,
  onDelete,
}: {
  tour: TourSummaryDTO;
  onShare: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="group overflow-hidden rounded-[1.6rem] border border-white/10 bg-ink-900/70 shadow-xl shadow-black/20">
      <Link
        to={`/app/tours/${tour.id}`}
        className="relative block aspect-[16/10] bg-ink-800"
        aria-label={`Open ${tour.title}`}
      >
        {tour.thumbnailUrl ? (
          <img
            src={tour.thumbnailUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="grid h-full place-items-center text-slate-600">
            <ImagesIcon size={36} />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/55 to-transparent px-4 pb-4 pt-16">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 font-display text-2xl font-semibold text-stone-50">
              {tour.title}
            </p>
            <div className="flex shrink-0 gap-1">
              {tour.frozen && (
                <span
                  className="rounded-full bg-ember-400/20 px-2 py-0.5 text-xs font-medium text-ember-200"
                  title="The editing period has ended. Contact the admin to make changes."
                >
                  Frozen
                </span>
              )}
              <VisibilityBadge visibility={tour.visibility} />
            </div>
          </div>
        </div>
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 text-xs text-slate-400">
          <p>
            {tour.sceneCount} {tour.sceneCount === 1 ? 'scene' : 'scenes'}
            <span className="mx-1.5 text-slate-600">·</span>
            <span className="inline-flex items-center gap-1">
              <EyeIcon size={13} /> {tour.viewCount.toLocaleString()} views
            </span>
          </p>
          {!tour.frozen && (
            <p className="mt-0.5 truncate">Editable until {formatDate(tour.editableUntil)}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          <Link to={`/app/tours/${tour.id}`} className="btn-primary px-3 py-1.5 text-xs">
            {tour.frozen ? 'View tour' : 'Open tour'}
          </Link>
          <button
            type="button"
            className="btn-ghost px-2.5"
            onClick={onShare}
            aria-label={`Share ${tour.title}`}
          >
            <LinkIcon size={16} />
          </button>
          <button
            type="button"
            className="btn-ghost px-2.5"
            onClick={onDelete}
            aria-label={`Delete ${tour.title}`}
          >
            <TrashIcon size={16} />
          </button>
        </div>
      </div>
    </li>
  );
}

function TourGridSkeleton() {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li
          key={i}
          className="overflow-hidden rounded-[1.6rem] border border-white/10 bg-ink-900/70"
        >
          <div className="skeleton aspect-[16/10] rounded-none" />
          <div className="space-y-3 p-4">
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-4 w-1/3" />
            <div className="skeleton h-9 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const me = useMe();
  const tours = useTours();
  const remove = useDeleteTour();
  const usage = useUsage();
  const [sharing, setSharing] = useState<TourSummaryDTO | null>(null);

  const maxTours = usage.data?.maxTours ?? me.data?.limits.maxTours ?? 3;

  function confirmDelete(t: TourSummaryDTO) {
    const ok = window.confirm(
      `Delete “${t.title}”? All of its scenes and images will be permanently removed.`,
    );
    if (ok) remove.mutate(t.id);
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8">
        <div>
          <h1 className="font-display text-4xl font-semibold">My tours</h1>
          <p className="text-sm text-slate-400">
            Create a tour, upload the rooms, then share the walk.
          </p>
        </div>

        {tours.data && !usage.isPending && (
          <CreateTourForm
            used={usage.data?.toursCreated ?? 0}
            max={maxTours}
            resetsOn={usage.data?.cycleEnd ?? null}
          />
        )}
        {remove.isError && <InlineError>{errorMessage(remove.error)}</InlineError>}

        {tours.isPending ? (
          <TourGridSkeleton />
        ) : tours.isError ? (
          <ErrorState
            message={errorMessage(tours.error)}
            action={
              <button type="button" className="btn-secondary" onClick={() => void tours.refetch()}>
                Try again
              </button>
            }
          />
        ) : tours.data.length === 0 ? (
          <EmptyState
            icon={<ImagesIcon size={40} />}
            title="No tours yet"
            message="Create a tour above, then upload 360° photos in walk order."
          />
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tours.data.map((t) => (
              <TourCard
                key={t.id}
                tour={t}
                onShare={() => setSharing(t)}
                onDelete={() => confirmDelete(t)}
              />
            ))}
          </ul>
        )}
      </div>

      <Dialog open={!!sharing} onClose={() => setSharing(null)} title="Share tour" wide>
        {sharing && (
          <SharePanel
            shareId={sharing.shareId}
            title={sharing.title}
            visibility={sharing.visibility}
          />
        )}
      </Dialog>
    </PageShell>
  );
}
