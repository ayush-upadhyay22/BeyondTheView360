import { useEffect, useState } from 'react';
import { SAMPLE_TOURS, sampleEmbedSrc, sampleTourHref, sampleTourIsExternal } from '../config';

export function SampleViewer({
  compact = false,
  hero = false,
}: {
  compact?: boolean;
  hero?: boolean;
}) {
  const [key, setKey] = useState<(typeof SAMPLE_TOURS)[number]['key']>(SAMPLE_TOURS[0].key);
  const [ready, setReady] = useState(false);
  const sample = SAMPLE_TOURS.find((tour) => tour.key === key) ?? SAMPLE_TOURS[0];
  const href = sampleTourHref(sample.shareId);
  const external = !hero && sampleTourIsExternal(sample.shareId);

  useEffect(() => {
    setReady(false);
  }, [sample.shareId]);

  const frame = (
    <div
      className={`relative bg-ink-950 ${hero ? 'h-full' : compact ? 'h-[min(62vh,520px)]' : 'h-[min(72vh,640px)]'}`}
    >
      <img
        src={sample.poster}
        alt=""
        className={`absolute inset-0 h-full w-full object-cover transition duration-700 ${
          ready ? 'opacity-0' : 'opacity-100'
        }`}
      />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center bg-ink-950/35">
          <p className="viewer-glass rounded-full px-4 py-2 text-xs tracking-wide text-stone-100">
            Loading the walk-through…
          </p>
        </div>
      )}
      <iframe
        key={sample.shareId}
        title={`${sample.title} sample tour`}
        src={sampleEmbedSrc(sample.shareId)}
        className={`relative h-full w-full overscroll-none border-0 transition duration-700 ${
          ready ? 'opacity-100' : 'opacity-0'
        } ${hero ? 'pointer-events-none' : ''}`}
        allow="fullscreen; gyroscope; accelerometer; xr-spatial-tracking"
        allowFullScreen
        tabIndex={hero ? -1 : undefined}
        aria-hidden={hero || undefined}
        onLoad={() => setReady(true)}
      />
    </div>
  );

  const tabs = (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sample tours">
      {SAMPLE_TOURS.map((tour) => {
        const on = tour.key === sample.key;
        return (
          <button
            key={tour.key}
            type="button"
            role="tab"
            aria-selected={on}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition duration-300 ${
              on
                ? 'bg-ember-400 text-ink-950'
                : 'bg-black/35 text-stone-200 backdrop-blur-md hover:bg-white/10 hover:text-white'
            }`}
            onClick={() => setKey(tour.key)}
          >
            {tour.label}
          </button>
        );
      })}
    </div>
  );

  if (hero) {
    return (
      <div className="absolute inset-0">
        {frame}
        <div className="pointer-events-none absolute inset-x-0 top-[4.75rem] z-[2] flex justify-center px-4">
          <div className="pointer-events-auto viewer-glass flex flex-wrap items-center gap-2 rounded-full p-1.5">
            {tabs}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-ink-950 shadow-[0_40px_80px_-32px_rgba(0,0,0,0.75)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        {tabs}
        <a
          href={href}
          className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
        >
          Open {sample.label}
        </a>
      </div>
      {frame}
      <p className="px-4 py-2.5 text-xs text-slate-400">{sample.blurb}</p>
    </div>
  );
}
