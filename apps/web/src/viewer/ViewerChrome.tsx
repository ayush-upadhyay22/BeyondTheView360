import { useEffect, useRef, type ReactNode } from 'react';
import type { HotspotDTO, ViewerSceneDTO } from '@btv/shared';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  HelpIcon,
  PlayIcon,
  StopIcon,
} from '../components/icons';

export function TitleChip({ title, sceneName }: { title: string; sceneName?: string }) {
  return (
    <div
      data-viewer-ui
      className="viewer-glass pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[2] max-w-[8rem] animate-fade-up rounded-2xl px-3 py-2 sm:left-4 sm:top-4 sm:max-w-[min(22rem,calc(50%-5rem))] sm:px-3.5 sm:py-2.5"
    >
      <h1 className="truncate font-display text-lg font-semibold tracking-tight text-stone-50 sm:text-xl">
        {title}
      </h1>
      {sceneName && <p className="truncate text-xs text-stone-300/90">{sceneName}</p>}
    </div>
  );
}

export function CompassChip({ heading, degrees }: { heading: number; degrees: number }) {
  return (
    <div
      className="viewer-glass absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[2] grid h-12 w-12 place-items-center rounded-full sm:right-4 sm:top-4"
      role="img"
      aria-label={`Compass: facing ${degrees} degrees from north`}
    >
      <div className="relative h-9 w-9" style={{ transform: `rotate(${-heading}deg)` }}>
        <span className="absolute left-1/2 top-0 -translate-x-1/2 text-[10px] font-bold text-ember-300">
          N
        </span>
        <span className="absolute left-1/2 top-3 h-3 w-0.5 -translate-x-1/2 rounded bg-ember-300" />
      </div>
    </div>
  );
}

export function WalkButton({ guided, onToggle }: { guided: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      data-viewer-ui
      data-walk-button
      aria-pressed={guided}
      onClick={onToggle}
      className={`viewer-glass absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-[2] flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition duration-200 hover:scale-[1.02] sm:top-4 ${
        guided
          ? 'border-ember-300/50 bg-ember-400 text-ink-950 hover:bg-ember-300'
          : 'text-white hover:bg-black/55'
      }`}
    >
      {guided ? <StopIcon size={16} /> : <PlayIcon size={16} />}
      <span className="hidden sm:inline">{guided ? 'Stop' : 'Walk through'}</span>
      <span className="sm:hidden">{guided ? 'Stop' : 'Walk'}</span>
    </button>
  );
}

export function ControlRail({
  dockOpen,
  dockPresent = false,
  children,
}: {
  dockOpen: boolean;
  dockPresent?: boolean;
  children: ReactNode;
}) {
  const lift = dockOpen
    ? 'bottom-[9.5rem]'
    : dockPresent
      ? 'bottom-[3.6rem]'
      : 'bottom-[max(0.85rem,env(safe-area-inset-bottom))]';
  return (
    <div
      data-viewer-ui
      className={`viewer-glass absolute right-3 z-[2] flex max-w-[calc(100vw-1.5rem)] flex-row flex-wrap-reverse justify-end gap-0.5 rounded-[1.75rem] p-1 sm:right-4 sm:max-w-none sm:flex-col sm:flex-nowrap ${lift}`}
    >
      {children}
    </div>
  );
}

export function SceneDock({
  scenes,
  currentId,
  open,
  onToggle,
  onSelect,
}: {
  scenes: ViewerSceneDTO[];
  currentId?: string;
  open: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
}) {
  return (
    <nav
      data-viewer-ui
      aria-label="Scenes"
      className="absolute inset-x-0 bottom-0 z-[2] flex flex-col items-center px-3 pb-[max(0.7rem,env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        className="viewer-glass mb-1.5 flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-medium tracking-wide text-stone-200 transition hover:bg-black/55"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={open ? 'Hide scene list' : 'Show scene list'}
      >
        Rooms
        {open ? <ChevronDownIcon size={14} /> : <ChevronUpIcon size={14} />}
      </button>
      {open && (
        <ul className="viewer-glass flex max-w-[min(100%,46rem)] animate-fade-up gap-2 overflow-x-auto rounded-[1.4rem] p-2">
          {scenes.map((s) => {
            const current = s.id === currentId;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={current ? 'true' : undefined}
                  aria-label={`Go to ${s.name}`}
                  className={`group block w-[5.75rem] overflow-hidden rounded-xl border text-left transition duration-200 hover:scale-[1.03] sm:w-28 ${
                    current
                      ? 'border-ember-400 shadow-[0_0_0_1px_rgba(232,196,122,0.45)]'
                      : 'border-white/10 hover:border-white/35'
                  }`}
                >
                  {s.thumbUrl ? (
                    <img
                      src={s.thumbUrl}
                      alt=""
                      className="h-12 w-full object-cover sm:h-14"
                      loading="lazy"
                    />
                  ) : (
                    <div className="h-12 w-full bg-ink-700 sm:h-14" />
                  )}
                  <span
                    className={`block truncate px-2 py-1 text-[11px] ${
                      current ? 'bg-ember-400/15 text-ember-200' : 'bg-black/45 text-stone-200'
                    }`}
                  >
                    {s.name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}

export function OnboardingHint({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-[42%] z-[3] flex justify-center px-4"
      aria-hidden="true"
    >
      <p className="animate-hint-float rounded-full border border-white/20 bg-black/70 px-4 py-2 text-sm tracking-wide text-stone-50 shadow-xl backdrop-blur-xl">
        Drag to explore 360°
      </p>
    </div>
  );
}

export function LoadingVeil({
  label,
  fullscreen = false,
}: {
  label: string;
  fullscreen?: boolean;
}) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-[4] grid place-items-center ${
        fullscreen ? 'bg-ink-950/80' : ''
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="viewer-glass flex items-center gap-3 rounded-full px-4 py-2.5">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-ember-300/30 border-t-ember-300" />
        <span className="text-xs tracking-wide text-stone-200">{label}</span>
      </div>
    </div>
  );
}

export function InfoCard({ hotspot, onClose }: { hotspot: HotspotDTO; onClose: () => void }) {
  return (
    <div
      data-viewer-ui
      role="dialog"
      aria-modal="false"
      aria-labelledby="hotspot-info-title"
      className="viewer-glass absolute inset-x-3 bottom-[8.25rem] z-10 mx-auto max-w-md animate-fade-up rounded-3xl p-4 sm:bottom-auto sm:left-auto sm:right-20 sm:top-24 sm:mx-0 sm:w-80"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 id="hotspot-info-title" className="text-base font-semibold text-stone-50">
          {hotspot.title}
        </h2>
        <button
          type="button"
          className="grid h-9 w-9 place-items-center rounded-full text-stone-400 transition hover:bg-white/10 hover:text-white"
          onClick={onClose}
          aria-label="Close"
          autoFocus
        >
          <CloseIcon size={18} />
        </button>
      </div>
      {hotspot.imageUrl && (
        <img
          src={hotspot.imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          className="mb-3 max-h-48 w-full rounded-2xl object-cover"
        />
      )}
      {hotspot.text && (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-stone-300">{hotspot.text}</p>
      )}
    </div>
  );
}

export function HelpSheet({
  open,
  title,
  description,
  onClose,
}: {
  open: boolean;
  title?: string;
  description?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      data-viewer-ui
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="viewer-help-title"
      className="m-auto w-[min(28rem,calc(100%-1.5rem))] rounded-3xl border border-white/15 bg-ink-950/90 p-0 text-stone-100 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ember-300">
                How to look around
              </p>
              <h2 id="viewer-help-title" className="mt-1 font-display text-2xl font-semibold">
                {title ?? 'This tour'}
              </h2>
            </div>
            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-full text-stone-400 transition hover:bg-white/10 hover:text-white"
              onClick={onClose}
              aria-label="Close"
            >
              <CloseIcon size={18} />
            </button>
          </div>
          {description && (
            <p className="mb-4 text-sm leading-relaxed text-stone-300">{description}</p>
          )}
          <ul className="space-y-2 text-sm text-stone-300">
            <li>Drag or swipe to look around. Pinch, scroll, or use + / − to zoom.</li>
            <li>Tap a pulsing ring to walk into another room or open a note.</li>
            <li>Use the room dock to jump anywhere in one tap.</li>
            <li>Arrow keys look around. Escape closes this panel.</li>
          </ul>
        </div>
      )}
    </dialog>
  );
}

export function HelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      data-viewer-ui
      className="viewer-btn"
      onClick={onClick}
      aria-label="How to use this tour"
    >
      <HelpIcon />
    </button>
  );
}
