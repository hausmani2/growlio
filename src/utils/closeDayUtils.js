export const parseAmount = (value) => {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number'
    ? value
    : Number(String(value).replace(/[$,%\s,]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export const formatMoney = (value, digits = 2) => {
  const n = parseAmount(value);
  return `$${n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
};

export const formatHours = (value) => `${parseAmount(value).toFixed(1)} hrs`;

export const roundToCents = (value) => Math.round(parseAmount(value) * 100) / 100;

export const isRestaurantOpen = (value) => {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === '0' || value === false || value === 'false') return false;
  if (value == null || value === '') return true;
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return Number(value) !== 0;
};

export const isDayClosedForReview = (entry) => {
  const sales = entry?.['Sales Performance'] || entry || {};
  return Boolean(sales.day_closed);
};

export const providerFieldName = (provider) => {
  const name = (provider?.provider_name || provider?.name || '').toString().trim();
  return `actual_sales_${name.toLowerCase().replace(/\s+/g, '_')}`;
};

export const dayHasEnteredActuals = (entry) => {
  if (!entry) return false;
  const sales = entry['Sales Performance'] || {};
  const labor = entry['Labor Performance'] || {};
  const cogs = entry['COGS Performance'] || {};
  const tps = sales.third_party_sales && typeof sales.third_party_sales === 'object'
    ? Object.values(sales.third_party_sales).reduce((sum, value) => sum + parseAmount(value), 0)
    : 0;
  return (
    parseAmount(sales.net_sales_actual) > 0 ||
    parseAmount(sales.reported_sales) > 0 ||
    parseAmount(sales.actual_sales_in_store) > 0 ||
    parseAmount(sales.actual_sales_app_online) > 0 ||
    parseAmount(sales.actual_sales_online) > 0 ||
    parseAmount(sales.actual_sales_pos_unallocated) > 0 ||
    parseAmount(sales.daily_tickets) > 0 ||
    parseAmount(labor.labor_hours_actual) > 0 ||
    parseAmount(labor.actual_labor_dollars) > 0 ||
    parseAmount(cogs.cogs_actual) > 0 ||
    tps > 0
  );
};

export const countEnteredDays = (dailyEntries = []) =>
  dailyEntries.filter((entry) => dayHasEnteredActuals(entry) || isDayClosedForReview(entry)).length;

export const countReviewedDays = (dailyEntries = []) =>
  dailyEntries.filter((entry) => isDayClosedForReview(entry)).length;

export const getSalesChannelsConfig = (completeOnboardingData) => {
  const data = completeOnboardingData?.['Sales Channels']?.data;
  if (!data) {
    return { in_store: true, online: false, from_app: false };
  }
  return {
    in_store: data.in_store !== undefined ? data.in_store : true,
    online: Boolean(data.online),
    from_app: Boolean(data.from_app),
  };
};

export const getOnboardingProviders = (completeOnboardingData) => {
  if (!completeOnboardingData) return [];
  const thirdPartyStep = completeOnboardingData['Third Party'];
  const thirdPartyProviders = Array.isArray(thirdPartyStep?.data?.providers)
    ? thirdPartyStep.data.providers
    : [];
  const isThirdPartyEnabled =
    thirdPartyStep?.data?.third_party === true || thirdPartyProviders.length > 0;
  const legacyProviders = Array.isArray(completeOnboardingData['Sales Channels']?.data?.providers)
    ? completeOnboardingData['Sales Channels'].data.providers
    : [];
  const merged = isThirdPartyEnabled ? [...thirdPartyProviders, ...legacyProviders] : legacyProviders;
  const map = new Map();
  merged.forEach((provider) => {
    const name = (provider?.provider_name || provider?.name || '').toString().trim();
    if (!name) return;
    map.set(name.toLowerCase(), { ...provider, provider_name: name });
  });
  const reserved = new Set([
    'in store', 'instore', 'app/online', 'app online', 'apponline', 'online', 'from app', 'from_app',
  ]);
  return Array.from(map.values()).filter((provider) => {
    const n = (provider?.provider_name || '').toString().trim().toLowerCase();
    return n && !reserved.has(n);
  });
};

export const readThirdPartyAmount = (salesPerformance, provider) => {
  const name = provider?.provider_name || provider?.name || '';
  const field = providerFieldName(provider);
  const tps = salesPerformance?.third_party_sales;
  const fromTps = tps && typeof tps === 'object'
    ? tps[field] ?? tps[name] ?? tps[name.toLowerCase()]
    : undefined;
  return parseAmount(fromTps ?? salesPerformance?.[field]);
};

export const sumOpenDayValues = (days, readValue) =>
  (days || []).reduce((sum, day) => {
    if (!day?.open) return sum;
    return sum + parseAmount(readValue(day));
  }, 0);

export const budgetUsedPercent = (actual, budget) => {
  const a = parseAmount(actual);
  const b = parseAmount(budget);
  if (!(b > 0)) return 0;
  return (a / b) * 100;
};

export const formatUsedPercent = (actual, budget) =>
  `${budgetUsedPercent(actual, budget).toFixed(1)}%`;
