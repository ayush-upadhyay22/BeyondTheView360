import { Link, useParams } from 'react-router-dom';
import { BRAND } from '../config';
import { EmptyState, ErrorState, FullPageSpinner } from '../components/feedback';
import { ImagesIcon } from '../components/icons';
import { ApiError, errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { useDocumentTitle, usePublicTour, useViewerParams, useViewPing } from '../lib/publicTour';
import { TourPlayer } from '../viewer/TourPlayer';

export function TourUnavailable({ error, compact = false }: { error: unknown; compact?: boolean }) {
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <div className="grid h-full min-h-[60vh] place-items-center p-6">
      <ErrorState
        title={missing ? 'Tour not available' : 'Could not load this tour'}
        message={
          missing
            ? 'The link may be wrong, the tour may have been removed, or its owner made it private.'
            : errorMessage(error)
        }
        action={
          compact ? undefined : (
            <Link to="/" className="btn-secondary">
              Go to {BRAND.name}
            </Link>
          )
        }
      />
    </div>
  );
}

export function NoScenes() {
  return (
    <div className="grid h-full min-h-[60vh] place-items-center p-6">
      <EmptyState
        icon={<ImagesIcon size={40} />}
        title="Nothing to see yet"
        message="This tour has no finished scenes. Check back soon."
      />
    </div>
  );
}

export default function PublicTour() {
  const { shareId = '' } = useParams();
  const query = usePublicTour(shareId);
  const me = useMe();
  const tour = query.data;
  const view = useViewerParams(tour);
  useDocumentTitle(tour?.title);
  useViewPing(shareId, !!tour && tour.scenes.length > 0);

  if (query.isPending) {
    return (
      <div className="grid h-[100dvh] place-items-center bg-ink-950">
        <FullPageSpinner />
      </div>
    );
  }
  if (query.isError || !tour) return <TourUnavailable error={query.error} />;

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-ink-950">
      {tour.visibility === 'private' && (
        <div className="viewer-glass absolute left-1/2 top-3 z-20 max-w-[min(36rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-full px-4 py-1.5 text-center text-xs text-amber-100">
          This tour is private: only you can see this page.{' '}
          {me.data && (
            <Link to="/app" className="underline">
              Change visibility in the editor
            </Link>
          )}
        </div>
      )}
      {tour.scenes.length === 0 ? (
        <NoScenes />
      ) : (
        <TourPlayer
          className="h-full w-full"
          scenes={tour.scenes}
          startSceneId={view.startSceneId}
          startView={view.startView}
          floorPlan={tour.floorPlan}
          autoplay={view.autoplay}
          title={tour.title}
          description={tour.description || undefined}
          chrome={view.ui ? 'full' : 'none'}
        />
      )}
    </div>
  );
}
