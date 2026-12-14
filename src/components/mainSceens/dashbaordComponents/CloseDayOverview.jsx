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
  getOnboardingProviders,
  getSalesChannelsConfig,
  isDayClosedForReview,
  isRestaurantOpen,
  parseAmount,
  providerFieldName,
  readThirdPartyAmount,
  roundToCents,
} from '../../../utils/closeDayUtils';

const emptyForm = {
  instore: '',
  online: '',
  fromApp: '',
  tickets: '',
  hours: '',
  labor: '',
  cogs: '',
  providers: {},
};

const CloseDayOverview = ({
  dashboardData,
  weekDays = [],
  selectedDate,
  refreshDashboardData,
  onOpenSection,
  isSquareConnected = false,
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
      };
    });
  }, [dashboardData, weekDays, selectedDate]);

  const enteredCount = days.filter((day) => day.entered || day.reviewed).length;
  const closedCount = days.filter((day) => day.reviewed).length;

  const salesBudget = parseAmount(dashboardData?.['Sales Performance']?.sales_budget);
  const salesActual = parseAmount(dashboardData?.['Sales Performance']?.net_sales_actual);
  const salesTickets = parseAmount(dashboardData?.['Sales Performance']?.daily_tickets);
  const salesAvg = salesTickets > 0 ? salesActual / salesTickets : parseAmount(dashboardData?.['Sales Performance']?.average_daily_ticket);
  const salesShort = salesBudget - salesActual;

  const cogsBudget = parseAmount(dashboardData?.['COGS Performance']?.cogs_budget);
  const cogsActual = parseAmount(dashboardData?.['COGS Performance']?.cogs_actual);
  const cogsLeft = cogsBudget - cogsActual;
  const cogsUsed = budgetUsedPercent(cogsActual, cogsBudget);

  const laborBudget = parseAmount(dashboardData?.['Labor Performance']?.budgeted_labor_dollars);
  const laborActual = parseAmount(dashboardData?.['Labor Performance']?.actual_labor_dollars);
  const laborHours = parseAmount(dashboardData?.['Labor Performance']?.labor_hours_actual);
  const laborLeft = laborBudget - laborActual;
  const laborUsed = budgetUsedPercent(laborActual, laborBudget);
  const laborRate = laborHours > 0 ? laborActual / laborHours : 0;

  const currentDay = days[selectedIndex] || days[0];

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
    const net = roundToCents(instore + online + fromApp + providerTotal);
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
          ? `${currentDay.dayName} saved and closed.`
          : `${currentDay.dayName} saved. You can close it when ready.`
      );
    } catch (error) {
      message.error(error?.message || 'Could not save this day.');
    } finally {
      setSaving(false);
    }
  };

  const tileStatus = (day) => {
    if (!day.open) return { label: 'Closed · no service', className: 'bg-slate-100 border-slate-200', status: 'text-slate-500' };
    if (day.reviewed) return { label: '✓ Closed', className: 'bg-emerald-50 border-emerald-200', status: 'text-emerald-700' };
    if (day.entered) return { label: 'Saved · open', className: 'bg-amber-50 border-amber-200', status: 'text-amber-700' };
    return { label: 'Needs review', className: 'bg-slate-50 border-slate-200', status: 'text-amber-700' };
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 border-l-4 border-l-orange-500 rounded-xl p-5">
        <h2 className="text-xl font-bold text-slate-800 m-0">What is Close Day?</h2>
        <p className="text-sm text-slate-500 mt-2 mb-0 leading-relaxed">
          Close Day is your daily check-in: enter or sync the day&apos;s <strong className="text-slate-700">net sales, labor, and COGS</strong>,
          review the numbers, then mark the day closed. Closing a day means its figures are ready for your weekly
          performance view. You can reopen a day to correct it. This does not mark the restaurant as closed for service.
        </p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800 m-0">Your seven days</h2>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              {enteredCount} of 7 days entered · {closedCount} of 7 days closed. Select a day to review or update it.
            </p>
          </div>
          <Button type="primary" className="!bg-orange-500 !border-orange-500 font-semibold" onClick={openNextOpenDay}>
            + Enter a day
          </Button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5 mt-4">
          {days.map((day, index) => {
            const status = tileStatus(day);
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => loadDay(index)}
                className={`text-left rounded-lg border px-3 py-3 min-h-[92px] ${status.className}`}
              >
                <strong className="block text-slate-800">{day.date.format('ddd')}</strong>
                <small className="block text-slate-500 mt-1">{day.date.format('MMM D')}</small>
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
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-xl font-bold text-slate-800 m-0">Enter a day</h2>
          <p className="text-sm text-slate-500 mt-1">
            Enter net sales without tax, tips, or service charges. Add actual labor hours and cost, plus COGS spent.
            Saving keeps the day open until you mark it closed.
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
              {currentDay.reviewed ? 'Save & reopen day' : 'Save & close day'}
            </Button>
            <Button onClick={() => setPanelOpen(false)}>Cancel</Button>
          </div>
        </section>
      ) : null}

      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <h2 className="text-[22px] font-bold text-slate-800 m-0">Your week at a glance</h2>
        <p className="text-sm text-slate-500 mt-1 mb-5">Choose a category to see its weekly totals and daily actuals.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <button type="button" onClick={() => onOpenSection?.('sales')} className="text-left bg-slate-50 border border-slate-200 hover:border-orange-400 rounded-xl p-5 min-h-[210px] flex flex-col gap-2">
            <span className="text-orange-600 font-extrabold">Sales</span>
            <strong className="text-[31px] leading-none text-slate-800">{formatMoney(salesActual)}</strong>
            <small className="text-slate-500">Net sales · {formatMoney(salesBudget)} budget</small>
            <span className={`text-sm font-bold rounded-md px-2 py-1 w-fit ${salesShort > 0.009 ? 'text-red-700 bg-red-50' : 'text-emerald-700 bg-emerald-50'}`}>
              {salesShort > 0.009 ? `${formatMoney(salesShort)} below budget` : salesShort < -0.009 ? `${formatMoney(Math.abs(salesShort))} above budget` : 'On budget'}
            </span>
            <span className="mt-auto text-sm font-bold text-orange-600">Open Sales</span>
          </button>
          <button type="button" onClick={() => onOpenSection?.('cogs')} className="text-left bg-slate-50 border border-slate-200 hover:border-orange-400 rounded-xl p-5 min-h-[210px] flex flex-col gap-2">
            <span className="text-orange-600 font-extrabold">COGS</span>
            <strong className="text-[31px] leading-none text-slate-800">{formatMoney(cogsActual)}</strong>
            <small className="text-slate-500">Actual COGS · {formatMoney(cogsBudget)} budget</small>
            <span className={`text-sm font-bold rounded-md px-2 py-1 w-fit ${cogsLeft < 0 ? 'text-red-700 bg-red-50' : 'text-emerald-700 bg-emerald-50'}`}>
              {cogsLeft < 0 ? `${formatMoney(Math.abs(cogsLeft))} over budget` : `${formatMoney(cogsLeft)} left to spend`}
            </span>
            <span className="mt-auto text-sm font-bold text-orange-600">Open COGS</span>
          </button>
          <button type="button" onClick={() => onOpenSection?.('labor')} className="text-left bg-slate-50 border border-slate-200 hover:border-orange-400 rounded-xl p-5 min-h-[210px] flex flex-col gap-2">
            <span className="text-orange-600 font-extrabold">Labor</span>
            <strong className="text-[31px] leading-none text-slate-800">{formatMoney(laborActual)}</strong>
            <small className="text-slate-500">Actual labor · {formatMoney(laborBudget)} budget</small>
            <span className={`text-sm font-bold rounded-md px-2 py-1 w-fit ${laborLeft < 0 ? 'text-red-700 bg-red-50' : 'text-emerald-700 bg-emerald-50'}`}>
              {laborLeft < 0 ? `${formatMoney(Math.abs(laborLeft))} over budget` : `${formatMoney(Math.max(0, laborLeft))} left to spend`}
            </span>
            <span className="mt-auto text-sm font-bold text-orange-600">Open Labor</span>
          </button>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4 mt-4 text-sm text-slate-500">
          <span>{enteredCount} of 7 days entered · {closedCount} of 7 days closed</span>
          <span>
            {salesTickets ? `${salesTickets} tickets · ${formatMoney(salesAvg)} average` : laborHours ? `${formatHours(laborHours)} · ${formatMoney(laborRate)}/hr` : 'Review each category for daily actuals'}
          </span>
        </div>
      </section>
    </div>
  );
};

export default CloseDayOverview;
