import { useParams } from 'react-router-dom';
import { BRAND } from '../config';
import { usePublicTour, useDocumentTitle, useViewerParams, useViewPing } from '../lib/publicTour';
import { shareUrl } from '../lib/share';
import { TourPlayer } from '../viewer/TourPlayer';
import { LoadingVeil } from '../viewer/ViewerChrome';
import { NoScenes, TourUnavailable } from './PublicTour';

/** Chrome-less page meant to live inside an <iframe> on other sites. */
export default function EmbedTour() {
  const { shareId = '' } = useParams();
  const query = usePublicTour(shareId, true);
  const tour = query.data;
  const view = useViewerParams(tour);
  useDocumentTitle(tour?.title);
  useViewPing(shareId, !!tour && tour.scenes.length > 0);

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-ink-950 text-white">
      {query.isPending ? (
        <LoadingVeil label="Loading tour…" fullscreen />
      ) : query.isError || !tour ? (
        <TourUnavailable error={query.error} compact />
      ) : tour.scenes.length === 0 ? (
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
        >
          {view.ui && (
            <a
              href={shareUrl(shareId)}
              target="_blank"
              rel="noopener noreferrer"
              data-viewer-ui
              className="viewer-glass absolute right-3 top-[4.35rem] z-[2] rounded-full px-2.5 py-1 text-[11px] text-stone-200 transition hover:bg-black/55 sm:right-4"
            >
              {BRAND.name} ↗
            </a>
          )}
        </TourPlayer>
      )}
    </div>
  );
}
