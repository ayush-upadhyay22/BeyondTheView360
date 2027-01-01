import type { SceneDTO, TourDTO } from '@btv/shared';
import { tidySceneName, type TourPlan } from '../lib/tourBrief';

export type CoachAction = 'upload' | 'link' | 'publish' | 'share' | 'doors';

export function nextCoachStep(
  tour: TourDTO,
  scenes: SceneDTO[],
): { title: string; detail: string; action: CoachAction } {
  const ready = scenes.filter((scene) => scene.status === 'ready');
  const processing = scenes.some((scene) => scene.status !== 'ready' && scene.status !== 'failed');
  if (scenes.length === 0) {
    return {
      title: 'Upload the rooms in walk order',
      detail: 'Start at the entrance. Each new photo is linked to the previous room automatically.',
      action: 'upload',
    };
  }
  if (processing) {
    return {
      title: 'Photos are being prepared',
      detail: 'You can keep uploading. The viewer opens each room as soon as it is ready.',
      action: 'upload',
    };
  }
  const linked = ready.filter((scene) => scene.hotspots.some((hotspot) => hotspot.kind === 'next'));
  if (ready.length > 1 && linked.length < ready.length - 1) {
    return {
      title: 'Connect the rooms',
      detail:
        'Link the scenes in list order, then drag each arrow onto the doorway it leads through.',
      action: 'link',
    };
  }
  if (tour.visibility === 'private') {
    return {
      title: 'Publish when the walk feels right',
      detail: 'Switch the tour to unlisted so anyone with the link can visit, then share it.',
      action: 'publish',
    };
  }
  if (ready.length > 1) {
    return {
      title: 'Place the doorways',
      detail: 'Drag each arrow onto the door a visitor should walk through, then share the tour.',
      action: 'doors',
    };
  }
  return {
    title: 'Share the tour',
    detail:
      'Copy the link or download the QR code. The same QR is reused the next time you open Share.',
    action: 'share',
  };
}

export function EditorCoach({
  tour,
  scenes,
  plan,
  onLink,
  onPublish,
  onShare,
  onTidyNames,
}: {
  tour: TourDTO;
  scenes: SceneDTO[];
  plan: TourPlan | null;
  onLink: () => void;
  onPublish: () => void;
  onShare: () => void;
  onTidyNames: () => void;
}) {
  const step = nextCoachStep(tour, scenes);
  const messy = scenes.some((scene) => tidySceneName(scene.name) !== scene.name);
  const steps = [
    { id: 'upload', label: 'Upload', done: scenes.length > 0 },
    {
      id: 'link',
      label: 'Connect',
      done:
        scenes.length < 2 ||
        step.action === 'publish' ||
        step.action === 'doors' ||
        step.action === 'share',
    },
    { id: 'publish', label: 'Publish', done: tour.visibility !== 'private' },
    { id: 'share', label: 'Share', done: false },
  ];

  return (
    <section
      className="space-y-3 rounded-2xl border border-ember-400/20 bg-ember-400/5 p-3"
      aria-labelledby="coach-heading"
    >
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ember-400">
          Tour assistant
        </p>
        <h2 id="coach-heading" className="mt-1 text-sm font-semibold text-stone-50">
          {step.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{step.detail}</p>
      </div>
      <ol className="grid grid-cols-4 gap-1 text-center text-[10px] uppercase tracking-wide text-slate-500">
        {steps.map((item) => (
          <li
            key={item.id}
            className={`rounded-full px-1 py-1 ${item.done ? 'bg-ember-400/20 text-ember-300' : 'bg-ink-800'}`}
          >
            {item.label}
          </li>
        ))}
      </ol>
      {plan && plan.rooms.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-300">Shot list</p>
          <ol className="mt-1 space-y-0.5 text-xs text-slate-400">
            {plan.rooms.map((room, index) => {
              const captured = scenes.some(
                (scene) => scene.name.toLowerCase() === room.toLowerCase(),
              );
              return (
                <li key={room} className={captured ? 'text-emerald-300' : undefined}>
                  {index + 1}. {room}
                  {captured ? ' · added' : ''}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {step.action === 'link' && (
          <button type="button" className="btn-primary w-full text-xs" onClick={onLink}>
            Link scenes in order
          </button>
        )}
        {step.action === 'publish' && (
          <button type="button" className="btn-primary w-full text-xs" onClick={onPublish}>
            Make unlisted and share
          </button>
        )}
        {(step.action === 'share' || step.action === 'doors') && (
          <button type="button" className="btn-secondary w-full text-xs" onClick={onShare}>
            Open share options
          </button>
        )}
        {messy && (
          <button type="button" className="btn-ghost w-full text-xs" onClick={onTidyNames}>
            Tidy room names
          </button>
        )}
      </div>
    </section>
  );
}
