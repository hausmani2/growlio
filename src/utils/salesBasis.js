export function dayHasChannelSales(day) {
  return Object.keys(day || {}).some((key) => (
    key.startsWith('actualSales')
    && Math.abs(parseFloat(day[key]) || 0) > 0.009
  ));
}

function basisOf(day) {
  return day?.salesBasis || day?.sales_basis || '';
}

export function isSalesReview(sales) {
  if (!sales) return false;
  if (sales.sales_review === true || sales.salesReview === true) return true;
  return basisOf(sales) === 'needs_review';
}

function amountOf(value) {
  const amount = parseFloat(value);
  return Number.isFinite(amount) ? amount : 0;
}

export function channelSalesTotal(day, channelsConfig = {}, providers = [], options = {}) {
  if (!day) return 0;
  let total = 0;
  if (channelsConfig.in_store) {
    total += amountOf(day.actualSalesInStore ?? day.actual_sales_in_store);
  }
  if (channelsConfig.from_app) {
    total += amountOf(day.actualSalesAppOnline ?? day.actual_sales_app_online);
  }
  if (channelsConfig.online) {
    total += amountOf(day.actualSalesOnline ?? day.actual_sales_online);
  }
  (providers || []).forEach((provider) => {
    const name = provider?.provider_name || provider?.name || '';
    const providerKey = `actualSales${String(name).replace(/\s+/g, '')}`;
    total += amountOf(day[providerKey]);
  });
  const thirdParty = day.third_party_sales || day.thirdPartySales;
  if (thirdParty && typeof thirdParty === 'object') {
    Object.values(thirdParty).forEach((value) => {
      total += amountOf(value);
    });
  }
  total += posUnallocatedAmount(day, options);
  return total;
}

export function storedPosUnallocatedAmount(day) {
  return posUnallocatedAmount(day, { fallbackToNet: false });
}

export function posUnallocatedAmount(day, options = {}) {
  if (!day) return 0;
  const stored = amountOf(
    day.actualSalesPosUnallocated ?? day.actual_sales_pos_unallocated
  );
  if (Math.abs(stored) > 0.009) return stored;
  if (options.fallbackToNet === false) return stored;
  if (basisOf(day) !== 'net_only') return stored;
  const channelOnly =
    amountOf(day.actualSalesInStore ?? day.actual_sales_in_store)
    + amountOf(day.actualSalesAppOnline ?? day.actual_sales_app_online)
    + amountOf(day.actualSalesOnline ?? day.actual_sales_online);
  if (Math.abs(channelOnly) > 0.009) return stored;
  return amountOf(day.netSalesActual ?? day.net_sales_actual ?? day.reported_sales);
}

export function weekHasPosUnallocated(days) {
  return (days || []).some((day) => (
    Math.abs(posUnallocatedAmount(day)) > 0.009 || basisOf(day) === 'net_only'
  ));
}

export function shouldShowPosSales(days, posProvider) {
  return posProvider === 'genius' || posProvider === 'toast' || weekHasPosUnallocated(days);
}

export function closeOutDayNetSales(day, channelsConfig = {}, providers = [], options = {}) {
  // Net Sales is always the sum of applicable columns, including POS unallocated.
  return channelSalesTotal(day, channelsConfig, providers, options);
}

export function closeOutDaySalesAmount(sales) {
  const reported = reportedSalesAmount(sales);
  if (reported !== null) return reported;
  const pos = posUnallocatedAmount(sales);
  if (Math.abs(pos) > 0.009 || basisOf(sales) === 'net_only') {
    return channelSalesTotal(
      sales,
      { in_store: true, from_app: true, online: true },
      []
    );
  }
  const net = parseFloat(sales?.netSalesActual ?? sales?.net_sales_actual);
  return Number.isFinite(net) ? net : 0;
}

export function reportedSalesAmount(sales) {
  if (!sales || isSalesReview(sales)) return null;
  if (sales.reported_sales === null) return null;
  const raw = sales.reported_sales != null ? sales.reported_sales : sales.net_sales_actual;
  if (raw === null || raw === undefined || raw === '') return null;
  const amount = parseFloat(raw);
  return Number.isFinite(amount) ? amount : null;
}

function moneyLabel(value) {
  const amount = parseFloat(value);
  if (!Number.isFinite(amount) || Math.abs(amount) < 0.005) return null;
  return `$${amount.toFixed(2)}`;
}

/**
 * Per-day Square / Close Day breakdown for Net Sales hover.
 * Returns labels like "Tax $12.34" only when the amount is present.
 */
export function daySalesBreakdownParts(day) {
  if (!day) return [];
  const parts = [];
  const tax = moneyLabel(day.salesTax ?? day.sales_tax);
  const tips = moneyLabel(day.tips);
  const service = moneyLabel(day.serviceCharges ?? day.service_charges);
  const discounts = moneyLabel(day.discounts);
  const refunds = moneyLabel(day.refunds);
  if (tax) parts.push(`Tax ${tax}`);
  if (tips) parts.push(`Tips ${tips}`);
  if (service) parts.push(`Service ${service}`);
  if (discounts) parts.push(`Discounts ${discounts}`);
  if (refunds) parts.push(`Refunds ${refunds}`);
  return parts;
}

export function salesBasisNote(days) {
  const rows = (days || []).filter(Boolean);
  if (rows.some((day) => isSalesReview(day))) {
    return {
      tone: 'text-red-600',
      text: 'Sales need review. Labor and food percentages are withheld until the day is verified.',
    };
  }
  if (rows.some((day) => basisOf(day) === 'estimated_legacy')) {
    return {
      tone: 'text-amber-700',
      text: 'Estimated from a monthly total split across open days. Not verified daily sales and not historical gross sales.',
    };
  }
  if (rows.some((day) => basisOf(day) === 'gross_legacy')) {
    return {
      tone: 'text-red-600',
      text: 'Gross sales — includes tips and other service charges. Not verified net sales.',
    };
  }
  const unclassifiedWithSales = rows.some((day) => !basisOf(day) && dayHasChannelSales(day));
  const verified = rows.some((day) => (
    basisOf(day) === 'net' || basisOf(day) === 'manual' || basisOf(day) === 'net_only'
  ));
  if (unclassifiedWithSales || !verified) {
    return {
      tone: 'text-red-600',
      text: 'Gross Sales - Includes Tips & Other Service Charges',
    };
  }
  const note = {
    tone: 'text-green-700',
    text: 'Net sales exclude tax, tips, and service charges',
  };
  if (rows.some((day) => day.manualOverride || day.manual_override)) {
    note.text += '. Manually overridden';
  }
  return note;
}
