import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Spin, message } from 'antd';
import { CheckOutlined, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import useLioFeatureUsage from '../../hooks/useLioFeatureUsage';
import {
  LIO_FEATURE,
  applyBudgetPlanRecommendation,
  fetchBudgetPlanRecommendations,
} from '../../services/growlioIqApi';
import { formatPlanCurrency } from '../../utils/budgetPlanUtils';
import lioMascot from '../../assets/pngs/lio-mascot.png';

/**
 * Plan Your Week LIO panel — weekly by default, daily when a row is selected.
 * Recommendations are server-validated; Apply to Budget saves them directly.
 */
const BudgetPlanLioCard = ({
  startDate,
  endDate,
  selectedScope,
  onApplied,
  onViewWeek,
}) => {
  const { planLoading, locked, remainingCopy, lockFeature } =
    useLioFeatureUsage(LIO_FEATURE.BUDGET);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState(null);
  const [applyingId, setApplyingId] = useState(null);
  const [appliedId, setAppliedId] = useState(null);
  const requestIdRef = useRef(0);

  const scopeKey = useMemo(() => {
    if (!startDate || !endDate) return '';
    if (selectedScope?.type === 'day' && selectedScope.dateKey) {
      return `${startDate}|${endDate}|day|${selectedScope.dateKey}`;
    }
    return `${startDate}|${endDate}|week`;
  }, [startDate, endDate, selectedScope]);

  const apiScope = useMemo(() => {
    if (selectedScope?.type === 'day' && selectedScope.dateKey) {
      return { type: 'day', date: selectedScope.dateKey };
    }
    return { type: 'week' };
  }, [selectedScope]);

  const loadRecommendations = useCallback(async () => {
    if (!startDate || !endDate || locked) return;
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    setAppliedId(null);
    try {
      const data = await fetchBudgetPlanRecommendations({
        startDate,
        endDate,
        scope: apiScope,
      });
      if (reqId !== requestIdRef.current) return;
      setPayload(data);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      const data = err?.response?.data;
      if (data?.upgrade_required) lockFeature(data);
      setError(data?.error || err.message || 'Could not load LIO recommendations');
      setPayload(null);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [apiScope, endDate, lockFeature, locked, startDate]);

  useEffect(() => {
    if (planLoading) return;
    loadRecommendations();
  }, [loadRecommendations, planLoading, scopeKey]);

  const handleApply = useCallback(
    async (card) => {
      if (!card?.applyable || !card?.changes?.length) return;
      setApplyingId(card.id);
      try {
        const result = await applyBudgetPlanRecommendation({
          startDate,
          endDate,
          recommendation: card,
        });
        setAppliedId(card.id);
        message.success(result?.message || 'Applied to budget');
        await onApplied?.(result);
        // Refresh remaining cards against the new baseline
        await loadRecommendations();
      } catch (err) {
        const data = err?.response?.data;
        message.error(data?.error || err.message || 'Could not apply recommendation');
      } finally {
        setApplyingId(null);
      }
    },
    [endDate, loadRecommendations, onApplied, startDate]
  );

  const isDaily = apiScope.type === 'day';
  const headline = payload?.headline;
  const subtitle = payload?.subhead || payload?.subtitle;
  const cards = Array.isArray(payload?.recommendations)
    ? payload.recommendations
    : [];
  const tip = payload?.tip;

  const dayLabel = useMemo(() => {
    if (!isDaily) return 'your week';
    const d = dayjs(apiScope.date);
    return d.isValid() ? d.format('dddd') : 'this day';
  }, [apiScope.date, isDaily]);

  if (planLoading) {
    return (
      <div className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <Spin size="small" />
          <span className="text-sm text-gray-600">Loading LIO…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-orange-100 bg-gradient-to-br from-[#FFF8F1] to-white p-4 sm:p-5 shadow-sm">
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6">
        <div className="flex items-start gap-3 lg:w-64 shrink-0">
          <img
            src={lioMascot}
            alt="LIO"
            className="w-16 h-16 object-contain shrink-0"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#E85D04] m-0 mb-1">
              LIO
            </p>
            <h3 className="text-lg font-bold text-gray-900 m-0 leading-snug">
              {isDaily ? `Ways to Improve ${dayLabel}` : 'Your Weekly Plan'}
            </h3>
            {remainingCopy ? (
              <p className="text-xs text-gray-500 m-0 mt-1">{remainingCopy}</p>
            ) : null}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <p className="text-base sm:text-lg font-semibold text-gray-900 m-0">
                {headline ||
                  (isDaily
                    ? `Explore one change at a time to improve ${dayLabel}'s plan.`
                    : 'Review opportunities to improve this week’s plan.')}
              </p>
              {subtitle ? (
                <p className="text-sm text-gray-600 m-0 mt-1">{subtitle}</p>
              ) : null}
            </div>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={loadRecommendations}
              disabled={locked}
            >
              Refresh
            </Button>
          </div>

          {locked ? (
            <Alert
              type="warning"
              showIcon
              className="mb-3"
              message="You've used all free LIO reviews for this feature this month. Upgrade to keep using LIO."
            />
          ) : null}

          {loading && !cards.length ? (
            <div className="flex items-center gap-3 py-6">
              <Spin />
              <span className="text-sm text-gray-600">
                LIO is building recommendations…
              </span>
            </div>
          ) : null}

          {error ? (
            <Alert
              type="error"
              showIcon
              className="mb-3"
              message={error}
              action={
                <Button size="small" onClick={loadRecommendations}>
                  Retry
                </Button>
              }
            />
          ) : null}

          {!loading && !error && !locked && cards.length === 0 ? (
            <p className="text-sm text-gray-600 m-0">
              No strong plan changes to suggest for this scope right now. Try
              adjusting sales or selecting another day.
            </p>
          ) : null}

          {cards.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {cards.map((card) => {
                const isApplying = applyingId === card.id;
                const isApplied = appliedId === card.id;
                return (
                  <div
                    key={card.id}
                    className="rounded-xl border border-orange-100 bg-white p-4 flex flex-col shadow-sm"
                  >
                    <p className="text-sm font-semibold text-gray-900 m-0 mb-2">
                      {card.title}
                    </p>
                    <p className="text-emerald-600 font-bold text-lg m-0">
                      +{formatPlanCurrency(card.profit_gain)} profit
                    </p>
                    <p className="text-xs text-gray-500 m-0 mt-1 mb-2">
                      Projected: {formatPlanCurrency(card.projected_profit)}
                    </p>
                    {card.assumption ? (
                      <p className="text-xs text-gray-600 m-0 mb-3 leading-relaxed flex-1">
                        {card.assumption}
                      </p>
                    ) : (
                      <div className="flex-1" />
                    )}
                    <Button
                      type="primary"
                      block
                      disabled={!card.applyable || locked || Boolean(applyingId)}
                      loading={isApplying}
                      icon={isApplied ? <CheckOutlined /> : null}
                      className="!bg-[#FF8132] hover:!bg-[#EB5B00] !border-none font-semibold"
                      onClick={() => handleApply(card)}
                    >
                      {isApplied ? 'Applied' : isApplying ? 'Applying…' : 'Apply to Budget'}
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {tip ? (
            <div className="mt-4 flex gap-2 items-start text-sm text-gray-600">
              <InfoCircleOutlined className="text-[#E85D04] mt-0.5" />
              <p className="m-0 leading-relaxed">{tip}</p>
            </div>
          ) : (
            <div className="mt-4 flex gap-2 items-start text-sm text-gray-600">
              <InfoCircleOutlined className="text-[#E85D04] mt-0.5" />
              <p className="m-0 leading-relaxed">
                Applying updates this budget plan only — it does not change schedules,
                invoices, or actual sales. Review staffing vs demand before cutting hours.
              </p>
            </div>
          )}

          {isDaily ? (
            <button
              type="button"
              className="mt-3 text-sm font-semibold text-[#E85D04] hover:text-[#D00000]"
              onClick={() => {
                if (typeof onViewWeek === 'function') onViewWeek();
                else window.dispatchEvent(new CustomEvent('budget-plan-view-week'));
              }}
            >
              View full week →
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default BudgetPlanLioCard;
