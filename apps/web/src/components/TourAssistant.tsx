import { useMemo, useState, type FormEvent } from 'react';
import { parseTourBrief, type TourPlan } from '../lib/tourBrief';

const EXAMPLES = [
  '20x50 row house, walk from entrance to hall, kitchen, bedroom and garden',
  'Villa: hall, dining, kitchen, master bedroom and floor plan rooms',
];

export function TourAssistant({
  initialBrief = '',
  actionLabel,
  busy = false,
  disabled = false,
  onPlan,
}: {
  initialBrief?: string;
  actionLabel: string;
  busy?: boolean;
  disabled?: boolean;
  onPlan: (plan: TourPlan) => void;
}) {
  const [brief, setBrief] = useState(initialBrief);
  const [plan, setPlan] = useState<TourPlan | null>(() =>
    initialBrief.trim() ? parseTourBrief(initialBrief) : null,
  );

  const canDraft = brief.trim().length >= 8;

  function draft(e?: FormEvent) {
    e?.preventDefault();
    if (!canDraft) return;
    setPlan(parseTourBrief(brief));
  }

  const rooms = useMemo(() => plan?.rooms ?? [], [plan]);

  return (
    <section className="card space-y-4 p-5" aria-labelledby="assistant-heading">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ember-400">
          Tour assistant
        </p>
        <h2 id="assistant-heading" className="mt-1 font-display text-2xl font-semibold">
          Describe the space. Get the walk.
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Say what the property is and which rooms a visitor should see. The assistant drafts the
          tour name and the photo order for you.
        </p>
      </div>

      <form onSubmit={draft} className="space-y-3">
        <label className="label" htmlFor="tour-brief">
          What should this tour show?
        </label>
        <textarea
          id="tour-brief"
          className="input min-h-[6.5rem] resize-y"
          placeholder="e.g. 20x50 row house, walk from entrance to hall, kitchen, bedroom and garden"
          maxLength={600}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-left text-xs text-slate-300 hover:border-ember-400/40 hover:text-white"
              onClick={() => {
                setBrief(example);
                setPlan(parseTourBrief(example));
              }}
            >
              {example}
            </button>
          ))}
        </div>
        <button type="submit" className="btn-secondary" disabled={!canDraft}>
          Draft the walk-through
        </button>
      </form>

      {plan && (
        <div className="space-y-3 rounded-2xl border border-ember-400/20 bg-ember-400/5 p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Suggested tour</p>
            <p className="mt-1 text-lg font-semibold">{plan.title}</p>
          </div>
          <ol className="space-y-1.5 text-sm text-slate-200">
            {rooms.map((room, index) => (
              <li key={room} className="flex gap-2">
                <span className="w-6 shrink-0 text-ember-400">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{room}</span>
              </li>
            ))}
          </ol>
          <ul className="space-y-1 text-xs leading-relaxed text-slate-400">
            {plan.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <button
            type="button"
            className="btn-primary"
            disabled={disabled || busy}
            onClick={() => onPlan(plan)}
          >
            {busy ? 'Creating…' : actionLabel}
          </button>
        </div>
      )}
    </section>
  );
}
