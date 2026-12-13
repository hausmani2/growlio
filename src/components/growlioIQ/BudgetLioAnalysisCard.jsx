import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Spin, Tag, message } from 'antd';
import {
  BulbOutlined,
  ExclamationCircleOutlined,
  LineChartOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import useLioFeatureUsage from '../../hooks/useLioFeatureUsage';
import {
  LIO_FEATURE,
  pollGrowlioIQStatus,
  runGrowlioIQAnalysis,
} from '../../services/growlioIqApi';

/**
 * Compact LIO budget feedback for the Budget screen.
 * Budget Analysis = plan quality. Weekly Performance Check = actuals/pace.
 */
const BudgetLioAnalysisCard = ({ startDate, endDate, autoRun = false }) => {
  const navigate = useNavigate();
  const { planLoading, unlimited, locked, remainingCopy, applyUsage, lockFeature } =
    useLioFeatureUsage(LIO_FEATURE.BUDGET);
  const [running, setRunning] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState('');
  const pollRef = useRef(null);
  const autoRanRef = useRef('');

  const rangeKey = useMemo(() => {
    if (!startDate || !endDate) return '';
    return `${startDate}|${endDate}`;
  }, [startDate, endDate]);

  const periodLabel = useMemo(() => {
    if (!startDate || !endDate) return '';
    const start = dayjs(startDate);
    const end = dayjs(endDate);
    if (!start.isValid() || !end.isValid()) return '';
    return `${start.format('MMM D')} – ${end.format('MMM D, YYYY')}`;
  }, [startDate, endDate]);

  const stopPoll = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      stopPoll();
    },
    [stopPoll]
  );

  const handleRun = useCallback(async () => {
    if (locked) {
      navigate('/dashboard/pricing');
      return;
    }
    if (!startDate || !endDate) {
      message.error('Select a budget week first');
      return;
    }
    stopPoll();
    setRunning(true);
    setError('');
    setAnalysis(null);

    try {
      const start = await runGrowlioIQAnalysis({
        startDate,
        endDate,
        focus: 'budget',
        feature: LIO_FEATURE.BUDGET,
      });
      if (start?.usage) applyUsage(start.usage);
      if (!start?.job_id) {
        throw new Error(start?.error || 'Failed to start LIO budget analysis');
      }

      pollRef.current = setInterval(async () => {
        try {
          const poll = await pollGrowlioIQStatus(start.job_id);
          if (poll.status === 'done') {
            stopPoll();
            setRunning(false);
            setAnalysis(poll.analysis || null);
          } else if (poll.status === 'error') {
            stopPoll();
            setRunning(false);
            setError(poll.error || 'LIO budget analysis failed');
          }
        } catch {
          // keep polling on transient errors
        }
      }, 3000);
    } catch (err) {
      stopPoll();
      setRunning(false);
      const data = err?.response?.data;
      if (data?.upgrade_required) lockFeature(data);
      setError(data?.error || err.message || 'LIO budget analysis failed');
    }
  }, [
    applyUsage,
    endDate,
    lockFeature,
    locked,
    navigate,
    startDate,
    stopPoll,
  ]);

  useEffect(() => {
    if (!autoRun || !unlimited || planLoading || !rangeKey) return;
    if (autoRanRef.current === rangeKey) return;
    autoRanRef.current = rangeKey;
    handleRun();
  }, [autoRun, unlimited, planLoading, rangeKey, handleRun]);

  if (planLoading) {
    return (
      <Card className="shadow-sm border border-orange-100 mb-0">
        <div className="flex items-center gap-3 py-2">
          <Spin size="small" />
          <span className="text-gray-600 text-sm">Loading LIO Budget Analysis…</span>
        </div>
      </Card>
    );
  }

  const authority = analysis?.metrics_snapshot?.budget_authority || null;
  const glance =
    analysis?.budget_at_a_glance ||
    (analysis?.summary ? String(analysis.summary).split('What to review:')[0].replace(/^Your budget at a glance:\s*/i, '').trim() : '');
  const whatToReview =
    analysis?.what_to_review ||
    (() => {
      const text = String(analysis?.summary || '');
      const match = text.match(/What to review:\s*(.*?)(?:\s*Sales goal:|$)/i);
      return match?.[1]?.trim() || '';
    })();
  const salesGoalAssessment =
    analysis?.sales_goal_assessment ||
    (() => {
      const text = String(analysis?.summary || '');
      const match = text.match(/Sales goal:\s*(.*)$/i);
      return match?.[1]?.trim() || '';
    })();
  const performance = analysis?.performance_check || null;
  const performanceItems = Array.isArray(performance?.items) ? performance.items : [];
  const reviewActions = (analysis?.action_plan || []).slice(0, 3);

  const formatMoney = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  };
  const formatPct = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return `${n.toFixed(1)}%`;
  };

  return (
    <Card
      className="shadow-sm border border-orange-100"
      styles={{ body: { padding: '16px 20px' } }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="flex items-start gap-3">
          <BulbOutlined className="text-2xl text-[#FF8132] mt-0.5" />
          <div>
            <h3 className="text-lg font-semibold m-0">LIO Budget Analysis</h3>
            <p className="text-sm text-gray-500 m-0">
              A check of this week’s budget plan ({periodLabel || 'selected week'}) —
              not how the week is tracking so far.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {locked ? (
            <Button
              type="primary"
              size="small"
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={() => navigate('/dashboard/pricing')}
            >
              Upgrade to Grow or Pro
            </Button>
          ) : (
            <Button
              type="primary"
              size="small"
              icon={analysis ? <ReloadOutlined /> : <ThunderboltOutlined />}
              loading={running}
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={handleRun}
            >
              {analysis ? 'Refresh' : 'Analyze this week'}
            </Button>
          )}
          <Button size="small" onClick={() => navigate('/dashboard/report-card')}>
            Full analysis
          </Button>
        </div>
      </div>

      {remainingCopy ? (
        <p className="text-sm text-gray-500 mb-3 m-0">{remainingCopy}</p>
      ) : null}

      {locked ? (
        <Alert
          type="warning"
          showIcon
          className="mb-3"
          message="You've used all 5 free LIO reviews for this feature this month. Upgrade to Grow or Pro to keep using LIO."
        />
      ) : null}

      {running && !analysis ? (
        <div className="flex items-center gap-3 py-4">
          <Spin />
          <span className="text-gray-600 text-sm">
            LIO is reviewing this week’s budget plan…
          </span>
        </div>
      ) : null}

      {error ? (
        <Alert
          type="error"
          showIcon
          className="mb-0"
          message={error}
          action={
            <Button size="small" onClick={handleRun}>
              Retry
            </Button>
          }
        />
      ) : null}

      {!running && !error && !analysis && !locked ? (
        <p className="text-gray-600 text-sm m-0">
          Run analysis to review the sales goal, planned food/labor/opex/rent mix,
          projected leftover margin, and assumptions worth checking.
        </p>
      ) : null}

      {analysis ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-orange-100 bg-orange-50/80 p-3 space-y-3">
            <div>
              <p className="text-sm font-semibold text-gray-800 m-0 mb-1">
                Your budget at a glance
              </p>
              <p className="text-gray-800 text-sm m-0 leading-relaxed">
                {glance || analysis.summary}
              </p>
            </div>

            {whatToReview ? (
              <div>
                <p className="text-sm font-semibold text-gray-800 m-0 mb-1 flex items-center gap-1.5">
                  <ExclamationCircleOutlined className="text-[#FF8132]" />
                  What to review
                </p>
                <p className="text-gray-700 text-sm m-0 leading-relaxed">{whatToReview}</p>
              </div>
            ) : null}

            {salesGoalAssessment ? (
              <div>
                <p className="text-sm font-semibold text-gray-800 m-0 mb-1">Sales goal</p>
                <p className="text-gray-700 text-sm m-0 leading-relaxed">
                  {salesGoalAssessment}
                </p>
              </div>
            ) : null}
          </div>

          {authority ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-lg border border-gray-100 bg-white p-3">
                <p className="text-xs uppercase tracking-wide text-gray-500 m-0 mb-1">
                  Sales goal this week
                </p>
                <p className="text-sm text-gray-800 m-0">
                  {formatMoney(authority.sales_budget)}
                </p>
              </div>
              <div className="rounded-lg border border-gray-100 bg-white p-3">
                <p className="text-xs uppercase tracking-wide text-gray-500 m-0 mb-1">
                  Planned cost mix
                </p>
                <p className="text-sm text-gray-800 m-0">
                  Food {formatPct(authority.food_cost_budget_pct_of_sales_goal)} · Labor{' '}
                  {formatPct(authority.labour_budget_pct_of_sales_goal)} · OpEx ex-rent{' '}
                  {formatPct(
                    authority.operating_expense_excluding_rent_pct_of_sales_goal ??
                      authority.operating_expense_budget_pct_of_sales_goal
                  )}
                  {authority.rent_configured
                    ? ` · Rent ${formatPct(authority.rent_budget_pct_of_sales_goal)}`
                    : ''}
                </p>
              </div>
            </div>
          ) : null}

          {reviewActions.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-gray-700 m-0">Suggested budget changes</p>
              <ul className="m-0 pl-5 space-y-1">
                {reviewActions.map((item, idx) => (
                  <li key={idx} className="text-sm text-gray-700">
                    {item.action}
                    {item.priority ? (
                      <Tag className="ml-2" style={{ fontSize: 11 }}>
                        {item.priority}
                      </Tag>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {performanceItems.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <LineChartOutlined className="text-slate-600" />
                <div>
                  <p className="text-sm font-semibold text-gray-800 m-0">
                    {performance?.title || 'Weekly Performance Check'}
                  </p>
                  <p className="text-xs text-gray-500 m-0">
                    {performance?.summary ||
                      'How this week is tracking against the plan — separate from the budget review above.'}
                  </p>
                </div>
              </div>
              <ul className="m-0 pl-5 space-y-1.5">
                {performanceItems.map((item, idx) => (
                  <li key={idx} className="text-sm text-gray-700">
                    <span className="font-medium">{item.title}</span>
                    {item.explanation ? (
                      <span className="text-gray-600"> — {item.explanation}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
};

export default BudgetLioAnalysisCard;
