import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TARGET_STATUS,
  costResultIsComplete,
  planStatusFromCostPercent,
  targetStatus,
  targetStatusForCostPercent,
  targetStatusForMetric,
  targetStatusForRecordedCost,
  targetStatusFromPlan,
  targetStatusLabel,
  targetStatusWithDetail,
} from './performanceStatus.js';

describe('performance target statuses', () => {
  it('treats higher sales as favorable and lower sales as needing attention', () => {
    assert.equal(
      targetStatus(110, 100, { higherIsBetter: true }),
      TARGET_STATUS.BETTER_THAN_TARGET
    );
    assert.equal(
      targetStatus(90, 100, { higherIsBetter: true }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatus(100, 100, { higherIsBetter: true }),
      TARGET_STATUS.ON_TARGET
    );
  });

  it('treats lower costs as favorable and higher costs as needing attention', () => {
    assert.equal(targetStatus(25, 30), TARGET_STATUS.BETTER_THAN_TARGET);
    assert.equal(targetStatus(35, 30), TARGET_STATUS.NEEDS_ATTENTION);
    assert.equal(targetStatus(30, 30), TARGET_STATUS.ON_TARGET);
  });

  it('maps action-plan directions using each metric meaning', () => {
    assert.equal(targetStatusFromPlan('over', 'sales'), TARGET_STATUS.BETTER_THAN_TARGET);
    assert.equal(targetStatusFromPlan('behind', 'sales'), TARGET_STATUS.NEEDS_ATTENTION);
    assert.equal(targetStatusFromPlan('under', 'labor'), TARGET_STATUS.BETTER_THAN_TARGET);
    assert.equal(targetStatusFromPlan('over', 'cogs'), TARGET_STATUS.NEEDS_ATTENTION);
    assert.equal(targetStatusFromPlan('on_track', 'rent'), TARGET_STATUS.ON_TARGET);
  });

  it('uses the approved labels', () => {
    assert.equal(targetStatusLabel(TARGET_STATUS.ON_TARGET), 'On target');
    assert.equal(targetStatusLabel(TARGET_STATUS.BETTER_THAN_TARGET), 'Better than target');
    assert.equal(targetStatusLabel(TARGET_STATUS.NEEDS_ATTENTION), 'Needs attention');
  });

  it('maps sales and cost metrics with the same three labels', () => {
    assert.equal(
      targetStatusForMetric(90, 100, 'sales'),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatusForMetric(25, 30, 'labor'),
      TARGET_STATUS.BETTER_THAN_TARGET
    );
    assert.equal(
      targetStatusWithDetail(TARGET_STATUS.NEEDS_ATTENTION, '$120 under budget'),
      'Needs attention · $120 under budget'
    );
  });

  it('does not call missing or zero cost results better than target', () => {
    assert.equal(targetStatus(null, 18), TARGET_STATUS.NEEDS_ATTENTION);
    assert.equal(
      targetStatusForCostPercent(0, 18, 'labor', { sales: 0, amount: 0, score: 0 }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatusForCostPercent(0, 16, 'cogs', { sales: 0, amount: 0, score: 0 }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatusForCostPercent(0, 16, 'cogs', { sales: 4000, amount: 0, score: 100 }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatusForRecordedCost(0, 500, 'labor', { sales: 0 }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(costResultIsComplete({ sales: 4000, actual: 900, metric: 'cogs', score: 100 }), true);
    assert.equal(
      targetStatusForCostPercent(24.56, 26, 'cogs', { sales: 6638.1, amount: 1630, score: 100 }),
      TARGET_STATUS.BETTER_THAN_TARGET
    );
    assert.equal(
      targetStatusForCostPercent(30.25, 28, 'labor', { sales: 6638.1, amount: 2007.87, score: 85 }),
      TARGET_STATUS.NEEDS_ATTENTION
    );
    assert.equal(
      targetStatusForCostPercent(15, 15, 'operating_expenses', {
        sales: 6638.1,
        amount: 995.72,
        score: 100,
      }),
      TARGET_STATUS.ON_TARGET
    );
    assert.equal(planStatusFromCostPercent(30.13, 15), 'over');
    assert.equal(planStatusFromCostPercent(5.4, 15), 'under');
    assert.equal(planStatusFromCostPercent(15, 15), 'on_track');
  });
});
