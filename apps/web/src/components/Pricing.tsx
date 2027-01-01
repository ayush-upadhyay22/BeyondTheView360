import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { BillingTerm, PlanDTO } from '@btv/shared';
import { Spinner } from './feedback';
import { PlanIncludes, PlanPrice, TermToggle } from './subscription';
import { useMe } from '../lib/auth';
import { commonTerms } from '../lib/format';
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
    a: 'Tours and scenes are counted per account and reset every month on your billing date. Where a plan lists scenes across all tours, the monthly total is shared by all your tours, so one big project can use more of it. Any extra tours or scenes we grant you apply every month.',
  },
  {
    q: 'How long can I edit a tour?',
    a: 'Each tour stays editable for the period shown on your plan after you create it. After that it is frozen: it stays online and viewable, but can no longer be changed. Contact us if you need to edit a frozen tour and we will reopen it.',
  },
  {
    q: 'Is GST included in the plan price?',
    a: 'No. The prices shown are exclusive of GST. GST is extra and is added when you pay.',
  },
];

function PricingCard({
  plan,
  signedIn,
  months,
}: {
  plan: PlanDTO;
  signedIn: boolean;
  months: BillingTerm;
}) {
  return (
    <li className="card flex flex-col p-6" aria-label={plan.name}>
      <h3 className="text-lg font-semibold">{plan.name}</h3>
      <PlanPrice plan={plan} months={months} className="text-4xl" />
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

/** Public plan catalogue for the home page. Keeps the section if the plans cannot load. */
export function Pricing() {
  const plans = usePlans();
  const me = useMe();
  const signedIn = !!me.data;
  const [chosen, setChosen] = useState<BillingTerm>(1);
  const terms = commonTerms(plans.data ?? []);
  const months = terms.includes(chosen) ? chosen : 1;
  const catalogue = plans.data ?? [];
  const unavailable = plans.isError || (!plans.isPending && catalogue.length === 0);

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-24 pb-24">
      <div className="mx-auto max-w-6xl px-4">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="pricing-title"
            className="font-display text-4xl font-semibold tracking-tight sm:text-5xl"
          >
            Simple pricing
          </h2>
          <p className="mt-3 text-slate-300">
            Every account starts with a free trial, no card needed. Prices are exclusive of GST. GST
            is extra.
          </p>
        </div>

        {plans.isPending ? (
          <div className="grid place-items-center py-16">
            <Spinner size={28} />
          </div>
        ) : unavailable ? (
          <p className="mt-8 text-center text-sm text-slate-400">
            Plans could not be loaded right now. You can still start a free trial.
          </p>
        ) : (
          <>
            <div className="mt-8 text-center">
              <TermToggle terms={terms} value={months} onChange={setChosen} plans={catalogue} />
            </div>
            <ul
              className={`mx-auto mt-8 grid gap-5 sm:grid-cols-2 ${
                catalogue.length > 2 ? 'max-w-6xl lg:grid-cols-3' : 'max-w-3xl'
              }`}
            >
              {catalogue.map((p) => (
                <PricingCard key={p.key} plan={p} signedIn={signedIn} months={months} />
              ))}
            </ul>
          </>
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
