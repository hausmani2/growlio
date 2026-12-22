import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { budgetUsedPercent, formatUsedPercent, sumOpenDayValues } from './closeDayUtils.js';

describe('formatUsedPercent', () => {
  it('rounds budget-used percents to one decimal', () => {
    assert.equal(formatUsedPercent(500, 2787.25), '17.9%');
    assert.equal(formatUsedPercent(1304.41, 2705.29), '48.2%');
  });

  it('returns 0.0% when the budget is missing', () => {
    assert.equal(budgetUsedPercent(100, 0), 0);
    assert.equal(formatUsedPercent(100, 0), '0.0%');
  });
});

describe('sumOpenDayValues', () => {
  it('adds entered daily amounts and skips closed days', () => {
    const days = [
      { open: true, sales: { net_sales_actual: '930.00' } },
      { open: true, sales: { net_sales_actual: '600.00' } },
      { open: false, sales: { net_sales_actual: '500.00' } },
      { open: true, sales: { net_sales_actual: '1520.00' } },
    ];
    assert.equal(sumOpenDayValues(days, (day) => day.sales.net_sales_actual), 3050);
  });
});
