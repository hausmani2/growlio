import React, { useCallback, useMemo, useState } from 'react';
import { Button, Card, Spin, Alert } from 'antd';
import { EditOutlined, PrinterOutlined, DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import SalesDataModal from './SalesDataModal';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import {
  buildDailyPlanRows,
  buildWeekDataForSalesModal,
  buildWeekPlanTotals,
  effectivePercentsFromTotals,
  extractGoalPercents,
  formatPlanCurrency,
  formatPlanHours,
  formatPlanPercent,
  planHourlyRateFromRows,
} from '../../../utils/budgetPlanUtils';

const WEEK_TOTAL_KEY = 'week-total';

/**
 * Plan Your Week daily table with hover + click selection that drives LIO scope.
 */
const DailySpendingPlanTable = ({
  dashboardSummaryData,
  loading,
  error,
  restaurantGoals,
  selectedScope,
  onSelectScope,
  onDataRefresh,
  onPrint,
  onEditPlan,
}) => {
  const { canCreateBudget } = useRestaurantRole();
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [selectedWeekForEdit, setSelectedWeekForEdit] = useState(null);

  const rows = useMemo(
    () => buildDailyPlanRows(dashboardSummaryData, restaurantGoals),
    [dashboardSummaryData, restaurantGoals]
  );
  const totals = useMemo(() => buildWeekPlanTotals(rows), [rows]);
  const goals = useMemo(() => extractGoalPercents(restaurantGoals), [restaurantGoals]);
  const planHourlyRate = useMemo(
    () => planHourlyRateFromRows(rows, goals.hourlyRate),
    [rows, goals.hourlyRate]
  );
  const effective = useMemo(
    () => effectivePercentsFromTotals(totals, goals.foodPct, goals.laborPct),
    [totals, goals.foodPct, goals.laborPct]
  );

  const selectedKey =
    selectedScope?.type === 'day' ? `day-${selectedScope.dateKey}` : WEEK_TOTAL_KEY;

  const formatDayLabel = useCallback((dateKey) => {
    const date = dayjs(dateKey);
    if (!date.isValid()) return dateKey;
    return `${date.format('ddd')} ${date.format('D')}`;
  }, []);

  const openEdit = useCallback(() => {
    if (!canCreateBudget || !rows.length) return;
    if (typeof onEditPlan === 'function') {
      onEditPlan();
      return;
    }

    const dates = rows
      .map((row) => dayjs(row.dateKey))
      .filter((d) => d.isValid())
      .sort((a, b) => a.valueOf() - b.valueOf());
    const startDate = dates[0] || dayjs();
    const endDate = dates[dates.length - 1] || startDate.add(6, 'day');
    const weekData =
      buildWeekDataForSalesModal(startDate, endDate, dashboardSummaryData) || {
        startDate: startDate.format('YYYY-MM-DD'),
        endDate: endDate.format('YYYY-MM-DD'),
        weekNumber: startDate.week(),
        dailyData: [],
      };
    setSelectedWeekForEdit(weekData);
    setIsEditModalVisible(true);
  }, [canCreateBudget, dashboardSummaryData, onEditPlan, rows]);

  const handleExport = useCallback(() => {
    const headers = [
      'Day',
      'Expected Sales',
      'Food Allowance',
      'Labor Allowance',
      'Team Hours',
      'Operating Expenses',
      'Estimated Profit',
    ];
    const body = rows.map((row) =>
      [
        formatDayLabel(row.dateKey),
        row.sales,
        row.food,
        row.labor,
        row.hours,
        row.fixedExpenses,
        row.profit,
      ].join(',')
    );
    body.push(
      [
        'Week Total',
        totals.sales,
        totals.food,
        totals.labor,
        totals.hours,
        totals.fixedExpenses,
        totals.profit,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...body].join('\n')], {
      type: 'text/csv',
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-spending-plan-${dayjs().format('YYYY-MM-DD')}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  }, [formatDayLabel, rows, totals]);

  const selectDay = useCallback(
    (row) => {
      if (!row?.restaurantOpen) return;
      onSelectScope?.({
        type: 'day',
        dateKey: row.dateKey,
        label: formatDayLabel(row.dateKey),
        row,
      });
    },
    [formatDayLabel, onSelectScope]
  );

  const selectWeek = useCallback(() => {
    onSelectScope?.({
      type: 'week',
      dateKey: null,
      label: 'Week Total',
      totals,
    });
  }, [onSelectScope, totals]);

  const profitClass = (value, isSelected) => {
    if (value < 40 && value >= 0) return 'text-amber-600 font-semibold';
    if (value >= 0) return 'text-emerald-600 font-semibold';
    return 'text-red-600 font-semibold';
  };

  if (loading) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="text-center py-8">
          <Spin size="large" />
          <p className="mt-4 text-gray-600">Loading your spending plan…</p>
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <Alert message="Error Loading Data" description={error} type="error" showIcon />
      </Card>
    );
  }

  if (!rows.length) {
    return null;
  }

  const chipClass =
    'inline-flex items-center rounded-full bg-slate-100 text-slate-700 text-xs sm:text-sm px-3 py-1 font-medium';

  return (
    <Card
      className="shadow-sm border border-gray-100"
      data-guidance="summary_table"
      styles={{ body: { padding: '16px 20px' } }}
    >
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 pb-3 border-b border-gray-100">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 m-0 mb-2">
            Your Daily Spending Plan
          </h2>
          <div className="flex flex-wrap gap-2">
            <span className={chipClass}>
              Food: {formatPlanPercent(effective.foodPct)} of sales
              {effective.isWeeklyAverage ? ' avg' : ''}
            </span>
            <span className={chipClass}>
              Labor: {formatPlanPercent(effective.laborPct)} of sales
              {effective.isWeeklyAverage ? ' avg' : ''}
            </span>
            <span className={chipClass}>
              Hourly rate:{' '}
              {planHourlyRate > 0
                ? `$${planHourlyRate.toFixed(planHourlyRate % 1 ? 2 : 0)}`
                : '—'}
            </span>
            <span className={chipClass}>
              Operating expenses: {formatPlanCurrency(totals.fixedExpenses)}/week
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {canCreateBudget ? (
            <Button
              icon={<EditOutlined />}
              onClick={openEdit}
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] !text-white !border-none font-medium"
            >
              Edit plan
            </Button>
          ) : null}
          <Button icon={<PrinterOutlined />} onClick={onPrint}>
            Print
          </Button>
          <Button icon={<DownloadOutlined />} onClick={handleExport}>
            Export
          </Button>
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block mt-4 overflow-x-auto">
        <table className="w-full border-collapse min-w-[720px]">
          <thead>
            <tr className="bg-slate-50 text-left text-sm text-slate-600">
              <th className="px-3 py-3 font-semibold">Day</th>
              <th className="px-3 py-3 font-semibold text-right">Expected Sales</th>
              <th className="px-3 py-3 font-semibold text-right">Food Allowance</th>
              <th className="px-3 py-3 font-semibold text-right">Labor Allowance</th>
              <th className="px-3 py-3 font-semibold text-right">Operating Expenses</th>
              <th className="px-3 py-3 font-semibold text-right">Estimated Profit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isSelected = selectedKey === row.key;
              const isClosed = !row.restaurantOpen;
              return (
                <tr
                  key={row.key}
                  tabIndex={isClosed ? -1 : 0}
                  role="button"
                  aria-pressed={isSelected}
                  onClick={() => selectDay(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectDay(row);
                    }
                  }}
                  className={[
                    'border-t border-slate-100 transition-colors',
                    isClosed
                      ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                      : 'cursor-pointer hover:bg-[#FFF1E6]',
                    isSelected
                      ? 'bg-[#FFF1E6] outline outline-2 outline-[#FF8132] outline-offset-[-2px]'
                      : '',
                  ].join(' ')}
                >
                  <td className="px-3 py-3 font-semibold text-gray-800">
                    <div className="flex items-center gap-2">
                      {isSelected ? (
                        <span className="text-[#FF8132]" aria-hidden>
                          ▸
                        </span>
                      ) : (
                        <span className="w-3" aria-hidden />
                      )}
                      <span>{formatDayLabel(row.dateKey)}</span>
                      {isClosed ? (
                        <span className="text-[10px] uppercase tracking-wide bg-slate-200 text-slate-500 px-1.5 py-0.5 rounded">
                          Closed
                        </span>
                      ) : null}
                    </div>
                  </td>
                  {isClosed ? (
                    <>
                      <td className="px-3 py-3 text-right italic" colSpan={5}>
                        Closed
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-3 text-right font-medium text-gray-800">
                        {formatPlanCurrency(row.sales)}
                      </td>
                      <td className="px-3 py-3 text-right text-gray-800">
                        {formatPlanCurrency(row.food)}
                      </td>
                      <td className="px-3 py-3 text-right text-gray-800">
                        <div>{formatPlanCurrency(row.labor)}</div>
                        <div className="text-xs text-slate-500">
                          {formatPlanHours(row.hours)} team hrs
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-gray-800">
                        {formatPlanCurrency(row.fixedExpenses)}
                      </td>
                      <td className={`px-3 py-3 text-right ${profitClass(row.profit)}`}>
                        {formatPlanCurrency(row.profit)}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
            <tr
              tabIndex={0}
              role="button"
              aria-pressed={selectedKey === WEEK_TOTAL_KEY}
              onClick={selectWeek}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  selectWeek();
                }
              }}
              className={[
                'border-t-2 border-slate-200 bg-slate-50 font-bold cursor-pointer hover:bg-[#FFF1E6]',
                selectedKey === WEEK_TOTAL_KEY
                  ? 'outline outline-2 outline-[#FF8132] outline-offset-[-2px] bg-[#FFF1E6]'
                  : '',
              ].join(' ')}
            >
              <td className="px-3 py-3 text-gray-900">
                <div className="flex items-center gap-2">
                  {selectedKey === WEEK_TOTAL_KEY ? (
                    <span className="text-[#FF8132]" aria-hidden>
                      ▸
                    </span>
                  ) : (
                    <span className="w-3" aria-hidden />
                  )}
                  Week Total
                </div>
              </td>
              <td className="px-3 py-3 text-right">{formatPlanCurrency(totals.sales)}</td>
              <td className="px-3 py-3 text-right">{formatPlanCurrency(totals.food)}</td>
              <td className="px-3 py-3 text-right">
                <div>{formatPlanCurrency(totals.labor)}</div>
                <div className="text-xs font-medium text-slate-500">
                  {formatPlanHours(totals.hours)} team hrs
                </div>
              </td>
              <td className="px-3 py-3 text-right">
                {formatPlanCurrency(totals.fixedExpenses)}
              </td>
              <td className={`px-3 py-3 text-right ${profitClass(totals.profit)}`}>
                {formatPlanCurrency(totals.profit)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden mt-4 space-y-2">
        {rows.map((row) => {
          const isSelected = selectedKey === row.key;
          const isClosed = !row.restaurantOpen;
          return (
            <button
              key={row.key}
              type="button"
              disabled={isClosed}
              onClick={() => selectDay(row)}
              className={[
                'w-full text-left rounded-xl border p-3 transition-colors',
                isClosed ? 'bg-slate-50 border-slate-200 opacity-70' : 'bg-white border-slate-200',
                isSelected ? 'border-[#FF8132] bg-[#FFF1E6] ring-2 ring-[#FF8132]/40' : '',
              ].join(' ')}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-gray-900">
                  {formatDayLabel(row.dateKey)}
                </span>
                {isClosed ? (
                  <span className="text-xs text-slate-500">CLOSED</span>
                ) : (
                  <span className={profitClass(row.profit)}>
                    {formatPlanCurrency(row.profit)}
                  </span>
                )}
              </div>
              {!isClosed ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span>Sales {formatPlanCurrency(row.sales)}</span>
                  <span>Food {formatPlanCurrency(row.food)}</span>
                  <span>
                    Labor {formatPlanCurrency(row.labor)} ({formatPlanHours(row.hours)} hrs)
                  </span>
                  <span>Operating {formatPlanCurrency(row.fixedExpenses)}</span>
                </div>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={selectWeek}
          className={[
            'w-full text-left rounded-xl border p-3 font-semibold',
            selectedKey === WEEK_TOTAL_KEY
              ? 'border-[#FF8132] bg-[#FFF1E6] ring-2 ring-[#FF8132]/40'
              : 'border-slate-200 bg-slate-50',
          ].join(' ')}
        >
          <div className="flex items-center justify-between">
            <span>Week Total</span>
            <span className={profitClass(totals.profit)}>
              {formatPlanCurrency(totals.profit)}
            </span>
          </div>
        </button>
      </div>

      {canCreateBudget && !onEditPlan ? (
        <SalesDataModal
          visible={isEditModalVisible}
          onCancel={() => {
            setIsEditModalVisible(false);
            setSelectedWeekForEdit(null);
          }}
          selectedWeekData={selectedWeekForEdit}
          onDataSaved={() => {
            setIsEditModalVisible(false);
            setSelectedWeekForEdit(null);
            onDataRefresh?.();
          }}
          autoOpenFromSummary={true}
        />
      ) : null}
    </Card>
  );
};

export default DailySpendingPlanTable;
export { WEEK_TOTAL_KEY };
