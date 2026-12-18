/**
 * Shared helpers for the Plan Your Week budget screen.
 * Keep display rounding separate from full-precision math.
 */

import dayjs from 'dayjs';
import weekOfYear from 'dayjs/plugin/weekOfYear';

dayjs.extend(weekOfYear);

export const parseBudgetNumber = (value) => {
  if (value === null || value === undefined || value === 'None' || value === '') {
    return 0;
  }
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

export const getEntryFixedCostBudget = (entry) => {
  if (!entry) return 0;
  if (
    entry.budgeted_fixed_cost_total !== undefined &&
    entry.budgeted_fixed_cost_total !== null &&
    entry.budgeted_fixed_cost_total !== 'None'
  ) {
    return parseBudgetNumber(entry.budgeted_fixed_cost_total);
  }
  if (Array.isArray(entry.fixed_costs_budget)) {
    return entry.fixed_costs_budget.reduce(
      (sum, cost) => sum + parseBudgetNumber(cost?.amount),
      0
    );
  }
  if (
    entry.fixed_cost_budget !== undefined &&
    entry.fixed_cost_budget !== null &&
    entry.fixed_cost_budget !== 'None'
  ) {
    return parseBudgetNumber(entry.fixed_cost_budget);
  }
  if (
    entry.fixed_cost_total !== undefined &&
    entry.fixed_cost_total !== null &&
    entry.fixed_cost_total !== 'None'
  ) {
    return parseBudgetNumber(entry.fixed_cost_total);
  }
  if (Array.isArray(entry.fixed_costs)) {
    return entry.fixed_costs.reduce(
      (sum, cost) => sum + parseBudgetNumber(cost?.amount),
      0
    );
  }
  return parseBudgetNumber(entry.fixed_cost);
};

export const getEntryVariableCostBudget = (entry) => {
  if (!entry) return 0;
  if (
    entry.budgeted_variable_cost_total !== undefined &&
    entry.budgeted_variable_cost_total !== null &&
    entry.budgeted_variable_cost_total !== 'None'
  ) {
    return parseBudgetNumber(entry.budgeted_variable_cost_total);
  }
  if (Array.isArray(entry.variable_costs_budget)) {
    return entry.variable_costs_budget.reduce(
      (sum, cost) => sum + parseBudgetNumber(cost?.amount),
      0
    );
  }
  if (
    entry.variable_cost_budget !== undefined &&
    entry.variable_cost_budget !== null &&
    entry.variable_cost_budget !== 'None'
  ) {
    return parseBudgetNumber(entry.variable_cost_budget);
  }
  if (
    entry.variable_cost_total !== undefined &&
    entry.variable_cost_total !== null &&
    entry.variable_cost_total !== 'None'
  ) {
    return parseBudgetNumber(entry.variable_cost_total);
  }
  if (
    entry.varibale_cost_total !== undefined &&
    entry.varibale_cost_total !== null &&
    entry.varibale_cost_total !== 'None'
  ) {
    return parseBudgetNumber(entry.varibale_cost_total);
  }
  if (Array.isArray(entry.variable_costs)) {
    return entry.variable_costs.reduce(
      (sum, cost) => sum + parseBudgetNumber(cost?.amount),
      0
    );
  }
  return parseBudgetNumber(entry.variable_cost);
};

/** Fixed + variable operating costs — matches LIO budget_authority opex. */
export const getEntryFixedExpensesBudget = (entry) =>
  getEntryFixedCostBudget(entry) + getEntryVariableCostBudget(entry);

export const getEntryAverageHourlyRate = (entry, fallbackRate = 0) => {
  const fromEntry = parseBudgetNumber(
    entry?.average_hourly_rate ?? entry?.avg_hourly_rate ?? entry?.averageHourlyRate
  );
  if (fromEntry > 0) return fromEntry;
  return parseBudgetNumber(fallbackRate);
};

export const getSummaryEntries = (summary) => {
  if (Array.isArray(summary?.data)) return summary.data;
  if (Array.isArray(summary?.daily_entries)) return summary.daily_entries;
  if (Array.isArray(summary)) return summary;
  return [];
};

export const resolveRestaurantOpen = (entry) => {
  const candidates = [
    entry?.restaurant_open,
    entry?.restaurantOpen,
    entry?.['Sales Performance']?.restaurant_open,
    entry?.sales_performance?.restaurant_open,
  ];

  for (const value of candidates) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === '0' || normalized === 'false') return false;
      if (normalized === '1' || normalized === 'true') return true;
    }
  }
  return true;
};

export const extractGoalPercents = (restaurantGoals) => {
  const foodPct = parseBudgetNumber(
    restaurantGoals?.cogs_goal ??
      restaurantGoals?.food_cost_goal ??
      restaurantGoals?.['Food Cost Details']?.data?.cogs_goal
  );
  const laborPct = parseBudgetNumber(
    restaurantGoals?.labour_goal ??
      restaurantGoals?.labor_goal ??
      restaurantGoals?.['Labor Information']?.data?.labour_goal
  );
  const hourlyRate = parseBudgetNumber(
    restaurantGoals?.avg_hourly_rate ??
      restaurantGoals?.average_hourly_rate ??
      restaurantGoals?.['Labor Information']?.data?.avg_hourly_rate
  );
  return { foodPct, laborPct, hourlyRate };
};

/**
 * Every $100 allocation from effective food/labor % of sales.
 * Remaining is for operating expenses and profit — not profit alone.
 */
export const buildHundredDollarAllocation = (foodPct, laborPct) => {
  const food = Number.isFinite(foodPct) ? foodPct : 0;
  const labor = Number.isFinite(laborPct) ? laborPct : 0;
  if (food <= 0 && labor <= 0) {
    return {
      foodPer100: null,
      laborPer100: null,
      remainingPer100: null,
      valid: false,
    };
  }
  const foodPer100 = Math.round(food);
  const laborPer100 = Math.round(labor);
  const remainingPer100 = Math.round(100 - food - labor);
  return {
    foodPer100,
    laborPer100,
    remainingPer100,
    valid: true,
  };
};

export const buildDailyPlanRows = (summary, restaurantGoals = null) => {
  const entries = getSummaryEntries(summary);
  const { hourlyRate: goalRate } = extractGoalPercents(restaurantGoals);

  return entries.map((entry, index) => {
    const dateKey = entry.month_start || entry.date || entry.day || `row-${index}`;
    const sales = parseBudgetNumber(entry.sales_budget);
    const food = parseBudgetNumber(entry.food_cost);
    const labor = parseBudgetNumber(entry.labour);
    const hours = parseBudgetNumber(entry.hours);
    const hourlyRate = getEntryAverageHourlyRate(entry, goalRate);
    const fixedExpenses = getEntryFixedExpensesBudget(entry);
    const apiProfit = parseBudgetNumber(entry.budgeted_profit_loss);
    const profit =
      entry.budgeted_profit_loss !== undefined &&
      entry.budgeted_profit_loss !== null &&
      entry.budgeted_profit_loss !== 'None' &&
      entry.budgeted_profit_loss !== ''
        ? apiProfit
        : sales - food - labor - fixedExpenses;
    const teamHours =
      hours > 0 ? hours : hourlyRate > 0 ? labor / hourlyRate : 0;

    return {
      key: `day-${dateKey}`,
      dateKey: String(dateKey),
      entry,
      sales,
      food,
      labor,
      hours: teamHours,
      hourlyRate,
      fixedExpenses,
      profit,
      restaurantOpen: resolveRestaurantOpen(entry),
    };
  });
};

export const buildWeekPlanTotals = (rows) => {
  return rows.reduce(
    (acc, row) => {
      if (!row.restaurantOpen) return acc;
      acc.sales += row.sales;
      acc.food += row.food;
      acc.labor += row.labor;
      acc.hours += row.hours;
      acc.fixedExpenses += row.fixedExpenses;
      acc.profit += row.profit;
      return acc;
    },
    { sales: 0, food: 0, labor: 0, hours: 0, fixedExpenses: 0, profit: 0 }
  );
};

/** Plan chip rate: prefer this week's carried Close Day rate, not Setup alone. */
export const planHourlyRateFromRows = (rows, fallbackRate = 0) => {
  const open = (rows || []).filter(
    (row) => row?.restaurantOpen !== false && Number(row?.hourlyRate) > 0
  );
  if (!open.length) return parseBudgetNumber(fallbackRate);
  let laborSum = 0;
  let hoursSum = 0;
  open.forEach((row) => {
    if (Number(row.labor) > 0 && Number(row.hours) > 0) {
      laborSum += Number(row.labor);
      hoursSum += Number(row.hours);
    }
  });
  if (hoursSum > 0) return laborSum / hoursSum;
  return open.reduce((sum, row) => sum + Number(row.hourlyRate), 0) / open.length;
};

export const effectivePercentsFromTotals = (totals, fallbackFoodPct, fallbackLaborPct) => {
  const sales = totals.sales || 0;
  if (sales <= 0) {
    return {
      foodPct: fallbackFoodPct,
      laborPct: fallbackLaborPct,
      isWeeklyAverage: false,
    };
  }
  return {
    foodPct: (totals.food / sales) * 100,
    laborPct: (totals.labor / sales) * 100,
    isWeeklyAverage: true,
  };
};

export const formatPlanCurrency = (value, { cents = false } = {}) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(cents ? n : Math.round(n));
};

export const formatPlanHours = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(n);
};

export const formatPlanPercent = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${Math.round(n)}%`;
};

export const findTightestDay = (rows) => {
  const openRows = rows.filter((row) => row.restaurantOpen && row.sales > 0);
  if (!openRows.length) return null;
  return openRows.reduce((tightest, row) =>
    row.profit < tightest.profit ? row : tightest
  );
};

/**
 * Build selectedWeekData for SalesDataModal so Budget Sales is prefilled from
 * the same daily summary the Plan Your Week table already shows.
 */
export const buildWeekDataForSalesModal = (startDate, endDate, summary) => {
  const start = dayjs(startDate);
  if (!start.isValid()) return null;
  const end = dayjs(endDate);
  const endDateValue = end.isValid() ? end : start.add(6, 'day');

  const entries = getSummaryEntries(summary);
  const byDate = new Map();
  entries.forEach((entry) => {
    const key = String(entry?.month_start || entry?.date || entry?.day || '').slice(
      0,
      10
    );
    if (key) byDate.set(key, entry);
  });

  const dailyData = [];
  for (let i = 0; i < 7; i += 1) {
    const date = start.add(i, 'day');
    const dateKey = date.format('YYYY-MM-DD');
    const entry = byDate.get(dateKey) || {};
    dailyData.push({
      key: `day-${dateKey}`,
      date,
      dayName: date.format('dddd'),
      ...Object.fromEntries(
        Object.entries(entry).filter(([key]) => key !== 'date' && key !== 'day')
      ),
      budgetedSales: parseBudgetNumber(entry.sales_budget ?? entry.salesBudget),
      actualSalesInStore: parseBudgetNumber(entry.actual_sales_in_store),
      actualSalesAppOnline: parseBudgetNumber(entry.actual_sales_app_online),
      dailyTickets: parseBudgetNumber(entry.daily_tickets),
      restaurant_open: resolveRestaurantOpen(
        Object.keys(entry).length ? entry : { restaurant_open: 1 }
      )
        ? 1
        : 0,
    });
  }

  return {
    startDate: start.format('YYYY-MM-DD'),
    endDate: endDateValue.format('YYYY-MM-DD'),
    weekNumber: start.week(),
    dailyData,
  };
};
