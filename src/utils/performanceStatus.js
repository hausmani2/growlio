export const TARGET_STATUS = Object.freeze({
  ON_TARGET: 'on_target',
  BETTER_THAN_TARGET: 'better_than_target',
  NEEDS_ATTENTION: 'needs_attention',
});

export const TARGET_STATUS_LABEL = Object.freeze({
  [TARGET_STATUS.ON_TARGET]: 'On target',
  [TARGET_STATUS.BETTER_THAN_TARGET]: 'Better than target',
  [TARGET_STATUS.NEEDS_ATTENTION]: 'Needs attention',
});

const HIGHER_IS_BETTER_METRICS = new Set(['sales', 'revenue', 'profit']);
const VARIABLE_COST_METRICS = new Set(['cogs', 'food', 'food_cost', 'labor', 'labour']);

export function metricHigherIsBetter(metric) {
  return HIGHER_IS_BETTER_METRICS.has(String(metric || '').trim().toLowerCase());
}

export function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function targetStatus(actual, target, { higherIsBetter = false, tolerance = 0.01 } = {}) {
  const actualValue = finiteNumber(actual);
  const targetValue = finiteNumber(target);
  if (actualValue === null || targetValue === null) {
    return TARGET_STATUS.NEEDS_ATTENTION;
  }

  const difference = actualValue - targetValue;
  if (Math.abs(difference) <= tolerance) return TARGET_STATUS.ON_TARGET;
  const favorable = higherIsBetter ? difference > 0 : difference < 0;
  return favorable ? TARGET_STATUS.BETTER_THAN_TARGET : TARGET_STATUS.NEEDS_ATTENTION;
}

export function targetStatusFromPlan(status, metric) {
  const value = String(status || '').trim().toLowerCase();
  if (value === 'on_track' || value === 'on_target') return TARGET_STATUS.ON_TARGET;

  const higherIsBetter = metricHigherIsBetter(metric);
  const favorable =
    (higherIsBetter && (value === 'over' || value === 'ahead')) ||
    (!higherIsBetter && value === 'under');
  if (favorable) return TARGET_STATUS.BETTER_THAN_TARGET;

  if (['behind', 'under', 'over', 'needs_attention'].includes(value)) {
    return TARGET_STATUS.NEEDS_ATTENTION;
  }
  return TARGET_STATUS.NEEDS_ATTENTION;
}

export function targetStatusLabel(status) {
  return TARGET_STATUS_LABEL[status] || TARGET_STATUS_LABEL[TARGET_STATUS.NEEDS_ATTENTION];
}

export function targetStatusTone(status) {
  if (status === TARGET_STATUS.NEEDS_ATTENTION) return 'error';
  return 'success';
}

export function targetStatusForMetric(actual, target, metric, options = {}) {
  return targetStatus(actual, target, {
    ...options,
    higherIsBetter: metricHigherIsBetter(metric),
  });
}

// Cost % of sales is only a real result when sales exist. Labor and food cost
// at $0 with sales recorded are missing entries, and a 0% gauge with score 0
// is the empty card, not a calculated zero.
export function costResultIsComplete({ sales, actual, metric, score } = {}) {
  const salesValue = finiteNumber(sales);
  const actualValue = finiteNumber(actual);
  if (salesValue === null || salesValue <= 0 || actualValue === null) return false;

  const key = String(metric || '').trim().toLowerCase();
  if (VARIABLE_COST_METRICS.has(key) && actualValue === 0) return false;

  const scoreValue = finiteNumber(score);
  if (scoreValue === 0 && actualValue === 0) return false;
  return true;
}

export function targetStatusForCostPercent(percentage, goal, metric, options = {}) {
  const { sales, amount, score, tolerance = 0.05 } = options;
  if (!costResultIsComplete({ sales, actual: amount, metric, score })) {
    return TARGET_STATUS.NEEDS_ATTENTION;
  }
  if (finiteNumber(percentage) === null || finiteNumber(goal) === null) {
    return TARGET_STATUS.NEEDS_ATTENTION;
  }
  return targetStatusForMetric(percentage, goal, metric, { tolerance });
}

export function targetStatusForRecordedCost(actual, target, metric, options = {}) {
  const { sales, tolerance = 0.01 } = options;
  if (!costResultIsComplete({ sales, actual, metric })) {
    return TARGET_STATUS.NEEDS_ATTENTION;
  }
  return targetStatusForMetric(actual, target, metric, { tolerance });
}

export function planStatusFromCostPercent(percentage, goal, tolerance = 0.05) {
  const status = targetStatus(percentage, goal, { higherIsBetter: false, tolerance });
  if (status === TARGET_STATUS.BETTER_THAN_TARGET) return 'under';
  if (status === TARGET_STATUS.ON_TARGET) return 'on_track';
  return 'over';
}

export function targetStatusChipClass(status) {
  if (targetStatusTone(status) === 'error') {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  return 'bg-emerald-50 text-emerald-700 border-emerald-200';
}

export function targetStatusWithDetail(status, detail) {
  const label = targetStatusLabel(status);
  const extra = String(detail || '').trim();
  return extra ? `${label} · ${extra}` : label;
}
