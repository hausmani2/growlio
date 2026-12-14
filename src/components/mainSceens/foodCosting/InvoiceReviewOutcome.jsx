import React from 'react';
import { Button } from 'antd';
import { formatMoney } from './invoiceApplyHelpers';

const packHint = (line) => {
  const pack = String(line?.pack_size_label || '').trim();
  const cost = formatMoney(line?.total_cost);
  if (pack && cost !== '—') return `${pack} · ${cost}`;
  if (pack) return pack;
  return cost;
};

export default function InvoiceReviewOutcome({
  snapshot,
  remaining = [],
  onReviewRemaining,
  onDone,
}) {
  const updatedCount = snapshot?.updatedCount || 0;
  const createdCount = snapshot?.createdCount || 0;
  const updatedNames = snapshot?.updatedNames || [];
  const createdNames = snapshot?.createdNames || [];
  const complete = remaining.length === 0;
  const savedOnly = Boolean(snapshot?.savedOnly);

  if (complete) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
          <p className="m-0 text-lg font-semibold text-emerald-800">
            {savedOnly
              ? '✓ Matches saved for later'
              : '✓ Changes are accounted for'}
          </p>
          <p className="mt-1 mb-0 text-sm text-emerald-800">
            {savedOnly
              ? 'No ingredient prices were changed. You can come back to this invoice any time.'
              : `${updatedCount} ingredient ${updatedCount === 1 ? 'price' : 'prices'} updated${
                  createdCount
                    ? ` · ${createdCount} ${
                        createdCount === 1
                          ? 'ingredient created and confirmed'
                          : 'ingredients created and confirmed'
                      }`
                    : ''
                }`}
          </p>
        </div>
        {savedOnly ? null : (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">What changed</p>
          <div className="space-y-2">
            {updatedNames.map((row) => (
              <div key={`u-${row.id || row.name}`} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <div>
                  <span className="font-medium text-slate-800">{row.name}</span>
                  {row.detail ? <p className="m-0 text-xs text-slate-500">{row.detail}</p> : null}
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">Updated</span>
              </div>
            ))}
            {createdNames.map((row) => (
              <div key={`c-${row.id || row.name}`} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <div>
                  <span className="font-medium text-slate-800">{row.name}</span>
                  {row.detail ? <p className="m-0 text-xs text-slate-500">{row.detail}</p> : null}
                </div>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">Created</span>
              </div>
            ))}
            {!updatedNames.length && !createdNames.length ? (
              <p className="text-sm text-slate-500">No ingredient prices changed on this pass.</p>
            ) : null}
          </div>
        </div>
        )}
        <p className="m-0 text-sm font-medium text-emerald-700">Nothing left to review.</p>
        <Button
          type="primary"
          block
          className="!h-11 !bg-[#FF8132] hover:!bg-[#EB5B00] border-none font-semibold"
          onClick={onDone}
        >
          Done — return to Menu Intelligence
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
        <p className="m-0 text-lg font-semibold text-emerald-800">
          {savedOnly
            ? '✓ Matches saved · no prices changed'
            : `✓ ${updatedCount} ${updatedCount === 1 ? 'price' : 'prices'} updated`}
        </p>
        <p className="mt-1 mb-0 text-sm text-emerald-800">
          {savedOnly
            ? 'Unmatched items are saved. Finish them now or come back later.'
            : `Matched ingredient costs are current.${
                createdCount
                  ? ` ${createdCount} new ${createdCount === 1 ? 'ingredient was' : 'ingredients were'} created.`
                  : ' No new ingredient was created.'
              }`}
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="m-0 font-semibold text-amber-900">
          {remaining.length} {remaining.length === 1 ? 'item still needs review' : 'items still need review'}
        </p>
        <p className="mt-1 mb-3 text-sm text-amber-800">
          Match {remaining.length === 1 ? 'it' : 'them'} to an existing ingredient or create {remaining.length === 1 ? 'one' : 'them'}. Unmatched items are saved. You can finish later.
        </p>
        <div className="space-y-2">
          {remaining.map((line) => (
            <div key={line.id || line.raw_name} className="rounded-lg border border-amber-200 bg-white px-3 py-2">
              <p className="m-0 font-medium text-slate-800">{line.raw_name || 'Unnamed item'}</p>
              <p className="m-0 text-xs text-slate-500">{packHint(line)}</p>
            </div>
          ))}
        </div>
      </div>

      <Button
        type="primary"
        block
        className="!h-11 !bg-[#FF8132] hover:!bg-[#EB5B00] border-none font-semibold"
        onClick={onReviewRemaining}
      >
        Review remaining {remaining.length === 1 ? 'item' : 'items'}
      </Button>
      <Button block className="!h-11 font-semibold" onClick={onDone}>
        Done for now — return to Menu Intelligence
      </Button>
    </div>
  );
}
