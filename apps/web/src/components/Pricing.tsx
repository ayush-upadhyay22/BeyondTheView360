import { Link } from 'react-router-dom';
import type { PlanDTO } from '@btv/shared';
import { Spinner } from './feedback';
import { PlanIncludes } from './subscription';
import { useMe } from '../lib/auth';
import { formatPrice } from '../lib/format';
import { usePlans } from '../lib/subscription';

const FAQ = [
  {
    q: 'How does the free trial work?',
    a: 'Create an account and start building straight away. No card is needed. The trial gives you full access for a limited time so you can try the editor with your own panoramas.',
  },
  {
    q: 'What happens when my trial or plan ends?',
    a: 'Your tours are not deleted. They stay visible to you, but become read-only until you choose a plan: you can look at and delete them, not create or edit.',
  },
  {
    q: 'How do I switch plans?',
    a: 'Pick a plan on the Plans page after you sign in. We activate it for you, and your new limits and features apply straight away.',
  },
  {
    q: 'Do the limits apply to every tour?',
    a: 'Tours and scenes per tour are counted per account. The image size limit applies to each uploaded panorama.',
  },
];

function PricingCard({ plan, signedIn }: { plan: PlanDTO; signedIn: boolean }) {
  return (
    <li className="card flex flex-col p-6" aria-label={plan.name}>
      <h3 className="text-lg font-semibold">{plan.name}</h3>
      <p className="mt-2">
        <span className="text-4xl font-semibold">
          {formatPrice(plan.priceMonthlyCents, plan.currency)}
        </span>
        {plan.priceMonthlyCents > 0 && <span className="text-sm text-slate-400"> / month</span>}
      </p>
      {plan.description && <p className="mt-2 text-sm text-slate-400">{plan.description}</p>}
      <div className="mt-5">
        <PlanIncludes plan={plan} />
      </div>
      <div className="mt-auto pt-6">
        <Link
          to={signedIn ? '/app/plans' : '/signup'}
          className="btn-primary w-full"
          aria-label={`${signedIn ? 'Choose' : 'Start free trial with'} ${plan.name}`}
        >
          {signedIn ? `Choose ${plan.name}` : 'Start free trial'}
        </Link>
      </div>
    </li>
  );
}

/** Public plan catalogue for the home page. Quietly hides itself if the plans cannot load. */
export function Pricing() {
  const plans = usePlans();
  const me = useMe();
  const signedIn = !!me.data;

  if (plans.isError || (plans.data && plans.data.length === 0)) return null;

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 pb-24">
      <div className="mx-auto max-w-6xl px-4">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="pricing-title" className="text-3xl font-bold tracking-tight">
            Simple pricing
          </h2>
          <p className="mt-3 text-slate-300">
            Every account starts with a free trial, no card needed. Pick a plan when you are ready
            to keep publishing.
          </p>
        </div>

        {plans.isPending ? (
          <div className="grid place-items-center py-16">
            <Spinner size={28} />
          </div>
        ) : (
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {plans.data.map((p) => (
              <PricingCard key={p.key} plan={p} signedIn={signedIn} />
            ))}
          </ul>
        )}

        <div className="mx-auto mt-14 max-w-3xl">
          <h3 className="mb-4 text-center text-lg font-semibold">Questions</h3>
          <div className="space-y-2">
            {FAQ.map((item) => (
              <details key={item.q} className="card group px-5 py-3">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-3">
                    {item.q}
                    <span
                      className="text-slate-400 transition group-open:rotate-45"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
