import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  daySalesBreakdownParts,
  isSalesReview,
  closeOutDayNetSales,
  closeOutDaySalesAmount,
  posUnallocatedAmount,
  reportedSalesAmount,
  salesBasisNote,
  shouldShowPosSales,
  storedPosUnallocatedAmount,
  weekHasPosUnallocated,
} from './salesBasis.js';

describe('sales basis notes', () => {
  it('needs review outranks every other basis in a mixed week', () => {
    const note = salesBasisNote([
      { salesBasis: 'net' },
      { salesBasis: 'estimated_legacy' },
      { salesBasis: 'needs_review' },
    ]);
    assert.match(note.text, /review/i);
    assert.equal(note.tone, 'text-red-600');
  });

  it('estimated legacy is not labeled gross or verified net', () => {
    const note = salesBasisNote([
      { salesBasis: 'estimated_legacy' },
      { salesBasis: 'net' },
    ]);
    assert.match(note.text, /monthly total/i);
    assert.doesNotMatch(note.text, /verified net/i);
    assert.equal(note.tone, 'text-amber-700');
  });

  it('gross legacy, blank, and verified net keep distinct notes', () => {
    assert.match(salesBasisNote([{ salesBasis: 'gross_legacy' }]).text, /Not verified net/);
    assert.match(
      salesBasisNote([{ salesBasis: '', actualSalesInStore: '10' }]).text,
      /Gross Sales - Includes Tips/
    );
    const verified = salesBasisNote([{ salesBasis: 'manual', manualOverride: true }]);
    assert.match(verified.text, /Net sales exclude tax/);
    assert.match(verified.text, /Manually overridden/);
    assert.equal(verified.tone, 'text-green-700');
  });

  it('day sales breakdown lists only present tax tip service discount amounts', () => {
    assert.deepEqual(
      daySalesBreakdownParts({
        salesTax: '12.50',
        tips: 0,
        serviceCharges: '3.00',
        discounts: '1.25',
      }),
      ['Tax $12.50', 'Service $3.00', 'Discounts $1.25']
    );
    assert.deepEqual(daySalesBreakdownParts({}), []);
  });

  it('a review day does not yield a sales amount for a percentage', () => {
    assert.equal(isSalesReview({ sales_review: true, reported_sales: '100.00' }), true);
    assert.equal(reportedSalesAmount({ sales_review: true, reported_sales: '100.00' }), null);
    assert.equal(reportedSalesAmount({ sales_basis: 'needs_review', net_sales_actual: '50' }), null);
    assert.equal(reportedSalesAmount({ reported_sales: null, sales_review: false }), null);
    assert.equal(
      reportedSalesAmount({ reported_sales: '4370.97', sales_basis: 'estimated_legacy' }),
      4370.97
    );
  });

  it('Close Out uses POS unallocated sales when a POS has no channel split', () => {
    assert.equal(
      closeOutDayNetSales(
        {
          netSalesActual: '1803.88',
          actualSalesInStore: 0,
          actualSalesAppOnline: 0,
          actualSalesOnline: 0,
          actualSalesPosUnallocated: '1803.88',
          salesBasis: 'net_only',
        },
        { in_store: true, from_app: true, online: true }
      ),
      1803.88
    );
    assert.equal(
      posUnallocatedAmount({
        salesBasis: 'net_only',
        netSalesActual: '1803.88',
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
      }),
      1803.88
    );
  });

  it('Close Out keeps Genius POS sales when net was saved without that column', () => {
    assert.equal(
      closeOutDaySalesAmount({
        sales_basis: 'manual',
        sales_review: true,
        reported_sales: null,
        net_sales_actual: '0.00',
        actual_sales_in_store: '0.00',
        actual_sales_app_online: '0.00',
        actual_sales_online: '0.00',
        actual_sales_pos_unallocated: '718.20',
      }),
      718.2
    );
  });

  it('Close Out still sums Square channel sales when they are present', () => {
    assert.equal(
      closeOutDayNetSales(
        {
          netSalesActual: '55.00',
          actualSalesInStore: '40.00',
          actualSalesAppOnline: '10.00',
          actualSalesOnline: '5.00',
          actualSalesPosUnallocated: 0,
          salesBasis: 'net',
        },
        { in_store: true, from_app: true, online: true }
      ),
      55
    );
  });

  it('Edit Actual Sales keeps an explicit POS zero instead of substituting net', () => {
    const day = {
      salesBasis: 'net_only',
      netSalesActual: '718.20',
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      actualSalesOnline: 0,
      actualSalesPosUnallocated: 0,
    };
    assert.equal(posUnallocatedAmount(day), 718.2);
    assert.equal(storedPosUnallocatedAmount(day), 0);
    assert.equal(
      closeOutDayNetSales(
        day,
        { in_store: true, from_app: true, online: true },
        [],
        { fallbackToNet: false }
      ),
      0
    );
  });

  it('shows the POS column for Genius even when this week still has no POS amount', () => {
    assert.equal(shouldShowPosSales([{ salesBasis: 'net' }], 'genius'), true);
    assert.equal(shouldShowPosSales([{ salesBasis: 'net' }], 'square'), false);
  });

  it('weekly Close Out total adds POS unallocated without double-counting Square channels', () => {
    const days = [
      {
        salesBasis: 'net',
        actualSalesInStore: 40,
        actualSalesAppOnline: 10,
        actualSalesOnline: 5,
        actualSalesPosUnallocated: 0,
        netSalesActual: 55,
      },
      {
        salesBasis: 'net_only',
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        actualSalesPosUnallocated: 25,
        netSalesActual: 25,
      },
    ];
    const weekly = days.reduce(
      (sum, day) => sum + closeOutDayNetSales(day, { in_store: true, from_app: true, online: true }),
      0
    );
    assert.equal(weekly, 80);
    assert.equal(weekHasPosUnallocated(days), true);
    assert.equal(weekHasPosUnallocated([days[0]]), false);
  });
});
