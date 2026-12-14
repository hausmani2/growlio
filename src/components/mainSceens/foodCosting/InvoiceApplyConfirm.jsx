import React from 'react';
import { Button, Input, InputNumber, Select } from 'antd';
import { PURCHASE_UNIT_OPTIONS, formatMoney } from './invoiceApplyHelpers';

const FieldLabel = ({ children }) => (
  <p className="mb-1.5 text-xs font-medium text-slate-500">{children}</p>
);

const WhiteField = ({ children }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-1 py-0.5">{children}</div>
);

const packHint = (line) => {
  const pack = String(line?.pack_size_label || '').trim();
  const cost = formatMoney(line?.total_cost);
  if (pack && pack !== '—' && cost !== '—') return `${pack} · ${cost}`;
  if (pack && pack !== '—') return pack;
  return cost;
};

const purchaseUnitValue = (row) =>
  row.basis?.unit ||
  row.line?.actual_weight_unit ||
  row.line?.contents_unit ||
  'case';

export default function InvoiceApplyConfirm({
  createMissing,
  rows = [],
  onPatch,
  onBack,
  onConfirm,
  applying,
}) {
  const createRows = rows.filter((row) => row.willCreate);
  const updateRows = rows.filter((row) => !row.willCreate);
  const creatingCount = createRows.filter((row) => row.createNew).length;
  const matchingCount = createRows.filter((row) => !row.createNew).length;
  const updateCount = updateRows.length + matchingCount;

  const setLine = (row, patch, extra) => onPatch(row.key, patch, extra);

  return (
    <div className="space-y-4">
      <p className="m-0 text-sm text-slate-600">
        {createMissing
          ? 'Check LIO’s proposed details before saving.'
          : 'Confirm the matched prices that will be applied.'}
      </p>

      {createRows.length ? (
        <div className="space-y-3">
          <p className="m-0 text-sm font-semibold text-slate-900">
            LIO proposes {createRows.length} new{' '}
            {createRows.length === 1 ? 'ingredient' : 'ingredients'}
          </p>
          {createRows.map((row) => {
            const qty = Number(row.basis?.qty) > 0 ? Number(row.basis.qty) : null;
            const unit = purchaseUnitValue(row);
            return (
              <div
                key={row.key}
                className="rounded-2xl border border-orange-200 bg-[#FFF6EE] px-4 py-4"
              >
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-orange-600">
                  From the invoice
                </p>
                <p className="m-0 text-base font-semibold text-slate-900">
                  {row.line.raw_name || 'Unnamed item'}
                </p>
                <p className="mb-3 mt-0.5 text-sm text-slate-500">{packHint(row.line)}</p>

                {row.similar?.length ? (
                  <div className="mb-3 rounded-xl border border-white bg-white/80 px-3 py-2">
                    <p className="mb-1 text-xs text-slate-500">
                      This might already exist. Leave blank to create new.
                    </p>
                    <Select
                      className="w-full"
                      allowClear
                      placeholder="Or match an existing ingredient"
                      value={row.createNew ? undefined : row.selectedSimilarId}
                      options={row.similar.map((ing) => ({
                        value: ing.id,
                        label: ing.name,
                      }))}
                      onChange={(val) =>
                        setLine(row, {}, { selectedSimilarId: val || null, createNew: !val })
                      }
                    />
                  </div>
                ) : null}

                {row.createNew ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-3">
                      <FieldLabel>Ingredient name</FieldLabel>
                      <WhiteField>
                        <Input
                          variant="borderless"
                          value={row.line.raw_name || ''}
                          onChange={(e) => setLine(row, { raw_name: e.target.value })}
                        />
                      </WhiteField>
                    </div>
                    <div className="sm:col-span-2">
                      <FieldLabel>Purchase unit</FieldLabel>
                      <div className="flex gap-2">
                        <WhiteField>
                          <InputNumber
                            variant="borderless"
                            className="w-full"
                            controls={false}
                            min={0}
                            placeholder="Qty"
                            value={qty}
                            onChange={(val) => {
                              const nextUnit = unit || 'case';
                              setLine(row, {
                                actual_weight: val,
                                actual_weight_unit: nextUnit,
                                contents_qty: val,
                                contents_unit: nextUnit,
                                pack_size_label:
                                  val > 0 ? `${val} ${nextUnit}` : row.line.pack_size_label,
                              });
                            }}
                          />
                        </WhiteField>
                        <WhiteField>
                          <Select
                            variant="borderless"
                            className="w-[110px]"
                            value={unit}
                            options={PURCHASE_UNIT_OPTIONS}
                            onChange={(nextUnit) => {
                              const nextQty = qty > 0 ? qty : row.line.actual_weight;
                              setLine(row, {
                                actual_weight: nextQty,
                                actual_weight_unit: nextUnit,
                                contents_unit: nextUnit,
                                pack_size_label:
                                  nextQty > 0
                                    ? `${nextQty} ${nextUnit}`
                                    : row.line.pack_size_label,
                              });
                            }}
                          />
                        </WhiteField>
                      </div>
                      {row.incomplete ? (
                        <p className="mb-0 mt-1 text-xs text-orange-700">
                          Enter how many units you bought (example: 1 case).
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <FieldLabel>Invoice cost</FieldLabel>
                      <WhiteField>
                        <InputNumber
                          variant="borderless"
                          className="w-full"
                          controls={false}
                          min={0}
                          prefix="$"
                          value={
                            row.line.total_cost != null && row.line.total_cost !== ''
                              ? Number(row.line.total_cost)
                              : null
                          }
                          onChange={(val) => setLine(row, { total_cost: val })}
                        />
                      </WhiteField>
                    </div>
                  </div>
                ) : (
                  <p className="mb-0 text-sm text-slate-600">
                    Will match to an existing ingredient instead of creating a new one.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {updateRows.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
          <p className="m-0 text-sm font-semibold text-slate-900">
            {updateRows.length} matched {updateRows.length === 1 ? 'price' : 'prices'} will update
          </p>
          <div className="mt-2 max-h-44 space-y-1 overflow-auto">
            {updateRows.map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-3 py-1.5"
              >
                <div className="min-w-0">
                  <p className="m-0 truncate font-medium text-slate-800">
                    {row.matched?.name || row.line.raw_name || 'Unnamed item'}
                  </p>
                  <p className="m-0 text-xs text-slate-500">{packHint(row.line)}</p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  Update
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <p className="m-0 text-sm font-medium text-slate-700">
        Will update {updateCount} {updateCount === 1 ? 'price' : 'prices'}
        {creatingCount
          ? ` and create ${creatingCount} ${creatingCount === 1 ? 'ingredient' : 'ingredients'}`
          : ''}
        . Unmatched items stay until you match or create them.
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button className="!h-11 font-semibold" onClick={onBack}>
          Back to review
        </Button>
        <Button
          type="primary"
          loading={applying}
          className="!h-11 !bg-[#FF8132] hover:!bg-[#EB5B00] border-none font-semibold"
          onClick={onConfirm}
        >
          Confirm and apply changes
        </Button>
      </div>
    </div>
  );
}
