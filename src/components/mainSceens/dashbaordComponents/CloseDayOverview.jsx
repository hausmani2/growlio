import React, { useMemo, useState } from 'react';
import { Button, Input, Select, message } from 'antd';
import dayjs from 'dayjs';
import useStore from '../../../store/store';
import {
  captureCloseOutFingerprintsBeforeSave,
  recordCloseOutSessionChanges,
} from '../../../utils/reportCardReminders';
import { markSalesEnteredDates } from '../../../utils/salesEnteredGate';
import {
  budgetUsedPercent,
  dayHasEnteredActuals,
  formatHours,
  formatMoney,
  formatUsedPercent,
  getOnboardingProviders,
  getSalesChannelsConfig,
  isDayClosedForReview,
  isRestaurantOpen,
  parseAmount,
  providerFieldName,
  readThirdPartyAmount,
  roundToCents,
  sumOpenDayValues,
} from '../../../utils/closeDayUtils';
import { closeOutDaySalesAmount, posUnallocatedAmount, shouldShowPosSales } from '../../../utils/salesBasis';
import {
  TARGET_STATUS,
  costResultIsComplete,
  metricHigherIsBetter,
  targetStatusForMetric,
  targetStatusForRecordedCost,
  targetStatusLabel,
  targetStatusWithDetail,
} from '../../../utils/performanceStatus';

const emptyForm = {
  instore: '',
  online: '',
  fromApp: '',
  pos: '',
  tickets: '',
  hours: '',
  labor: '',
  cogs: '',
  providers: {},
};

const statusBadgeClass = (status) =>
  status === TARGET_STATUS.NEEDS_ATTENTION
    ? 'text-red-700 bg-red-50'
    : 'text-emerald-700 bg-emerald-50';

const metricStatus = (actual, target, metric, sales) => {
  if (metricHigherIsBetter(metric)) {
    return targetStatusForMetric(actual, target, metric, { tolerance: 0.01 });
  }
  return targetStatusForRecordedCost(actual, target, metric, { sales, tolerance: 0.01 });
};

const vsStatusText = (actual, target, metric, detail, sales) => {
  const status = metricStatus(actual, target, metric, sales);
  if (!metricHigherIsBetter(metric) && !costResultIsComplete({ sales, actual, metric })) {
    return targetStatusLabel(status);
  }
  if (status === TARGET_STATUS.ON_TARGET) return targetStatusLabel(status);
  return targetStatusWithDetail(status, detail);
};

const amountStatusBadge = (actual, target, metric, sales) => {
  if (!(Number(target) > 0)) return null;
  const status = metricStatus(actual, target, metric, sales);
  const higherIsBetter = metricHigherIsBetter(metric);
  let detail = '';
  const incompleteCost = !higherIsBetter && !costResultIsComplete({ sales, actual, metric });
  if (status !== TARGET_STATUS.ON_TARGET && !incompleteCost) {
    if (higherIsBetter) {
      detail =
        actual < target
          ? `${formatMoney(target - actual)} below budget`
          : `${formatMoney(actual - target)} above budget`;
    } else {
      detail =
        actual > target
          ? `${formatMoney(actual - target)} over budget`
          : `${formatMoney(target - actual)} left to spend`;
    }
  }
  return {
    text: targetStatusWithDetail(status, detail),
    className: statusBadgeClass(status),
  };
};

const profitStatusBadge = (actual, projected) => {
  const status = metricStatus(actual, projected, 'profit');
  if (Math.abs(projected - actual) < 0.01) {
    return {
      text: targetStatusLabel(TARGET_STATUS.ON_TARGET),
      className: statusBadgeClass(TARGET_STATUS.ON_TARGET),
    };
  }
  return {
    text: targetStatusWithDetail(
      status,
      actual < projected
        ? `${formatMoney(projected - actual)} under projection`
        : `${formatMoney(actual - projected)} over projection`
    ),
    className: statusBadgeClass(status),
  };
};

const CATEGORY_STYLES = {
  sales: {
    card: 'bg-orange-50 border-orange-200',
    hover: 'hover:border-orange-400',
    label: 'text-orange-700',
    action: 'text-orange-600',
  },
  cogs: {
    card: 'bg-sky-50 border-sky-200',
    hover: 'hover:border-sky-400',
    label: 'text-sky-700',
    action: 'text-sky-700',
  },
  labor: {
    card: 'bg-violet-50 border-violet-200',
    hover: 'hover:border-violet-400',
    label: 'text-violet-700',
    action: 'text-violet-700',
  },
  profit: {
    card: 'bg-slate-50 border-slate-200',
    hover: 'hover:border-slate-400',
    label: 'text-slate-700',
    action: 'text-slate-700',
  },
};

const GlanceCard = ({
  label,
  value,
  hint,
  badge,
  actionLabel,
  onClick,
  interactive = true,
  category = 'profit',
}) => {
  const style = CATEGORY_STYLES[category] || CATEGORY_STYLES.profit;
  const className = [
    `text-left border rounded-xl p-5 min-h-[190px] flex flex-col gap-2 ${style.card}`,
    interactive ? `${style.hover} cursor-pointer` : '',
  ].join(' ');

  const content = (
    <>
      <span className={`font-extrabold ${style.label}`}>{label}</span>
      <strong className="text-[31px] leading-none text-slate-800">{value}</strong>
      {hint ? <small className="text-slate-500">{hint}</small> : null}
      {badge ? (
        <span className={`text-sm font-bold rounded-md px-2 py-1 w-fit ${badge.className}`}>
          {badge.text}
        </span>
      ) : null}
      {actionLabel ? (
        <span className={`mt-auto text-sm font-bold ${style.action}`}>{actionLabel}</span>
      ) : (
        <span className="mt-auto" />
      )}
    </>
  );

  if (!interactive) {
    return <div className={className}>{content}</div>;
  }

  return (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
};

const MetricBox = ({ label, value }) => (
  <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-4 min-w-[160px] flex-1">
    <div className="text-[11px] font-extrabold tracking-wider uppercase text-orange-700">
      {label}
    </div>
    <div className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-slate-900 mt-1.5 leading-none">
      {value}
    </div>
  </div>
);

const DayGlanceCard = ({ label, value, hint, category = 'profit', tone = 'default' }) => {
  const categoryStyle = CATEGORY_STYLES[category];
  const toneClass = categoryStyle
    ? categoryStyle.card
    : {
        default: 'bg-slate-50 border-slate-200',
        good: 'bg-emerald-50 border-emerald-200',
        alert: 'bg-red-50 border-red-200',
        emphasis: 'bg-orange-50 border-orange-200',
      }[tone] || 'bg-slate-50 border-slate-200';
  const valueClass = {
    default: 'text-slate-900',
    good: 'text-emerald-700',
    alert: 'text-red-700',
    emphasis: 'text-orange-600',
  }[tone] || 'text-slate-900';
  const labelClass = categoryStyle?.label || 'text-slate-500';

  return (
    <div className={`rounded-xl border p-4 min-h-[106px] ${toneClass}`}>
      <div className={`text-[11px] font-extrabold tracking-wider uppercase ${labelClass}`}>
        {label}
      </div>
      <div className={`text-[28px] font-extrabold tracking-tight mt-2 leading-none ${valueClass}`}>
        {value}
      </div>
      {hint ? <div className="text-xs text-slate-500 mt-2">{hint}</div> : null}
    </div>
  );
};

const CloseDayOverview = ({
  dashboardData,
  weekDays = [],
  selectedDate,
  refreshDashboardData,
  onOpenSection,
  isSquareConnected = false,
  posProvider = null,
}) => {
  const {
    saveDashboardData,
    completeOnboardingData,
    restaurantGoals,
  } = useStore();
  const [panelOpen, setPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [form, setForm] = useState(emptyForm);

  const channels = useMemo(
    () => getSalesChannelsConfig(completeOnboardingData),
    [completeOnboardingData]
  );
  const providers = useMemo(
    () => getOnboardingProviders(completeOnboardingData),
    [completeOnboardingData]
  );
  const laborMethod = restaurantGoals?.labor_record_method || 'daily-hours-costs';
  const showHours = laborMethod !== 'cost-only';
  const showLaborCost = laborMethod !== 'hours-only';

  const days = useMemo(() => {
    const entries = dashboardData?.daily_entries || [];
    const sourceDays = weekDays.length > 0
      ? weekDays
      : Array.from({ length: 7 }, (_, i) => {
          const date = dayjs(selectedDate).add(i, 'day');
          return { date, dayName: date.format('dddd') };
        });
    return sourceDays.slice(0, 7).map((day) => {
      const dateKey = day.date.format('YYYY-MM-DD');
      const entry = entries.find((row) => row.date === dateKey) || {};
      const sales = entry['Sales Performance'] || {};
      const labor = entry['Labor Performance'] || {};
      const cogs = entry['COGS Performance'] || {};
      const profit = entry.Profit || entry['Profit After COGS & Labor'] || {};
      const open = isRestaurantOpen(sales.restaurant_open ?? entry.restaurant_open ?? 1);
      const reviewed = isDayClosedForReview(entry);
      const entered = dayHasEnteredActuals(entry);
      return {
        date: day.date,
        dateKey,
        dayName: day.dayName || day.date.format('dddd'),
        open,
        reviewed,
        entered,
        entry,
        sales,
        labor,
        cogs,
        profit,
      };
    });
  }, [dashboardData, weekDays, selectedDate]);

  const enteredCount = days.filter((day) => day.entered || day.reviewed).length;
  const closedCount = days.filter((day) => day.reviewed).length;

  const hasDailyEntries = (dashboardData?.daily_entries || []).length > 0;
  const salesBudget = parseAmount(dashboardData?.['Sales Performance']?.sales_budget);
  const salesActual = hasDailyEntries
    ? sumOpenDayValues(days, (day) => closeOutDaySalesAmount(day.sales))
    : parseAmount(dashboardData?.['Sales Performance']?.net_sales_actual);
  const salesTickets = hasDailyEntries
    ? sumOpenDayValues(days, (day) => day.sales.daily_tickets)
    : parseAmount(dashboardData?.['Sales Performance']?.daily_tickets);
  const salesAvg = salesTickets > 0
    ? salesActual / salesTickets
    : parseAmount(dashboardData?.['Sales Performance']?.average_daily_ticket);
  const cogsBudget = parseAmount(dashboardData?.['COGS Performance']?.cogs_budget);
  const cogsActual = hasDailyEntries
    ? sumOpenDayValues(days, (day) => day.cogs.cogs_actual)
    : parseAmount(dashboardData?.['COGS Performance']?.cogs_actual);
  const cogsLeft = cogsBudget - cogsActual;
  const cogsUsed = budgetUsedPercent(cogsActual, cogsBudget);

  const laborBudget = parseAmount(dashboardData?.['Labor Performance']?.budgeted_labor_dollars);
  const laborActual = hasDailyEntries
    ? sumOpenDayValues(days, (day) => day.labor.actual_labor_dollars)
    : parseAmount(dashboardData?.['Labor Performance']?.actual_labor_dollars);
  const laborHoursFromDays = sumOpenDayValues(days, (day) => day.labor.labor_hours_actual);
  const laborHours = laborHoursFromDays > 0
    ? laborHoursFromDays
    : parseAmount(dashboardData?.['Labor Performance']?.labor_hours_actual);
  const laborLeft = laborBudget - laborActual;
  const laborUsed = budgetUsedPercent(laborActual, laborBudget);
  const laborRate = laborHours > 0 ? laborActual / laborHours : 0;

  const profitActual = salesActual - cogsActual - laborActual;
  const profitProjected = salesBudget - cogsBudget - laborBudget;
  const profitDelta = profitProjected - profitActual;

  const currentDay = days[selectedIndex] || days[0];

  const dayGlance = useMemo(() => {
    if (!currentDay) return null;
    const daySalesBudget = parseAmount(currentDay.sales.sales_budget);
    const daySalesActual = closeOutDaySalesAmount(currentDay.sales);
    const daySalesShort = daySalesBudget - daySalesActual;
    const dayTickets = parseAmount(currentDay.sales.daily_tickets);
    const dayAvg = dayTickets > 0
      ? daySalesActual / dayTickets
      : parseAmount(currentDay.sales.average_daily_ticket);

    const dayCogsBudget = parseAmount(currentDay.cogs.cogs_budget);
    const dayCogsActual = parseAmount(currentDay.cogs.cogs_actual);
    const dayCogsLeft = dayCogsBudget - dayCogsActual;

    const dayLaborBudget = parseAmount(currentDay.labor.budgeted_labor_dollars);
    const dayLaborActual = parseAmount(currentDay.labor.actual_labor_dollars);
    const dayLaborLeft = dayLaborBudget - dayLaborActual;
    const dayHours = parseAmount(currentDay.labor.labor_hours_actual);

    const dayProfitActual = parseAmount(currentDay.profit.profit_after_cogs_labor)
      || (daySalesActual - dayCogsActual - dayLaborActual);
    const dayProfitProjected = daySalesBudget - dayCogsBudget - dayLaborBudget;
    const dayProfitDelta = dayProfitProjected - dayProfitActual;

    return {
      sales: {
        value: formatMoney(daySalesActual),
        hint: daySalesBudget > 0
          ? `Net sales · ${formatMoney(daySalesBudget)} budget`
          : 'Net sales for this day',
        tone: daySalesBudget <= 0
          ? 'default'
          : daySalesShort > 0.009
            ? 'emphasis'
            : daySalesShort < -0.009
              ? 'good'
              : 'default',
        vs: daySalesBudget <= 0
          ? null
          : vsStatusText(
              daySalesActual,
              daySalesBudget,
              'sales',
              daySalesShort > 0
                ? `${formatMoney(daySalesShort)} below budget`
                : `${formatMoney(Math.abs(daySalesShort))} above budget`
            ),
        tickets: dayTickets,
        avg: dayAvg,
      },
      cogs: {
        value: formatMoney(dayCogsActual),
        hint: dayCogsBudget > 0
          ? `Actual COGS · ${formatMoney(dayCogsBudget)} budget`
          : 'Actual COGS for this day',
        tone: dayCogsBudget <= 0
          ? 'default'
          : dayCogsLeft < 0
            ? 'alert'
            : 'good',
        vs: dayCogsBudget <= 0
          ? null
          : vsStatusText(
              dayCogsActual,
              dayCogsBudget,
              'cogs',
              dayCogsLeft < 0
                ? `${formatMoney(Math.abs(dayCogsLeft))} over budget`
                : `${formatMoney(dayCogsLeft)} left to spend`,
              daySalesActual
            ),
      },
      hours: dayHours,
      hourlyRate: dayHours > 0 ? dayLaborActual / dayHours : 0,
      labor: {
        value: formatMoney(dayLaborActual),
        hint: dayLaborBudget > 0
          ? `Actual labor · ${formatMoney(dayLaborBudget)} budget`
          : 'Actual labor for this day',
        tone: dayLaborBudget <= 0
          ? 'default'
          : dayLaborLeft < 0
            ? 'alert'
            : 'good',
        vs: dayLaborBudget <= 0
          ? null
          : vsStatusText(
              dayLaborActual,
              dayLaborBudget,
              'labor',
              dayLaborLeft < 0
                ? `${formatMoney(Math.abs(dayLaborLeft))} over budget`
                : `${formatMoney(Math.max(0, dayLaborLeft))} left to spend`,
              daySalesActual
            ),
      },
      profit: {
        value: formatMoney(dayProfitActual),
        hint: daySalesBudget > 0 || dayCogsBudget > 0 || dayLaborBudget > 0
          ? `Projected ${formatMoney(dayProfitProjected)}`
          : 'Sales − COGS − Labor',
        tone: Math.abs(dayProfitDelta) < 0.01
          ? 'default'
          : dayProfitDelta > 0
            ? 'alert'
            : 'good',
        vs: vsStatusText(
          dayProfitActual,
          dayProfitProjected,
          'profit',
          dayProfitDelta > 0
            ? `${formatMoney(dayProfitDelta)} under projection`
            : `${formatMoney(Math.abs(dayProfitDelta))} over projection`
        ),
      },
    };
  }, [currentDay]);

  const loadDay = (index) => {
    const day = days[index];
    if (!day) return;
    const providerValues = {};
    providers.forEach((provider) => {
      providerValues[providerFieldName(provider)] = String(readThirdPartyAmount(day.sales, provider) || '');
    });
    setSelectedIndex(index);
    setForm({
      instore: String(parseAmount(day.sales.actual_sales_in_store) || ''),
      online: String(parseAmount(day.sales.actual_sales_online) || ''),
      fromApp: String(parseAmount(day.sales.actual_sales_app_online) || ''),
      pos: String(posUnallocatedAmount(day.sales) || ''),
      tickets: String(parseAmount(day.sales.daily_tickets) || ''),
      hours: String(parseAmount(day.labor.labor_hours_actual) || ''),
      labor: String(parseAmount(day.labor.actual_labor_dollars) || ''),
      cogs: String(parseAmount(day.cogs.cogs_actual) || ''),
      providers: providerValues,
    });
    setPanelOpen(true);
  };

  const openNextOpenDay = () => {
    const next = days.findIndex((day) => day.open && !day.reviewed);
    loadDay(next >= 0 ? next : 0);
  };

  const weekStart = weekDays[0]?.date?.format('YYYY-MM-DD')
    || (selectedDate ? dayjs(selectedDate).format('YYYY-MM-DD') : null);

  const saveDay = async (closeAfterSave) => {
    if (!currentDay || !weekStart) {
      message.error('Select a week before entering a day.');
      return;
    }
    if (!currentDay.open) {
      message.warning('This day is marked closed for service. Open it from Sales actuals if the restaurant operated.');
      return;
    }

    const instore = roundToCents(form.instore);
    const online = roundToCents(form.online);
    const fromApp = roundToCents(form.fromApp);
    const pos = roundToCents(form.pos);
    const tickets = Math.max(0, Math.floor(parseAmount(form.tickets)));
    const hours = roundToCents(form.hours);
    const labor = roundToCents(form.labor);
    const cogs = roundToCents(form.cogs);
    const providerAmounts = {};
    let providerTotal = 0;
    providers.forEach((provider) => {
      const key = providerFieldName(provider);
      const amount = roundToCents(form.providers?.[key]);
      providerAmounts[key] = amount;
      providerTotal += amount;
    });
    const net = roundToCents(instore + online + fromApp + providerTotal + pos);
    const avgTicket = tickets > 0 ? Math.round(net / tickets) : 0;
    const reviewed = closeAfterSave ? !currentDay.reviewed : currentDay.reviewed;

    setSaving(true);
    try {
      const beforeFingerprints = captureCloseOutFingerprintsBeforeSave();
      await saveDashboardData({
        week_start: weekStart,
        section: 'Sales Performance',
        section_data: {
          weekly: {},
          daily: [{
            date: currentDay.dateKey,
            day: currentDay.dayName,
            actual_sales_in_store: instore,
            actual_sales_app_online: fromApp,
            actual_sales_online: online,
            actual_sales_pos_unallocated: pos,
            net_sales_actual: net,
            daily_tickets: tickets,
            average_daily_ticket: avgTicket,
            restaurant_open: 1,
            day_closed: reviewed,
            ...providerAmounts,
          }],
        },
      });
      markSalesEnteredDates([currentDay.dateKey]);

      await saveDashboardData({
        week_start: weekStart,
        section: 'Labor Performance',
        section_data: {
          weekly: {},
          daily: [{
            date: currentDay.dateKey,
            day: currentDay.dayName,
            labor_hours_actual: hours,
            actual_labor_dollars: labor,
          }],
        },
      });

      await saveDashboardData({
        week_start: weekStart,
        section: 'COGS Performance',
        section_data: {
          weekly: {},
          daily: [{
            date: currentDay.dateKey,
            cogs_actual: cogs,
          }],
        },
      });

      recordCloseOutSessionChanges(beforeFingerprints, 'labor');
      if (refreshDashboardData) {
        await refreshDashboardData();
      }
      setPanelOpen(false);
      message.success(
        reviewed
          ? `${currentDay.dayName} saved and marked complete.`
          : `${currentDay.dayName} saved. You can mark it complete when ready.`
      );
    } catch (error) {
      message.error(error?.message || 'Could not save this day.');
    } finally {
      setSaving(false);
    }
  };

  const tileStatus = (day) => {
    if (!day.open) {
      return {
        label: 'Closed · no service',
        className: 'bg-slate-100 border-slate-200',
        status: 'text-slate-500',
      };
    }
    if (day.reviewed) {
      return {
        label: '✓ Complete',
        className: 'bg-emerald-50 border-emerald-200',
        status: 'text-emerald-700',
      };
    }
    if (day.entered) {
      return {
        label: 'Saved · open',
        className: 'bg-amber-50 border-amber-200',
        status: 'text-amber-700',
      };
    }
    return {
      label: 'Needs review',
      className: 'bg-slate-50 border-slate-200',
      status: 'text-amber-700',
    };
  };

  const salesBadgeDisplay = amountStatusBadge(salesActual, salesBudget, 'sales');
  const cogsBadgeDisplay = amountStatusBadge(cogsActual, cogsBudget, 'cogs', salesActual);
  const laborBadgeDisplay = amountStatusBadge(laborActual, laborBudget, 'labor', salesActual);
  const profitBadgeDisplay = profitStatusBadge(profitActual, profitProjected);

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 border-l-4 border-l-orange-500 rounded-xl p-5">
        <h2 className="text-xl font-bold text-slate-800 m-0">What is Close Day?</h2>
        <p className="text-sm text-slate-500 mt-2 mb-0 leading-relaxed">
          Close Day is your daily check-in: enter or sync the day&apos;s <strong className="text-slate-700">net sales, labor, and COGS</strong>,
          review the numbers, then mark the day complete. Completing a day means its figures are ready for your weekly
          performance view. You can reopen a day to correct it. This does not mark the restaurant as closed for service.
        </p>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <h2 className="text-[22px] font-bold text-slate-800 m-0">Your week at a glance</h2>
        <p className="text-sm text-slate-500 mt-1 mb-5">Choose a category to see its weekly totals and daily actuals.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <GlanceCard
            label="Sales"
            category="sales"
            value={formatMoney(salesActual)}
            hint={`Net sales · ${formatMoney(salesBudget)} budget`}
            badge={salesBadgeDisplay}
            actionLabel="Open Sales"
            onClick={() => onOpenSection?.('sales')}
          />
          <GlanceCard
            label="COGS"
            category="cogs"
            value={formatMoney(cogsActual)}
            hint={`Actual COGS · ${formatMoney(cogsBudget)} budget`}
            badge={cogsBadgeDisplay}
            actionLabel="Open COGS"
            onClick={() => onOpenSection?.('cogs')}
          />
          <GlanceCard
            label="Labor"
            category="labor"
            value={formatMoney(laborActual)}
            hint={`Actual labor · ${formatMoney(laborBudget)} budget`}
            badge={laborBadgeDisplay}
            actionLabel="Open Labor"
            onClick={() => onOpenSection?.('labor')}
          />
          <GlanceCard
            label="Profit"
            category="profit"
            value={formatMoney(profitActual)}
            hint={`After COGS & labor · ${formatMoney(profitProjected)} projected`}
            badge={profitBadgeDisplay}
            interactive={false}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
          <MetricBox
            label="Tickets this week"
            value={salesTickets ? Math.round(salesTickets).toLocaleString('en-US') : '—'}
          />
          <MetricBox
            label="Average ticket"
            value={salesTickets ? formatMoney(salesAvg) : '—'}
          />
          <MetricBox
            label="Total hours"
            value={laborHours > 0 ? formatHours(laborHours) : '—'}
          />
          <MetricBox
            label="Avg hourly rate"
            value={laborHours > 0 ? `${formatMoney(laborRate)}/hr` : '—'}
          />
        </div>

        <div className="border-t border-slate-100 pt-4 mt-4 text-sm text-slate-500">
          {enteredCount} of 7 days entered · {closedCount} of 7 days complete
          {cogsUsed > 0 || laborUsed > 0
            ? ` · COGS ${formatUsedPercent(cogsActual, cogsBudget)} used · Labor ${formatUsedPercent(laborActual, laborBudget)} used`
            : ''}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800 m-0">Your seven days</h2>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              {enteredCount} of 7 days entered · {closedCount} of 7 days complete. Select a day to review or update it.
            </p>
          </div>
          <Button type="primary" className="!bg-orange-500 !border-orange-500 font-semibold" onClick={openNextOpenDay}>
            + Enter a day
          </Button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5 mt-4">
          {days.map((day, index) => {
            const status = tileStatus(day);
            const daySales = closeOutDaySalesAmount(day.sales);
            const showSales = day.entered || day.reviewed || daySales > 0;
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => loadDay(index)}
                className={`text-left rounded-lg border px-3 py-3 min-h-[92px] ${status.className}`}
              >
                <strong className="block text-slate-800">{day.date.format('ddd')}</strong>
                <small className="block text-slate-500 mt-1">{day.date.format('MMM D')}</small>
                {showSales ? (
                  <span className="block text-sm font-extrabold text-slate-800 mt-1">{formatMoney(daySales)}</span>
                ) : null}
                <span className={`block text-xs font-bold mt-2 ${status.status}`}>{status.label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 mt-3 mb-0">
          {isSquareConnected
            ? 'Sync POS from the header to pull sales and labor. COGS is still entered here.'
            : 'No POS connection? Enter each day manually. Grow and Pro users can also connect an eligible POS and sync.'}
        </p>
      </section>

      {panelOpen && currentDay ? (
        <>
          {dayGlance ? (
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-orange-600 m-0">Day at a glance</h2>
                  <p className="text-xs text-slate-500 mt-1 mb-0">
                    {currentDay.date.format('dddd, MMM D')} — same snapshot style as your Sales, COGS, and Labor tabs.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                <DayGlanceCard
                  label="Sales"
                  category="sales"
                  value={dayGlance.sales.value}
                  hint={[dayGlance.sales.hint, dayGlance.sales.vs].filter(Boolean).join(' · ')}
                  tone={dayGlance.sales.tone}
                />
                <DayGlanceCard
                  label="COGS"
                  category="cogs"
                  value={dayGlance.cogs.value}
                  hint={[dayGlance.cogs.hint, dayGlance.cogs.vs].filter(Boolean).join(' · ')}
                  tone={dayGlance.cogs.tone}
                />
                <DayGlanceCard
                  label="Labor"
                  category="labor"
                  value={dayGlance.labor.value}
                  hint={[dayGlance.labor.hint, dayGlance.labor.vs].filter(Boolean).join(' · ')}
                  tone={dayGlance.labor.tone}
                />
                <DayGlanceCard
                  label="Profit"
                  category="profit"
                  value={dayGlance.profit.value}
                  hint={[dayGlance.profit.hint, dayGlance.profit.vs].filter(Boolean).join(' · ')}
                  tone={dayGlance.profit.tone}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
                <MetricBox
                  label="Tickets today"
                  value={dayGlance.sales.tickets > 0
                    ? Math.round(dayGlance.sales.tickets).toLocaleString('en-US')
                    : '—'}
                />
                <MetricBox
                  label="Average ticket"
                  value={dayGlance.sales.tickets > 0 ? formatMoney(dayGlance.sales.avg) : '—'}
                />
                <MetricBox
                  label="Total hours"
                  value={dayGlance.hours > 0 ? formatHours(dayGlance.hours) : '—'}
                />
                <MetricBox
                  label="Avg hourly rate"
                  value={dayGlance.hours > 0 ? `${formatMoney(dayGlance.hourlyRate)}/hr` : '—'}
                />
              </div>
            </section>
          ) : null}

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-xl font-bold text-slate-800 m-0">Enter a day</h2>
            <p className="text-sm text-slate-500 mt-1">
              Enter net sales without tax, tips, or service charges. Add actual labor hours and cost, plus COGS spent.
              Saving keeps the day open until you mark it complete.
            </p>
            <label className="grid gap-1 text-sm font-bold text-slate-600 mb-4 max-w-xs">
              Day
              <Select
                value={String(selectedIndex)}
                onChange={(value) => loadDay(Number(value))}
                options={days.map((day, index) => ({
                  value: String(index),
                  label: `${day.date.format('ddd')} · ${day.date.format('MMM D')}${day.open ? '' : ' (no service)'}`,
                }))}
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {channels.in_store ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  In-store sales ($)
                  <Input value={form.instore} onChange={(e) => setForm((prev) => ({ ...prev, instore: e.target.value }))} />
                </label>
              ) : null}
              {channels.from_app ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  App sales ($)
                  <Input value={form.fromApp} onChange={(e) => setForm((prev) => ({ ...prev, fromApp: e.target.value }))} />
                </label>
              ) : null}
              {channels.online ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  Online sales ($)
                  <Input value={form.online} onChange={(e) => setForm((prev) => ({ ...prev, online: e.target.value }))} />
                </label>
              ) : null}
              {shouldShowPosSales(days.map((day) => day.sales), posProvider)
                || parseAmount(form.pos) > 0
                || currentDay?.sales?.sales_basis === 'net_only' ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  {posProvider === 'genius' ? 'Genius sales ($)' : posProvider === 'toast' ? 'Toast sales ($)' : 'POS sales ($)'}
                  <Input value={form.pos} onChange={(e) => setForm((prev) => ({ ...prev, pos: e.target.value }))} />
                </label>
              ) : null}
              {providers.map((provider) => {
                const key = providerFieldName(provider);
                return (
                  <label key={key} className="grid gap-1 text-sm font-bold text-slate-600">
                    {provider.provider_name} sales ($)
                    <Input
                      value={form.providers[key] || ''}
                      onChange={(e) => setForm((prev) => ({
                        ...prev,
                        providers: { ...prev.providers, [key]: e.target.value },
                      }))}
                    />
                  </label>
                );
              })}
              <label className="grid gap-1 text-sm font-bold text-slate-600">
                Number of tickets
                <Input value={form.tickets} onChange={(e) => setForm((prev) => ({ ...prev, tickets: e.target.value }))} />
              </label>
              {showHours ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  Labor hours
                  <Input value={form.hours} onChange={(e) => setForm((prev) => ({ ...prev, hours: e.target.value }))} />
                </label>
              ) : null}
              {showLaborCost ? (
                <label className="grid gap-1 text-sm font-bold text-slate-600">
                  Labor cost ($)
                  <Input value={form.labor} onChange={(e) => setForm((prev) => ({ ...prev, labor: e.target.value }))} />
                </label>
              ) : null}
              <label className="grid gap-1 text-sm font-bold text-slate-600">
                COGS spent ($)
                <Input value={form.cogs} onChange={(e) => setForm((prev) => ({ ...prev, cogs: e.target.value }))} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <Button type="primary" className="!bg-orange-500 !border-orange-500 font-semibold" loading={saving} onClick={() => saveDay(false)}>
                Save day
              </Button>
              <Button loading={saving} onClick={() => saveDay(true)}>
                {currentDay.reviewed ? 'Save & reopen day' : 'Save & complete day'}
              </Button>
              <Button onClick={() => setPanelOpen(false)}>Cancel</Button>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};

export default CloseDayOverview;
