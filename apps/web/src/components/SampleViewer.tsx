import { useState } from 'react';
import { SAMPLE_TOURS, sampleEmbedSrc, sampleTourHref, sampleTourIsExternal } from '../config';

export function SampleViewer({ compact = false }: { compact?: boolean }) {
  const [key, setKey] = useState<(typeof SAMPLE_TOURS)[number]['key']>(SAMPLE_TOURS[0].key);
  const sample = SAMPLE_TOURS.find((tour) => tour.key === key) ?? SAMPLE_TOURS[0];
  const href = sampleTourHref(sample.shareId);
  const external = sampleTourIsExternal(sample.shareId);

  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-ink-900 shadow-[0_40px_80px_-32px_rgba(0,0,0,0.75)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sample tours">
          {SAMPLE_TOURS.map((tour) => {
            const on = tour.key === sample.key;
            return (
              <button
                key={tour.key}
                type="button"
                role="tab"
                aria-selected={on}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  on
                    ? 'bg-ember-400 text-ink-950'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                onClick={() => setKey(tour.key)}
              >
                {tour.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-400">{sample.blurb}</p>
      </div>
      <div
        className={`relative bg-ink-950 ${compact ? 'h-[min(62vh,520px)]' : 'h-[min(72vh,640px)]'}`}
      >
        <iframe
          key={sample.shareId}
          title={`${sample.title} sample tour`}
          src={sampleEmbedSrc(sample.shareId)}
          className="h-full w-full border-0"
          allow="fullscreen; gyroscope; accelerometer; xr-spatial-tracking"
          allowFullScreen
        />
      </div>
      <div className="flex justify-end border-t border-white/10 bg-ink-950/80 px-4 py-3">
        <a
          href={href}
          className="btn-secondary shrink-0 px-4 py-2 text-xs"
          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
        >
          Open {sample.label} full screen
        </a>
      </div>
    </div>
  );
}
