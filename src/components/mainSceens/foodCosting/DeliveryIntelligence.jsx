import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Checkbox, Drawer, Input, InputNumber, Modal, Select, Spin, Tag, message } from 'antd';
import lioMascot from '../../../assets/pngs/lio-mascot.png';
import {
  fetchDeliveryIntelligence,
  implementDeliveryRecommendation,
  saveDeliveryAssumptions,
  simulateDeliveryOrder,
  trackDeliveryRecommendation,
  uploadDeliveryStatement,
} from '../../../services/foodCostingApi';

const money = (value) => {
  if (value == null || value === '') return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  const [whole, fraction = ''] = Math.abs(amount).toFixed(4).replace(/0+$/, '').replace(/\.$/, '').split('.');
  const decimals = (fraction || '').padEnd(2, '0');
  const text = `${Number(whole).toLocaleString('en-US')}.${decimals}`;
  return amount < 0 ? `-$${text}` : `$${text}`;
};

const shareOfPrice = (row, key) => {
  if (key === 'selling_price' || key === 'cogs_pct') return '—';
  const price = Number(row?.selling_price);
  const amount = Number(row?.[key]);
  if (!price || Number.isNaN(amount)) return '—';
  return `${((amount / price) * 100).toFixed(1)}%`;
};

const difference = (current, projected, isPercent) => {
  if (current == null || current === '' || projected == null || projected === '') return '—';
  const gap = Number(projected) - Number(current);
  if (Number.isNaN(gap)) return '—';
  const text = isPercent ? gap.toFixed(1) : gap.toFixed(2);
  return `${gap > 0 ? '+' : ''}${text}${isPercent ? '' : ''}`;
};

const Checklist = ({ items }) => {
  if (!items?.length) return null;
  return (
    <div className={`grid gap-2 ${items.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
      {items.map((item) => (
        <div key={item.id} className="flex items-start gap-3 rounded-xl border border-gray-100 bg-gray-50 px-3 py-3 text-sm">
          <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.done ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
            {item.done ? 'Done' : 'Open'}
          </span>
          <span className="min-w-0">
            <span className="block font-medium leading-5 text-gray-900">{item.label}</span>
            {item.detail ? <span className="mt-0.5 block text-xs leading-5 text-gray-500">{item.detail}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
};

const GRADE_TONE = {
  A: { stroke: '#16a34a', tag: 'green', pill: 'bg-emerald-50 text-emerald-700' },
  B: { stroke: '#2563eb', tag: 'blue', pill: 'bg-blue-50 text-blue-700' },
  C: { stroke: '#f59e0b', tag: 'gold', pill: 'bg-amber-50 text-amber-800' },
  D: { stroke: '#f97316', tag: 'orange', pill: 'bg-orange-50 text-orange-700' },
  F: { stroke: '#dc2626', tag: 'red', pill: 'bg-red-50 text-red-700' },
};

const gradeTone = (letter) => GRADE_TONE[letter] || { stroke: '#9ca3af', tag: 'default', pill: 'bg-gray-100 text-gray-600' };

const gradeTag = (letter, title) => {
  if (!letter) return <Tag>Not rated</Tag>;
  return <Tag color={gradeTone(letter).tag}>{`${letter} · ${title || ''}`.trim()}</Tag>;
};

const DeliveryIntelligence = ({ onSetupMenu, onSetupDelivery }) => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState([]);
  const [detail, setDetail] = useState(null);
  const [tracked, setTracked] = useState(null);
  const [reviewDays, setReviewDays] = useState(14);
  const [setupKey, setSetupKey] = useState(null);
  const [draft, setDraft] = useState(null);
  const [projection, setProjection] = useState(null);

  const load = async (platforms) => {
    setLoading(true);
    try {
      const data = await fetchDeliveryIntelligence(platforms);
      setReport(data);
      setSelected(
        (data.platforms || []).filter((row) => row.included !== false).map((row) => row.key)
      );
      const first = data.platforms?.[0];
      if (first && !draft) {
        setSetupKey(first.key);
        setDraft(assumptionDraft(first));
      }
    } catch (error) {
      message.error(error?.response?.data?.error || 'Delivery Intelligence could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const togglePlatform = (key, checked) => {
    const next = checked
      ? [...selected, key]
      : selected.filter((item) => item !== key);
    setSelected(next);
    load(next);
  };

  const saveSetup = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await saveDeliveryAssumptions({
        platforms: [
          {
            platform_key: setupKey,
            is_selected: true,
            confirm_fees: true,
            confirm_labor: true,
            confirm_packaging: true,
            confirm_mix: true,
            fee_rule: {
              percentage_fees: [
                {
                  name: 'Commission',
                  rate: String(Number(draft.commission || 0) / 100),
                  base: draft.commissionBase,
                },
              ],
              fixed_fees: draft.fixedFee
                ? [{ name: 'Fixed fee', amount: String(draft.fixedFee) }]
                : [],
              processing_rate: String(Number(draft.processingRate || 0) / 100),
              processing_base: draft.processingBase,
              processing_base_amount: draft.processingBaseAmount,
              processing_fixed: draft.processingFixed || '0',
            },
            labor_model: draft.laborModel,
            labor_minutes: draft.laborMinutes,
            labor_wage: draft.laborWage,
            labor_allocated: draft.laborAllocated,
            packaging_in_cogs: draft.packagingInCogs,
            extra_packaging: draft.extraPackaging || '0',
            promotion_cost: draft.promotion || '0',
            refund_cost: draft.refund || '0',
            other_variable: draft.other || '0',
            target_margin_pct: draft.target,
            platform_sales: draft.platformSales,
            sales_source: 'user_entered',
            expected_monthly_orders: draft.expectedOrders,
            mix_source: draft.mixSource,
            items: (draft.items || []).filter((item) => item.selling_price != null).map((item) => ({
              menu_item_id: item.menu_item_id,
              selling_price: item.selling_price,
              order_count: item.order_count,
              confirm_price: true,
            })),
          },
        ],
      });
      message.success('Delivery assumptions saved.');
      await load(selected);
    } catch (error) {
      message.error(error?.response?.data?.error || 'Could not save delivery assumptions.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !report) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="flex min-h-[240px] items-center justify-center">
          <Spin tip="Loading Delivery Intelligence…" />
        </div>
      </Card>
    );
  }

  if (report?.empty_state) {
    const needsDeliverySetup = report.empty_state.primary_action === 'setup_third_party';
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="mx-auto flex h-32 w-32 shrink-0 items-center justify-center rounded-2xl bg-orange-50 sm:mx-0">
            <img src={lioMascot} alt="LIO" className="h-24 w-auto object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-xl font-semibold text-gray-900">
              {needsDeliverySetup ? 'Choose your delivery platforms' : 'Delivery Intelligence needs menu costs'}
            </h2>
            <p className="mb-0 mt-2 max-w-2xl text-sm leading-6 text-gray-600">{report.empty_state.message}</p>
            <Button
              type="primary"
              size="large"
              className="mt-4 !bg-[#FF8132] border-none"
              onClick={needsDeliverySetup ? onSetupDelivery : onSetupMenu}
            >
              {report.empty_state.primary_label}
            </Button>
          </div>
        </div>
        {report.checklist?.length ? (
          <div className="mt-6 border-t border-gray-100 pt-4">
            <p className="mb-3 text-sm font-semibold text-gray-900">Before this page can open</p>
            <Checklist items={report.checklist} />
          </div>
        ) : null}
      </Card>
    );
  }

  const summary = report?.summary || {};
  const platform = (report?.platforms || []).find((row) => row.key === setupKey) || report?.platforms?.[0];
  const recommendations = report?.recommendations || [];

  return (
    <Spin spinning={loading}>
      <div className="space-y-4">
        <Card
          className="shadow-sm border border-gray-100"
          title="Your Delivery Scorecard"
          extra={<span className="text-sm text-gray-500">Last 28 days</span>}
        >
          <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            <div className="flex items-center justify-center rounded-2xl bg-gray-50 px-3 py-4">
              <GradeGauge letter={summary.grade} title={summary.grade_title} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <KpiTile label="Total delivery sales" value={money(summary.delivery_sales)} hint={summary.sales_provenance || 'Estimated'} />
              <KpiTile
                label="Delivery COGS %"
                value={summary.delivery_cogs_pct == null ? '—' : `${summary.delivery_cogs_pct}%`}
                hint={`${summary.cogs_provenance || 'Estimated'} · costed sales only`}
                valueClassName="text-[#FF8132]"
              />
              <KpiTile
                label="Profit per order"
                value={money(summary.profit_per_order)}
                hint={summary.profit_provenance || report?.profit_label}
                valueClassName={Number(summary.profit_per_order) < 0 ? 'text-red-600' : ''}
              />
              <KpiTile
                label="Delivery mix of total sales"
                value={summary.delivery_mix_pct == null ? '—' : `${summary.delivery_mix_pct}%`}
                hint="Delivery sales as a share of restaurant sales"
              />
            </div>
          </div>
          <div className="mt-5 border-t border-gray-100 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="m-0 text-sm font-medium text-gray-800">Select platforms to compare</p>
                <p className="mb-0 mt-1 text-xs text-gray-500">
                  {report?.connection_label}. Unchecking a platform leaves it here and takes its numbers out of the scorecard.
                </p>
              </div>
              {report?.enter_costs_label ? (
                <Button
                  type="primary"
                  className="!bg-[#FF8132] border-none"
                  onClick={() => document.getElementById('delivery-costs')?.scrollIntoView({ behavior: 'smooth' })}
                >
                  {report.enter_costs_label}
                </Button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {(report?.platforms || []).map((row) => {
                const checked = selected.includes(row.key);
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => togglePlatform(row.key, !checked)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-left text-sm transition ${
                      checked ? 'border-[#FF8132] bg-orange-50 text-gray-900' : 'border-gray-200 bg-white text-gray-500'
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${checked ? 'bg-[#FF8132]' : 'bg-gray-300'}`} />
                    <span className="font-medium">{row.name}</span>
                    <span className="text-xs">{money(row.delivery_sales)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        <div className="space-y-2">
          {(report?.concentration_warnings || []).map((warning) => (
            <Alert key={warning.platform_key} type="warning" showIcon message="Platform concentration" description={warning.message} />
          ))}
          <Alert
            type="info"
            showIcon
            message={`Restaurant sales: ${report?.restaurant_sales?.label || 'Sales unavailable'}${
              report?.restaurant_sales?.amount ? ` · ${money(report.restaurant_sales.amount)}` : ''
            }`}
            description={`Coverage ${summary.coverage_pct == null ? '—' : `${summary.coverage_pct}%`} of delivery sales.${
              report?.restaurant_sales?.verified ? '' : ' This is not verified POS data unless the label says Square.'
            }`}
          />
          {summary.partial ? (
            <Alert
              type="warning"
              showIcon
              message="Partial coverage"
              description="Profit uses only delivery sales with a complete recipe and a platform price. Missing costs are not spread across the rest."
            />
          ) : null}
          {!summary.loss_claim_allowed ? (
            <Alert
              type="warning"
              showIcon
              message="This is an estimate"
              description="Confidence is limited, so this does not say the restaurant is definitely losing money."
            />
          ) : null}
        </div>

        <div className="grid items-start gap-4 xl:grid-cols-2">
          <Card className="h-full shadow-sm border border-gray-100" title="Checklist">
            <Checklist items={report?.checklist} />
          </Card>
          <Card className="h-full shadow-sm border border-gray-100" title="Delivery confidence">
            <div className="flex items-start gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-orange-50 text-2xl font-semibold text-[#FF8132]">
                {report?.confidence?.score ?? '—'}
              </div>
              <div className="min-w-0">
                <p className="m-0 text-sm text-gray-600">
                  Weighted from recipe coverage, ingredient freshness, platform prices, commissions, item mix, labor, and packaging.
                  {report?.confidence?.low ? ' Below 50, projections stay estimated.' : ''}
                </p>
                {report?.confidence?.missing_labels?.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {report.confidence.missing_labels.map((label) => (
                      <span key={label} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                        {label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mb-0 mt-3 text-sm text-emerald-700">The inputs used for this score are filled in.</p>
                )}
              </div>
            </div>
          </Card>
        </div>

        <Card className="shadow-sm border border-gray-100" title="Platform Performance">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {(report?.platforms || []).map((row) => (
              <div
                key={row.key}
                className={`rounded-2xl border border-gray-100 p-4 ${row.included === false ? 'bg-gray-50 opacity-60' : 'bg-white'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="m-0 font-semibold text-gray-900">{row.name}</p>
                  {gradeTag(row.grade, row.grade_title)}
                </div>
                <p className="mb-3 mt-1 text-xs text-gray-500">
                  {row.sales_source?.provenance ? `${row.sales_source.provenance} · ` : ''}
                  {row.sales_source?.label}
                  {row.mix_label ? ` · ${row.mix_label}` : ''} · Not connected
                  {row.included === false ? ' · Left out of the scorecard' : ''}
                  {(row.assumption_history || []).length ? ` · ${row.assumption_history.length} dated version${row.assumption_history.length === 1 ? '' : 's'}` : ''}
                  {row.trend?.direction && row.trend.direction !== 'none' ? ` · ${row.trend.label}` : ''}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <MiniStat label="Sales" value={money(row.delivery_sales)} />
                  <MiniStat label="COGS" value={row.delivery_cogs_pct == null ? '—' : `${row.delivery_cogs_pct}%`} />
                  <MiniStat
                    label="Profit"
                    value={money(row.profit_per_order)}
                    valueClassName={Number(row.profit_per_order) < 0 ? 'text-red-600' : ''}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card
          className="shadow-sm border border-gray-100"
          title="LIO Recommendations"
          extra={<span className="text-sm text-gray-500">{recommendations.length} of 3</span>}
        >
          <p className="mt-0 text-sm text-gray-500">{report?.savings_note}</p>
          {recommendations.length === 0 ? (
            <div className="flex items-center gap-4 rounded-2xl bg-gray-50 px-4 py-3">
              <img src={lioMascot} alt="LIO" className="h-14 w-auto object-contain" />
              <p className="m-0 text-sm text-gray-600">
                Recommendations appear after you confirm fees, labor, a target margin, and at least one platform price.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-3">
              {recommendations.map((rec) => (
                <div key={`${rec.platform_key}-${rec.menu_item_id}`} className="flex h-full flex-col rounded-2xl border border-gray-100 bg-gray-50 p-4">
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-[#FF8132]">{rec.platform_name}</p>
                  <p className="mb-0 mt-1 font-semibold text-gray-900">{rec.menu_item_name}</p>
                  <p className="mb-0 mt-2 flex-1 text-sm text-gray-700">{rec.summary}</p>
                  <p className="mb-0 mt-3 text-xl font-semibold text-gray-900">
                    {money(rec.per_order)}
                    <span className="text-sm font-normal text-gray-500"> per order</span>
                  </p>
                  <p className="mb-3 mt-1 text-xs text-gray-500">
                    {rec.monthly ? `${money(rec.monthly)} this month` : 'Enter this item’s order count for a month'}
                    {rec.annual ? ` · ${money(rec.annual)} this year` : ''}
                    {rec.order_count ? ` · ${rec.order_count} orders` : ''}. Not a guaranteed result.
                  </p>
                  <Button
                    type="primary"
                    className="!bg-[#FF8132] border-none"
                    onClick={() => {
                      setDetail(rec);
                      setTracked(rec.implementation || null);
                    }}
                  >
                    More Details
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="shadow-sm border border-gray-100" title="Delivery profit simulator">
          <p className="mt-0 text-sm text-gray-500">
            A price change keeps food cost dollars the same. A portion change recalculates them.
          </p>
          {platform ? (
            <Simulator platform={platform} projection={projection} setProjection={setProjection} />
          ) : null}
        </Card>

        <StatementCard
          platforms={report?.platforms || []}
          selected={selected}
          statements={report?.statements || []}
          onUploaded={(data) => {
            setReport(data);
            setSelected((data.platforms || []).filter((row) => row.included !== false).map((row) => row.key));
          }}
        />

        <Card id="delivery-costs" className="shadow-sm border border-gray-100" title="Enter delivery costs">
          <div className="mb-4 flex flex-wrap gap-2">
            {(report?.platforms || []).map((row) => (
              <button
                key={row.key}
                type="button"
                className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                  setupKey === row.key ? 'bg-[#FF8132] text-white' : 'bg-gray-100 text-gray-700'
                }`}
                onClick={() => {
                  setSetupKey(row.key);
                  setDraft(assumptionDraft(row));
                  setProjection(null);
                }}
              >
                {row.name}
              </button>
            ))}
          </div>
          {draft ? <AssumptionForm draft={draft} setDraft={setDraft} onSave={saveSetup} saving={saving} /> : null}
        </Card>

        <Drawer
          title={detail ? `${detail.menu_item_name} · ${detail.platform_name}` : 'Recommendation'}
          open={!!detail}
          onClose={() => setDetail(null)}
          width={640}
        >
          {detail ? (
            <div className="space-y-4 text-sm text-gray-700">
              <p className="m-0 font-medium text-gray-900">Where the money goes</p>
              <p className="m-0">
                {detail.why} {detail.summary}
              </p>
              <CostSplit row={detail.current} />
              <Compare current={detail.current} projected={detail.projected} showShare />
              {detail.price_flag ? (
                <Alert
                  type="warning"
                  showIcon
                  message={detail.demand_note || 'This price is well above the in-store price. Check whether guests will still order it.'}
                  description={(detail.demand_scenarios || []).map((row) => `If orders fall ${row.orders_fall_pct}%, monthly impact is ${money(row.monthly)} and annual impact is ${money(row.annual)}.`).join(' ')}
                />
              ) : null}
              {detail.feasibility_note ? (
                <Alert type="warning" showIcon message="Check the dish before changing the portion" description={detail.feasibility_note} />
              ) : null}
              {detail.alternative ? (
                <div className="space-y-2">
                  <p className="m-0 font-medium text-gray-900">Another option</p>
                  <p className="m-0">{detail.alternative.summary}</p>
                  <p className="m-0">
                    Estimated {money(detail.alternative.per_order)} per order
                    {detail.alternative.monthly ? `, ${money(detail.alternative.monthly)} this month` : ''}
                    {detail.alternative.annual ? `, ${money(detail.alternative.annual)} this year` : ''}.
                  </p>
                  {detail.alternative.current && detail.alternative.projected ? (
                    <Compare current={detail.alternative.current} projected={detail.alternative.projected} />
                  ) : null}
                  {detail.alternative.feasibility_note ? <p className="m-0">{detail.alternative.feasibility_note}</p> : null}
                </div>
              ) : null}
              <div>
                <p className="m-0 font-medium text-gray-900">What to do next</p>
                <ol className="mb-0 mt-2 list-decimal space-y-1 pl-5">
                  <li>{detail.summary}</li>
                  <li>Update the platform menu so this change is the price, portion, packaging, or commission guests see.</li>
                  <li>Confirm the change is live, then use Track Results after the review period. {detail.savings_note}</li>
                </ol>
              </div>
              <p className="m-0">{detail.how_to_verify}</p>
              <p className="m-0">
                Estimated impact {money(detail.per_order)} per order
                {detail.monthly ? `, ${money(detail.monthly)} per month` : ''}
                {detail.annual ? `, ${money(detail.annual)} per year` : ''}
                {detail.order_count ? ` from ${detail.order_count} orders of this item` : ''}. Realized impact:{' '}
                {tracked?.realized_improvement_per_order == null ? 'not verified yet' : money(tracked.realized_improvement_per_order)}.
              </p>
              <Field label="Review after (days)">
                <InputNumber className="w-full" min={1} value={reviewDays} onChange={(value) => setReviewDays(value || 14)} />
              </Field>
              {tracked?.note ? <Alert type="info" showIcon message={tracked.note} /> : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="primary"
                  className="!bg-[#FF8132] border-none"
                  onClick={async () => {
                    try {
                      const saved = await implementDeliveryRecommendation({ ...detail, review_after_days: reviewDays });
                      setTracked(saved);
                      message.success('Marked as implemented. Estimated impact is saved separately from realized results.');
                    } catch (error) {
                      message.error(error?.response?.data?.error || 'The change could not be saved.');
                    }
                  }}
                >
                  Mark as Implemented
                </Button>
                <Button
                  disabled={!tracked?.id}
                  onClick={async () => setTracked(await trackDeliveryRecommendation(tracked.id))}
                >
                  Track Results
                </Button>
              </div>
            </div>
          ) : null}
        </Drawer>
      </div>
    </Spin>
  );
};

const GradeGauge = ({ letter, title }) => {
  const tone = gradeTone(letter);
  const portion = { A: 0.92, B: 0.76, C: 0.6, D: 0.4, F: 0.2 }[letter] || 0;
  const length = Math.PI * 70;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 180 108" className="h-28 w-44" aria-hidden="true">
        <path d="M20 96 A70 70 0 0 1 160 96" fill="none" stroke="#e5e7eb" strokeWidth="14" strokeLinecap="round" />
        <path
          d="M20 96 A70 70 0 0 1 160 96"
          fill="none"
          stroke={tone.stroke}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${length * portion} ${length}`}
        />
        <text x="90" y="88" textAnchor="middle" fontSize="40" fontWeight="700" fill="#111827">
          {letter || '—'}
        </text>
      </svg>
      <span className={`-mt-1 rounded-full px-3 py-1 text-xs font-semibold ${tone.pill}`}>{title || 'Not rated'}</span>
    </div>
  );
};

const KpiTile = ({ label, value, hint, valueClassName }) => (
  <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
    <p className="m-0 text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
    <p className={`mb-0 mt-1 text-2xl font-semibold leading-tight text-gray-900 ${valueClassName || ''}`}>{value}</p>
    {hint ? <p className="mb-0 mt-1 text-xs text-gray-500">{hint}</p> : null}
  </div>
);

const MiniStat = ({ label, value, valueClassName }) => (
  <div>
    <p className="m-0 text-[11px] font-medium uppercase tracking-wide text-gray-400">{label}</p>
    <p className={`mb-0 mt-0.5 text-sm font-semibold text-gray-900 ${valueClassName || ''}`}>{value}</p>
  </div>
);

const CostSplit = ({ row }) => {
  const price = Number(row?.selling_price);
  if (!price) return null;
  const parts = [
    ['Food', Number(row.food_cost) || 0, '#111827'],
    ['Fees', Number(row.fees) || 0, '#FF8132'],
    ['Labor', Number(row.labor) || 0, '#94a3b8'],
    ['Packaging', Number(row.packaging) || 0, '#cbd5e1'],
    ['Other', (Number(row.promotion) || 0) + (Number(row.refund) || 0) + (Number(row.other) || 0), '#64748b'],
  ].filter(([, value]) => value > 0);
  const total = parts.reduce((sum, [, value]) => sum + value, 0);
  let start = 0;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-24 w-24" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#f3f4f6" strokeWidth="14" />
        {parts.map(([label, value, color]) => {
          const length = total > 0 ? (value / price) * circumference : 0;
          const dash = `${length} ${circumference - length}`;
          const node = (
            <circle
              key={label}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth="14"
              strokeDasharray={dash}
              strokeDashoffset={-start}
              transform="rotate(-90 50 50)"
            />
          );
          start += length;
          return node;
        })}
      </svg>
      <div className="text-xs text-gray-600">
        {parts.map(([label, value, color]) => (
          <p key={label} className="m-0 flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            {label} {((value / price) * 100).toFixed(1)}% of price
          </p>
        ))}
      </div>
    </div>
  );
};

const Compare = ({ current, projected, showShare = false }) => (
  <div className="overflow-hidden rounded-xl border border-gray-100">
    <table className="w-full text-sm">
      <thead className="bg-gray-50 text-left text-gray-500">
        <tr>
          <th className="px-3 py-2 font-medium"> </th>
          <th className="px-3 py-2 font-medium">Current</th>
          <th className="px-3 py-2 font-medium">After</th>
          <th className="px-3 py-2 font-medium">Difference</th>
          {showShare ? <th className="px-3 py-2 font-medium">% of price</th> : null}
        </tr>
      </thead>
      <tbody>
        {[
          ['Price', 'selling_price'],
          ['Food cost', 'food_cost'],
          ['COGS %', 'cogs_pct'],
          ['Fees', 'fees'],
          ['Labor', 'labor'],
          ['Packaging', 'packaging'],
          ['Promotions', 'promotion'],
          ['Refunds', 'refund'],
          ['Other costs', 'other'],
          ['Total cost', 'total_costs'],
          ['Profit', 'profit'],
        ].map(([label, key]) => (
          <tr key={key} className="border-t border-gray-100">
            <td className="px-3 py-2 text-gray-600">{label}</td>
            <td className="px-3 py-2">{key === 'cogs_pct' ? current?.[key] ?? '—' : money(current?.[key])}</td>
            <td className="px-3 py-2 font-medium text-gray-900">
              {key === 'cogs_pct' ? projected?.[key] ?? '—' : money(projected?.[key])}
            </td>
            <td className="px-3 py-2">{difference(current?.[key], projected?.[key], key === 'cogs_pct')}</td>
            {showShare ? <td className="px-3 py-2">{shareOfPrice(current, key)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Simulator = ({ platform, projection, setProjection }) => {
  const [itemId, setItemId] = useState(platform.items?.[0]?.menu_item_id);
  const [price, setPrice] = useState(null);
  const item = (platform.items || []).find((row) => row.menu_item_id === itemId);

  useEffect(() => {
    setItemId(platform.items?.[0]?.menu_item_id);
    setPrice(null);
  }, [platform.key]);

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-4">
        <Field label="Menu item">
          <Select
            className="w-full"
            value={itemId}
            options={(platform.items || []).map((row) => ({ value: row.menu_item_id, label: row.name }))}
            onChange={setItemId}
          />
        </Field>
        <Field label="Projected delivery price">
          <InputNumber className="w-full" min={0} prefix="$" value={price} onChange={setPrice} />
        </Field>
        <Button
          type="primary"
          className="!bg-[#FF8132] border-none"
          onClick={async () => {
            const currentPrice = item?.delivery_price;
            const proposedPrice = price == null || price === '' ? currentPrice : price;
            const result = await simulateDeliveryOrder({
              platform_key: platform.key,
              menu_item_id: itemId,
              selling_price: currentPrice,
              change: { kind: 'price', price: proposedPrice },
            });
            setProjection(result);
          }}
        >
          Project price
        </Button>
      </div>
      <div>
        {projection ? (
          <div className="space-y-3">
            <Compare current={projection.current} projected={projection.projected} />
            <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-700">
              <p className="m-0 font-medium text-gray-900">Projected improvement</p>
              <p className="mb-0 mt-1">{money(projection.change)} per order. Not a guaranteed result.</p>
              {projection.monthly ? (
                <p className="mb-0 mt-1">
                  {money(projection.monthly)} this month and {money(projection.annual)} this year
                  {projection.order_count ? ` from ${projection.order_count} orders of this item` : ''}.
                </p>
              ) : (
                <p className="mb-0 mt-1">Enter this item’s order count to see the month and the year.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-2xl border border-dashed border-orange-200 bg-orange-50/50 px-6 text-center">
            <p className="m-0 font-medium text-gray-800">Project a new delivery price</p>
            <p className="mb-0 mt-1 max-w-sm text-sm text-gray-500">
              {item?.delivery_price != null
                ? `The current column stays at the saved price, ${money(item.delivery_price)}.`
                : 'Choose an item that already has a saved delivery price.'}{' '}
              The number you type is only the proposed price.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

const assumptionDraft = (platform) => {
  const fee = platform?.assumptions?.fee_rule?.percentage_fees?.[0];
  const assumptions = platform?.assumptions || {};
  return {
    commission: fee?.rate != null ? Number(fee.rate) * 100 : null,
    commissionBase: fee?.base || 'selling_price',
    fixedFee: assumptions.fee_rule?.fixed_fees?.[0]?.amount || null,
    processingRate: assumptions.fee_rule?.processing_rate != null ? Number(assumptions.fee_rule.processing_rate) * 100 : null,
    processingBase: assumptions.fee_rule?.processing_base || 'selling_price',
    processingBaseAmount: assumptions.fee_rule?.processing_base_amount,
    processingFixed: assumptions.fee_rule?.processing_fixed,
    laborModel: assumptions.labor_model || 'allocated',
    laborMinutes: assumptions.labor_minutes,
    laborWage: assumptions.labor_wage,
    laborAllocated: assumptions.labor_allocated,
    packagingInCogs: assumptions.packaging_in_cogs !== false,
    extraPackaging: assumptions.extra_packaging,
    promotion: assumptions.promotion_cost,
    refund: assumptions.refund_cost,
    other: assumptions.other_variable,
    target: assumptions.target_margin_pct,
    platformSales: assumptions.platform_sales,
    expectedOrders: assumptions.expected_monthly_orders,
    mixSource: !assumptions.mix_source || assumptions.mix_source === 'none' || assumptions.mix_source === 'verified'
      ? 'user_entered'
      : assumptions.mix_source,
    items: (platform?.items || []).map((item) => ({
      menu_item_id: item.menu_item_id,
      name: item.name,
      selling_price: item.delivery_price,
      order_count: item.order_count != null && item.order_count !== '' ? Number(item.order_count) : null,
    })),
  };
};

const AssumptionForm = ({ draft, setDraft, onSave, saving }) => {
  const set = (key, value) => setDraft({ ...draft, [key]: value });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <FormSection title="Platform fees">
          <Field label="Commission %">
            <InputNumber className="w-full" min={0} max={100} value={draft.commission} onChange={(value) => set('commission', value)} />
          </Field>
          <Field label="Commission base">
            <Select
              className="w-full"
              value={draft.commissionBase}
              options={[
                { value: 'selling_price', label: 'Platform selling price' },
                { value: 'subtotal_before_discounts', label: 'Subtotal before discounts' },
                { value: 'user_entered', label: 'User-entered base' },
              ]}
              onChange={(value) => set('commissionBase', value)}
            />
          </Field>
          <Field label="Fixed fee per order">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.fixedFee} onChange={(value) => set('fixedFee', value)} />
          </Field>
          <Field label="Processing %">
            <InputNumber className="w-full" min={0} value={draft.processingRate} onChange={(value) => set('processingRate', value)} />
          </Field>
          <Field label="Processing base">
            <Select
              className="w-full"
              value={draft.processingBase}
              options={[
                { value: 'selling_price', label: 'Platform selling price' },
                { value: 'user_entered', label: 'Fixed dollar base' },
              ]}
              onChange={(value) => set('processingBase', value)}
            />
          </Field>
          <Field label="Processing fixed charge">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.processingFixed} onChange={(value) => set('processingFixed', value)} />
          </Field>
        </FormSection>
        <FormSection title="Labor, sales, and target">
          <Field label="Labor model">
            <Select
              className="w-full"
              value={draft.laborModel}
              options={[
                { value: 'allocated', label: 'Allocated dollars per order' },
                { value: 'incremental', label: 'Incremental minutes × wage' },
              ]}
              onChange={(value) => set('laborModel', value)}
            />
          </Field>
          {draft.laborModel === 'incremental' ? (
            <>
              <Field label="Minutes">
                <InputNumber className="w-full" min={0} value={draft.laborMinutes} onChange={(value) => set('laborMinutes', value)} />
              </Field>
              <Field label="Loaded wage / hour">
                <InputNumber className="w-full" min={0} prefix="$" value={draft.laborWage} onChange={(value) => set('laborWage', value)} />
              </Field>
            </>
          ) : (
            <Field label="Allocated labor / order">
              <InputNumber className="w-full" min={0} prefix="$" value={draft.laborAllocated} onChange={(value) => set('laborAllocated', value)} />
            </Field>
          )}
          <Field label="Target margin %">
            <InputNumber className="w-full" value={draft.target} onChange={(value) => set('target', value)} />
          </Field>
          <Field label="Platform sales">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.platformSales} onChange={(value) => set('platformSales', value)} />
          </Field>
          <Field label="Promotions / order">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.promotion} onChange={(value) => set('promotion', value)} />
          </Field>
          <Field label="Refunds / order">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.refund} onChange={(value) => set('refund', value)} />
          </Field>
          <Field label="Extra packaging / order">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.extraPackaging} onChange={(value) => set('extraPackaging', value)} />
          </Field>
          <Field label="Other costs / order">
            <InputNumber className="w-full" min={0} prefix="$" value={draft.other} onChange={(value) => set('other', value)} />
          </Field>
          <Field label="Platform order total">
            <InputNumber className="w-full" min={0} value={draft.expectedOrders} onChange={(value) => set('expectedOrders', value)} />
          </Field>
          <p className="m-0 text-xs text-gray-500 sm:col-span-2">
            The platform total is not copied onto each item. Enter orders on the item row. Monthly and annual savings use that item count.
          </p>
          <Field label="Item mix">
            <Select
              className="w-full"
              value={draft.mixSource}
              options={[
                { value: 'user_entered', label: 'User-entered mix' },
                { value: 'pos_proxy', label: 'Estimated using overall menu sales mix' },
              ]}
              onChange={(value) => set('mixSource', value)}
            />
          </Field>
        </FormSection>
      </div>
      <label className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-700">
        <Checkbox checked={draft.packagingInCogs} onChange={(event) => set('packagingInCogs', event.target.checked)} />
        Packaging is already inside the plate cost
      </label>
      <div>
        <p className="mb-2 text-sm font-semibold text-gray-900">Platform prices</p>
        <div className="max-h-80 overflow-auto rounded-xl border border-gray-100">
          <div className="sticky top-0 grid grid-cols-[minmax(0,1fr)_150px_130px] gap-2 bg-gray-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            <span>Item</span>
            <span>Delivery price</span>
            <span>Orders</span>
          </div>
          {(draft.items || []).map((item, index) => (
            <div key={item.menu_item_id} className="grid grid-cols-[minmax(0,1fr)_150px_130px] items-center gap-2 border-t border-gray-100 px-3 py-2">
              <span className="truncate text-sm text-gray-800">{item.name}</span>
              <InputNumber
                className="w-full"
                min={0}
                prefix="$"
                placeholder="Price"
                value={item.selling_price}
                onChange={(value) => {
                  const items = [...draft.items];
                  items[index] = { ...item, selling_price: value };
                  set('items', items);
                }}
              />
              <InputNumber
                className="w-full"
                min={0}
                placeholder="Orders"
                value={item.order_count}
                onChange={(value) => {
                  const items = [...draft.items];
                  items[index] = { ...item, order_count: value };
                  set('items', items);
                }}
              />
            </div>
          ))}
        </div>
      </div>
      <Button type="primary" loading={saving} className="!bg-[#FF8132] border-none" onClick={onSave}>
        Save delivery assumptions
      </Button>
    </div>
  );
};

const FormSection = ({ title, children }) => (
  <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
    <p className="mb-3 text-sm font-semibold text-gray-900">{title}</p>
    <div className="grid gap-3 sm:grid-cols-2">{children}</div>
  </div>
);

const StatementCard = ({ platforms, selected, statements, onUploaded }) => {
  const [platformKey, setPlatformKey] = useState(platforms[0]?.key);
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [salesTotal, setSalesTotal] = useState(null);
  const [feeTotal, setFeeTotal] = useState(null);
  const [csv, setCsv] = useState('item,orders,price,sales\n');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const upload = async (confirmDuplicate = false) => {
    const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!periodStart || !periodEnd) {
      const text = 'Choose a start date and an end date.';
      setFormError(text);
      message.error(text);
      return;
    }
    if (lines.length < 2) {
      const text = 'Add one item on the line under the column names. Example: Cheeseburger,10,14,140';
      setFormError(text);
      message.error(text);
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const data = await uploadDeliveryStatement({
        platform_key: platformKey,
        period_start: periodStart,
        period_end: periodEnd,
        sales_total: salesTotal,
        fee_total: feeTotal,
        csv,
        platforms: selected,
        confirm_duplicate: confirmDuplicate === true,
      });
      onUploaded(data);
      const unmatched = data.unmatched_items || [];
      message.success(
        unmatched.length
          ? `Statement saved. Unmatched items: ${unmatched.join(', ')}.`
          : 'Statement saved. Item mix now uses the uploaded statement.'
      );
    } catch (error) {
      if (error?.response?.status === 409) {
        Modal.confirm({
          title: 'This statement period is already saved',
          content: error.response.data?.error || 'A statement for this platform and period is already saved.',
          okText: 'Keep both',
          cancelText: 'Keep the existing statement',
          onOk: () => upload(true),
        });
        return;
      }
      const text = error?.response?.data?.error || 'Could not read the statement.';
      setFormError(text);
      message.error(text);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-sm border border-gray-100" title="Platform statement">
      <p className="mt-0 text-sm text-gray-500">
        Upload a platform statement to replace the estimated item mix and to check sales against what you entered.
        This does not connect the platform.
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Platform">
            <Select
              className="w-full"
              value={platformKey}
              options={platforms.map((row) => ({ value: row.key, label: row.name }))}
              onChange={setPlatformKey}
            />
          </Field>
          <Field label="Statement sales">
            <InputNumber className="w-full" min={0} prefix="$" value={salesTotal} onChange={setSalesTotal} />
          </Field>
          <Field label="Period start">
            <Input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
          </Field>
          <Field label="Period end">
            <Input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
          </Field>
          <Field label="Statement fees">
            <InputNumber className="w-full" min={0} prefix="$" value={feeTotal} onChange={setFeeTotal} />
          </Field>
        </div>
        <Field label="Item rows">
          <Input.TextArea
            rows={8}
            value={csv}
            onChange={(event) => {
              setCsv(event.target.value);
              setFormError('');
            }}
            className="font-mono"
          />
          <p className="mb-0 mt-1 text-xs leading-5 text-gray-500">
            Keep the first line. Add one menu item per line, for example Cheeseburger,10,14,140
          </p>
        </Field>
      </div>
      <Button type="primary" loading={saving} className="mt-3 !bg-[#FF8132] border-none" onClick={() => upload()}>
        Upload statement
      </Button>
      {formError ? (
        <p className="mb-0 mt-2 max-w-xl text-sm leading-5 text-red-600">{formError}</p>
      ) : null}
      {platforms.some((row) => (row.statement_history || []).length) ? (
        <div className="mt-4 space-y-3">
          {platforms.filter((row) => (row.statement_history || []).length).map((row) => {
            const history = row.statement_history || [];
            const max = Math.max(...history.map((entry) => Number(entry.sales_total) || 0), 1);
            return (
              <div key={row.key}>
                <p className="m-0 text-sm font-medium text-gray-900">{row.name} sales trend</p>
                <p className="mb-2 mt-0 text-xs text-gray-500">This trend does not change the letter grade.</p>
                {history.map((entry) => (
                  <div key={entry.id} className="mb-1 grid grid-cols-[110px_minmax(0,1fr)_72px] items-center gap-2 text-xs text-gray-600">
                    <span>{entry.period_end}</span>
                    <span className="h-2 rounded-full bg-gray-100">
                      <span
                        className="block h-2 rounded-full bg-[#FF8132]"
                        style={{ width: `${Math.max(4, ((Number(entry.sales_total) || 0) / max) * 100)}%` }}
                      />
                    </span>
                    <span>
                      {money(entry.sales_total)}
                      {entry.sales_change_pct != null ? ` ${entry.sales_change_pct}%` : ''}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}
      {statements.length ? (
        <div className="mt-4 space-y-2">
          {statements.map((row) => (
            <Alert
              key={row.platform_key}
              type={row.sales_difference && Number(row.sales_difference) !== 0 ? 'warning' : 'info'}
              showIcon
              message={`${row.source_label}: ${money(row.statement_sales)}`}
              description={
                row.sales_difference == null
                  ? 'No entered sales to compare.'
                  : `Difference from entered sales: ${money(row.sales_difference)}. Fees on the statement: ${money(row.statement_fees)}.`
              }
            />
          ))}
        </div>
      ) : null}
    </Card>
  );
};

const Field = ({ label, children }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
    {children}
  </label>
);

export default DeliveryIntelligence;
