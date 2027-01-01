import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BRAND, SAMPLE_TOURS, sampleDemoEmbedSrc } from '../config';

/** Full-screen row house and villa tours. No other sample experience is offered here. */
export default function Demo() {
  const [key, setKey] = useState<(typeof SAMPLE_TOURS)[number]['key']>(SAMPLE_TOURS[0].key);
  const [ready, setReady] = useState(false);
  const sample = SAMPLE_TOURS.find((tour) => tour.key === key) ?? SAMPLE_TOURS[0];

  useEffect(() => {
    setReady(false);
  }, [sample.shareId]);

  useEffect(() => {
    document.title = `${sample.title} · ${BRAND.name}`;
    return () => {
      document.title = BRAND.name;
    };
  }, [sample.title]);

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-ink-950">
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
        src={sampleDemoEmbedSrc(sample.shareId)}
        className={`relative h-full w-full overscroll-none border-0 transition duration-700 ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
        allow="fullscreen; gyroscope; accelerometer; xr-spatial-tracking"
        allowFullScreen
        onLoad={() => setReady(true)}
      />
      <div className="pointer-events-none absolute left-3 top-[5.35rem] z-[2] flex flex-col items-start gap-2 sm:left-4">
        <Link
          to="/"
          className="viewer-glass pointer-events-auto rounded-full px-3 py-1.5 text-[11px] font-medium text-stone-200 transition hover:bg-black/55"
        >
          ← {BRAND.name}
        </Link>
        <div
          className="viewer-glass pointer-events-auto flex flex-wrap gap-1 rounded-full p-1"
          role="tablist"
          aria-label="Sample tours"
        >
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
                    : 'text-stone-200 hover:bg-white/10 hover:text-white'
                }`}
                onClick={() => setKey(tour.key)}
              >
                {tour.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
