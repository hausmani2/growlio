import React, { useMemo } from 'react';
import { InfoCircleOutlined } from '@ant-design/icons';
import {
  buildDailyPlanRows,
  buildHundredDollarAllocation,
  buildWeekPlanTotals,
  effectivePercentsFromTotals,
  extractGoalPercents,
  formatPlanCurrency,
  formatPlanPercent,
} from '../../../utils/budgetPlanUtils';

/**
 * Top-of-page flow: Expected Net Sales → Spending Plan → Estimated Profit
 * plus the dynamic Every $100 explanation.
 */
const PlanYourWeekSummary = ({
  dashboardSummaryData,
  restaurantGoals,
  onAdjustSales,
  canEdit = true,
}) => {
  const rows = useMemo(
    () => buildDailyPlanRows(dashboardSummaryData, restaurantGoals),
    [dashboardSummaryData, restaurantGoals]
  );
  const totals = useMemo(() => buildWeekPlanTotals(rows), [rows]);
  const goals = useMemo(() => extractGoalPercents(restaurantGoals), [restaurantGoals]);
  const effective = useMemo(
    () => effectivePercentsFromTotals(totals, goals.foodPct, goals.laborPct),
    [totals, goals.foodPct, goals.laborPct]
  );
  const allocation = useMemo(
    () => buildHundredDollarAllocation(effective.foodPct, effective.laborPct),
    [effective.foodPct, effective.laborPct]
  );

  const spending = totals.food + totals.labor + totals.fixedExpenses;
  const marginPct =
    totals.sales > 0 ? Math.round((totals.profit / totals.sales) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto_1fr] gap-3 items-stretch">
        <SummaryFlowCard
          step="1"
          title="Expected Net Sales"
          amount={formatPlanCurrency(totals.sales)}
          amountClass="text-gray-900"
        >
          <p className="text-sm text-gray-600 m-0">Your expected sales for the week</p>
          {canEdit ? (
            <button
              type="button"
              onClick={onAdjustSales}
              className="mt-2 text-sm font-semibold text-[#E85D04] hover:text-[#D00000] transition-colors"
            >
              Adjust sales →
            </button>
          ) : null}
        </SummaryFlowCard>

        <FlowArrow />

        <SummaryFlowCard
          step="2"
          title="Your Spending Plan"
          amount={formatPlanCurrency(spending)}
          amountClass="text-gray-900"
        >
          <p className="text-sm text-gray-600 m-0 leading-relaxed">
            Food {formatPlanCurrency(totals.food)}
            <span className="mx-1.5 text-gray-300">•</span>
            Labor {formatPlanCurrency(totals.labor)}
            <span className="mx-1.5 text-gray-300">•</span>
            Fixed expenses {formatPlanCurrency(totals.fixedExpenses)}
          </p>
        </SummaryFlowCard>

        <FlowArrow />

        <SummaryFlowCard
          step="3"
          title="Estimated Profit"
          amount={formatPlanCurrency(totals.profit)}
          amountClass={totals.profit >= 0 ? 'text-emerald-600' : 'text-red-600'}
        >
          <p className="text-sm text-gray-600 m-0">
            {marginPct !== null ? (
              <>
                <span className="font-semibold text-gray-800">{marginPct}% margin</span>
                {' '}if you follow this plan.
              </>
            ) : (
              'Set expected sales to see your margin.'
            )}
          </p>
        </SummaryFlowCard>
      </div>

      <div className="rounded-xl border border-orange-200 bg-[#FFF4E8] px-4 py-3 flex gap-3 items-start">
        <InfoCircleOutlined className="text-[#E85D04] text-lg mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 m-0 mb-1">
            Why your budget starts with sales
          </p>
          <p className="text-sm text-gray-700 m-0 mb-2 leading-relaxed">
            What you expect to sell determines what you can afford to spend. Food and
            labor allowances follow sales to help protect your profit.
          </p>
          {allocation.valid ? (
            <p className="text-sm text-gray-800 m-0 leading-relaxed">
              Every $100 in expected sales:{' '}
              <span className="font-semibold">${allocation.foodPer100} for food</span>
              {' • '}
              <span className="font-semibold">${allocation.laborPer100} for labor</span>
              {' • '}
              <span className="font-semibold">
                ${allocation.remainingPer100} for fixed expenses and profit
              </span>
              {effective.isWeeklyAverage ? (
                <span className="text-gray-500"> (weekly averages)</span>
              ) : null}
              .
            </p>
          ) : (
            <p className="text-sm text-gray-600 m-0">
              Add food and labor targets in Your Setup so Growlio can show how each
              $100 of sales is allocated.
            </p>
          )}
          <p className="text-xs text-gray-500 m-0 mt-2">
            Food {formatPlanPercent(effective.foodPct)} of sales · Labor{' '}
            {formatPlanPercent(effective.laborPct)} of sales
            {goals.hourlyRate > 0
              ? ` · Hourly rate $${goals.hourlyRate.toFixed(goals.hourlyRate % 1 ? 2 : 0)}`
              : ''}
            {totals.fixedExpenses > 0
              ? ` · Fixed expenses ${formatPlanCurrency(totals.fixedExpenses)}/week`
              : ''}
          </p>
        </div>
      </div>
    </div>
  );
};

const SummaryFlowCard = ({ step, title, amount, amountClass, children }) => (
  <div className="rounded-xl border-2 border-[#FF8132] bg-white overflow-hidden shadow-sm h-full">
    <div className="bg-[#FF8132] px-4 py-2 flex items-center gap-2">
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#FF8132] text-sm font-bold">
        {step}
      </span>
      <h3 className="text-white font-semibold text-sm sm:text-base m-0">{title}</h3>
    </div>
    <div className="px-4 py-4">
      <p className={`text-3xl sm:text-4xl font-bold m-0 mb-2 ${amountClass}`}>{amount}</p>
      {children}
    </div>
  </div>
);

const FlowArrow = () => (
  <div className="hidden lg:flex items-center justify-center text-[#FF8132] text-2xl font-bold px-1">
    →
  </div>
);

export default PlanYourWeekSummary;
