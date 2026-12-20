import { useState, type FormEvent } from 'react';
import {
  DEFAULT_PROJECT_EDITABLE_MONTHS,
  MAX_UPLOAD_BYTES,
  MIN_UPLOAD_BYTES,
  type AdminPlanDTO,
  type PlanFeature,
} from '@btv/shared';
import { Dialog } from '../../components/Dialog';
import { ErrorState, InlineError, Spinner } from '../../components/feedback';
import { PlusIcon } from '../../components/icons';
import { useAdminPlans, useCreatePlan, useDeletePlan, useUpdatePlan } from '../../lib/admin';
import { errorMessage } from '../../lib/api';
import { FEATURE_LIST, formatPrice, planLimitLines } from '../../lib/format';

const MB = 1024 * 1024;

interface FormState {
  key: string;
  name: string;
  description: string;
  price: string;
  price3: string;
  price12: string;
  list1: string;
  list3: string;
  list12: string;
  currency: string;
  maxTours: string;
  maxScenesPerTour: string;
  maxTotalScenes: string;
  maxUploadMb: string;
  editableMonths: string;
  features: PlanFeature[];
  isPublic: boolean;
  sortOrder: string;
}

const EMPTY: FormState = {
  key: '',
  name: '',
  description: '',
  price: '0',
  price3: '',
  price12: '',
  list1: '',
  list3: '',
  list12: '',
  currency: 'USD',
  maxTours: '10',
  maxScenesPerTour: '',
  maxTotalScenes: '30',
  maxUploadMb: '25',
  editableMonths: String(DEFAULT_PROJECT_EDITABLE_MONTHS),
  features: [],
  isPublic: true,
  sortOrder: '50',
};

function fromPlan(p: AdminPlanDTO): FormState {
  return {
    key: p.key,
    name: p.name,
    description: p.description,
    price: String(p.priceMonthlyCents / 100),
    price3: p.termPrices['3'] ? String(p.termPrices['3'] / 100) : '',
    price12: p.termPrices['12'] ? String(p.termPrices['12'] / 100) : '',
    list1: p.listPrices['1'] ? String(p.listPrices['1'] / 100) : '',
    list3: p.listPrices['3'] ? String(p.listPrices['3'] / 100) : '',
    list12: p.listPrices['12'] ? String(p.listPrices['12'] / 100) : '',
    currency: p.currency,
    maxTours: String(p.limits.maxTours),
    // With a pooled cap the per-tour limit is usually the same number; show it as "same as total".
    maxScenesPerTour:
      p.limits.maxTotalScenes && p.limits.maxScenesPerTour >= p.limits.maxTotalScenes
        ? ''
        : String(p.limits.maxScenesPerTour),
    maxTotalScenes: p.limits.maxTotalScenes ? String(p.limits.maxTotalScenes) : '',
    maxUploadMb: String(p.limits.maxUploadBytes / MB),
    editableMonths: String(p.limits.projectEditableMonths ?? DEFAULT_PROJECT_EDITABLE_MONTHS),
    features: p.features,
    isPublic: p.isPublic,
    sortOrder: String(p.sortOrder),
  };
}

/** Form text -> API body (the server validates again and reports anything out of range). */
function toBody(f: FormState) {
  return {
    name: f.name.trim(),
    description: f.description.trim(),
    priceMonthlyCents: Math.round((Number(f.price) || 0) * 100),
    termPrices: {
      ...(Number(f.price3) > 0 ? { '3': Math.round(Number(f.price3) * 100) } : {}),
      ...(Number(f.price12) > 0 ? { '12': Math.round(Number(f.price12) * 100) } : {}),
    },
    listPrices: {
      ...(Number(f.list1) > 0 ? { '1': Math.round(Number(f.list1) * 100) } : {}),
      ...(Number(f.list3) > 0 ? { '3': Math.round(Number(f.list3) * 100) } : {}),
      ...(Number(f.list12) > 0 ? { '12': Math.round(Number(f.list12) * 100) } : {}),
    },
    currency: f.currency.trim().toUpperCase(),
    limits: {
      maxTours: Math.round(Number(f.maxTours)),
      // Blank "per tour" = no separate per-tour limit, i.e. as many as the total allows.
      maxScenesPerTour: Math.round(Number(f.maxScenesPerTour) || Number(f.maxTotalScenes)),
      ...(Number(f.maxTotalScenes) > 0
        ? { maxTotalScenes: Math.round(Number(f.maxTotalScenes)) }
        : {}),
      maxUploadBytes: Math.round(Number(f.maxUploadMb) * MB),
      projectEditableMonths:
        Math.round(Number(f.editableMonths)) || DEFAULT_PROJECT_EDITABLE_MONTHS,
    },
    features: f.features,
    isPublic: f.isPublic,
    sortOrder: Math.round(Number(f.sortOrder) || 0),
  };
}

function PlanForm({
  plan,
  onDone,
}: {
  /** Undefined when creating. */
  plan?: AdminPlanDTO;
  onDone: () => void;
}) {
  const [f, setF] = useState<FormState>(plan ? fromPlan(plan) : EMPTY);
  const create = useCreatePlan();
  const update = useUpdatePlan();
  const mutation = plan ? update : create;
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = toBody(f);
    if (plan) update.mutate({ key: plan.key, ...body }, { onSuccess: onDone });
    else create.mutate({ key: f.key.trim().toLowerCase(), ...body }, { onSuccess: onDone });
  }

  const num = (id: string, label: string, key: keyof FormState, extra: object = {}) => (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="decimal"
        required
        value={f[key] as string}
        onChange={(e) => set(key, e.target.value as never)}
        {...extra}
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-5 text-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="p-name">
            Name
          </label>
          <input
            id="p-name"
            className="input"
            required
            maxLength={60}
            value={f.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Pro"
          />
        </div>
        <div>
          <label className="label" htmlFor="p-key">
            Key
          </label>
          <input
            id="p-key"
            className="input font-mono"
            required
            disabled={!!plan}
            pattern="[a-z][a-z0-9_\-]{1,31}"
            title="2–32 lowercase letters, digits, - or _, starting with a letter"
            value={f.key}
            onChange={(e) => set('key', e.target.value)}
            placeholder="pro"
          />
          <p className="mt-1 text-xs text-slate-500">
            {plan ? 'The key cannot be changed.' : 'Internal id. Cannot be changed later.'}
          </p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="p-desc">
            Description
          </label>
          <input
            id="p-desc"
            className="input"
            maxLength={300}
            value={f.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="One line shown on the Plans page"
          />
        </div>
      </div>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="label">Price (display only; charged outside the app for now)</legend>
        {num('p-price', 'Per month', 'price', { min: 0, step: '0.01' })}
        {num('p-price3', '3 months (optional)', 'price3', {
          min: 0,
          step: '0.01',
          required: false,
        })}
        {num('p-price12', '12 months (optional)', 'price12', {
          min: 0,
          step: '0.01',
          required: false,
        })}
        <div>
          <label className="label" htmlFor="p-cur">
            Currency
          </label>
          <input
            id="p-cur"
            className="input"
            required
            maxLength={3}
            value={f.currency}
            onChange={(e) => set('currency', e.target.value)}
          />
        </div>
        {num('p-order', 'Sort order', 'sortOrder', { min: 0, max: 1000, step: 1 })}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="label">
          Original prices (struck through, for an “X% off” offer; leave empty for none)
        </legend>
        {num('p-list1', 'Per month', 'list1', { min: 0, step: '0.01', required: false })}
        {num('p-list3', '3 months', 'list3', { min: 0, step: '0.01', required: false })}
        {num('p-list12', '12 months', 'list12', { min: 0, step: '0.01', required: false })}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="label">
          Limits (tour and scene counts reset every month on the billing day; the image size limit
          is enforced but not shown to customers)
        </legend>
        {num('p-tours', 'New tours per month', 'maxTours', { min: 1, max: 100000, step: 1 })}
        {num('p-total', 'New scenes per month (all tours)', 'maxTotalScenes', {
          min: 1,
          max: 1000000,
          step: 1,
          required: !f.maxScenesPerTour,
        })}
        {num('p-scenes', 'Max scenes per tour (optional)', 'maxScenesPerTour', {
          min: 1,
          max: 1000000,
          step: 1,
          required: !f.maxTotalScenes,
        })}
        {num('p-mb', 'Max image size (MB)', 'maxUploadMb', {
          min: MIN_UPLOAD_BYTES / MB,
          max: MAX_UPLOAD_BYTES / MB,
          step: 1,
        })}
        {num('p-editable', 'Tour editable for (months), then frozen', 'editableMonths', {
          min: 1,
          max: 120,
          step: 1,
        })}
      </fieldset>

      <fieldset>
        <legend className="label">Features</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {FEATURE_LIST.map((feature) => (
            <label
              key={feature.key}
              className="flex items-start gap-2 rounded-lg border border-ink-700 p-2.5"
            >
              <input
                type="checkbox"
                className="mt-0.5 accent-brand-500"
                checked={f.features.includes(feature.key)}
                onChange={(e) =>
                  set(
                    'features',
                    e.target.checked
                      ? [...f.features, feature.key]
                      : f.features.filter((x) => x !== feature.key),
                  )
                }
              />
              <span>
                {feature.label}
                <span className="block text-xs text-slate-500">{feature.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 accent-brand-500"
          checked={f.isPublic}
          disabled={plan?.isSystem}
          onChange={(e) => set('isPublic', e.target.checked)}
        />
        <span>
          Show on the Plans page
          <span className="block text-xs text-slate-500">
            {plan?.isSystem
              ? 'The trial plan is given automatically and cannot be chosen by users.'
              : 'Hidden plans can still be assigned to users from this dashboard.'}
          </span>
        </span>
      </label>

      {plan && plan.userCount > 0 && (
        <p className="rounded-lg bg-ink-800 px-3 py-2 text-xs text-slate-300">
          {plan.userCount} user{plan.userCount === 1 ? ' is' : 's are'} on this plan. Changes apply
          to them immediately.
        </p>
      )}
      {mutation.isError && <InlineError>{errorMessage(mutation.error)}</InlineError>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving…' : plan ? 'Save plan' : 'Create plan'}
        </button>
      </div>
    </form>
  );
}

export default function AdminPlans() {
  const plans = useAdminPlans();
  const remove = useDeletePlan();
  const [editing, setEditing] = useState<AdminPlanDTO | 'new' | null>(null);

  function confirmDelete(p: AdminPlanDTO) {
    if (window.confirm(`Delete the “${p.name}” plan? This cannot be undone.`)) {
      remove.mutate(p.key);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Plans</h1>
          <p className="text-sm text-slate-400">
            Limits and features apply to every user on the plan as soon as you save.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <PlusIcon size={16} /> New plan
        </button>
      </div>

      {remove.isError && <InlineError>{errorMessage(remove.error)}</InlineError>}

      {plans.isPending ? (
        <div className="grid place-items-center py-16">
          <Spinner size={28} />
        </div>
      ) : plans.isError ? (
        <ErrorState message={errorMessage(plans.error)} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {plans.data.map((p) => (
            <li key={p.key} className="card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{p.name}</h2>
                  <p className="font-mono text-xs text-slate-500">{p.key}</p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  {p.isSystem && (
                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-200">
                      System
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      p.isPublic
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {p.isPublic ? 'Public' : 'Hidden'}
                  </span>
                </div>
              </div>
              <p className="text-sm">
                <span className="text-xl font-semibold">
                  {formatPrice(p.priceMonthlyCents, p.currency)}
                </span>
                {p.priceMonthlyCents > 0 && <span className="text-slate-400"> / month</span>}
                {p.listPrices['1'] && p.listPrices['1'] > p.priceMonthlyCents && (
                  <span className="ml-2 text-xs text-slate-500 line-through">
                    {formatPrice(p.listPrices['1'], p.currency)}
                  </span>
                )}
                {(['3', '12'] as const).map(
                  (t) =>
                    p.termPrices[t] && (
                      <span key={t} className="ml-3 text-slate-300">
                        {formatPrice(p.termPrices[t]!, p.currency)}
                        <span className="text-slate-400"> / {t} mo</span>
                      </span>
                    ),
                )}
                <span className="ml-3 text-slate-400">
                  {p.userCount} user{p.userCount === 1 ? '' : 's'}
                </span>
              </p>
              <ul className="space-y-0.5 text-sm text-slate-300">
                {planLimitLines(p, { withUploadSize: true }).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="text-xs text-slate-400">
                {p.features.length
                  ? FEATURE_LIST.filter((f) => p.features.includes(f.key))
                      .map((f) => f.label)
                      .join(' · ')
                  : 'No extra features'}
              </p>
              <div className="mt-auto flex gap-2 pt-2">
                <button
                  type="button"
                  className="btn-secondary flex-1"
                  onClick={() => setEditing(p)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={p.isSystem || p.userCount > 0 || remove.isPending}
                  title={
                    p.isSystem
                      ? 'System plans cannot be deleted'
                      : p.userCount > 0
                        ? 'Move its users to another plan first, or hide the plan'
                        : undefined
                  }
                  onClick={() => confirmDelete(p)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New plan' : `Edit ${editing?.name ?? ''}`}
        wide
      >
        {editing && (
          <PlanForm
            key={editing === 'new' ? 'new' : editing.key}
            plan={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
