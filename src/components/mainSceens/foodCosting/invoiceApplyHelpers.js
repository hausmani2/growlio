/** Helpers for invoice review purchase qty / unit cost / similar-ingredient matching. */

export const PURCHASE_UNIT_OPTIONS = [
  { value: 'lb', label: 'lb' },
  { value: 'oz', label: 'oz' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'gal', label: 'gal' },
  { value: 'fl oz', label: 'fl oz' },
  { value: 'dozen', label: 'dozen' },
  { value: 'case', label: 'case' },
  { value: 'each', label: 'each' },
];

const WEIGHT_TO_OZ = {
  oz: 1,
  ounce: 1,
  ounces: 1,
  lb: 16,
  lbs: 16,
  pound: 16,
  pounds: 16,
  g: 0.03527396,
  gram: 0.03527396,
  grams: 0.03527396,
  kg: 35.27396,
  kilogram: 35.27396,
  kilograms: 35.27396,
};

const VOLUME_TO_ML = {
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  gal: 3785.41,
  gallon: 3785.41,
  gallons: 3785.41,
  'fl oz': 29.5735,
  floz: 29.5735,
  oz: 29.5735,
  ounce: 29.5735,
  ounces: 29.5735,
};

const EACH_UNITS = new Set([
  'each',
  'ea',
  'unit',
  'units',
  'pc',
  'pcs',
  'piece',
  'pieces',
  'case',
  'cases',
  'ct',
  'count',
]);

const DOZEN_UNITS = new Set(['dozen', 'doz', 'dz']);

const normalizeUnit = (unit) =>
  String(unit || '')
    .trim()
    .toLowerCase()
    .replace(/\./g, '');

export const parsePackSizeLabel = (label) => {
  const text = String(label || '').trim().toLowerCase();
  if (!text) return { qty: null, unit: null };
  let m = text.match(/(\d+(?:\.\d+)?)\s*[x/]\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)/);
  if (m) {
    return { qty: Number(m[1]) * Number(m[2]), unit: m[3] };
  }
  m = text.match(/(\d+(?:\.\d+)?)\s*([a-zA-Z]+)/);
  if (m) {
    return { qty: Number(m[1]), unit: m[2] };
  }
  return { qty: null, unit: null };
};

export const suggestedRecipeUnit = (contentsUnit) => {
  const raw = normalizeUnit(contentsUnit);
  if (WEIGHT_TO_OZ[raw] != null) {
    if (['g', 'gram', 'grams', 'kg', 'kilogram', 'kilograms'].includes(raw)) return 'g';
    return 'oz';
  }
  if (VOLUME_TO_ML[raw] != null) return 'mL';
  if (DOZEN_UNITS.has(raw) || EACH_UNITS.has(raw)) return 'each';
  return 'oz';
};

const convertUnits = (qty, fromUnit, toUnit) => {
  const amount = Number(qty);
  if (!(amount > 0)) return null;
  let src = normalizeUnit(fromUnit);
  let dst = normalizeUnit(toUnit);
  if (!src || !dst) return null;
  if (DOZEN_UNITS.has(src)) {
    src = 'each';
    // amount is dozens → each
    const asEach = amount * 12;
    if (DOZEN_UNITS.has(dst)) return amount;
    if (EACH_UNITS.has(dst) || dst === 'each') return asEach;
    return null;
  }
  if (DOZEN_UNITS.has(dst)) {
    if (EACH_UNITS.has(src) || src === 'each') return amount / 12;
    return null;
  }
  if (src === dst) return amount;
  if (WEIGHT_TO_OZ[src] != null && WEIGHT_TO_OZ[dst] != null) {
    return (amount * WEIGHT_TO_OZ[src]) / WEIGHT_TO_OZ[dst];
  }
  if (VOLUME_TO_ML[src] != null && VOLUME_TO_ML[dst] != null) {
    return (amount * VOLUME_TO_ML[src]) / VOLUME_TO_ML[dst];
  }
  if (
    (EACH_UNITS.has(src) || src === 'each') &&
    (EACH_UNITS.has(dst) || dst === 'each')
  ) {
    return amount;
  }
  return null;
};

/** Total purchase qty + unit for a review line. */
export const linePurchaseBasis = (line) => {
  const totalQty = Number(line?.actual_weight);
  const totalUnit = String(line?.actual_weight_unit || '').trim();
  if (totalQty > 0 && totalUnit) {
    return { qty: totalQty, unit: totalUnit, source: 'total' };
  }
  const parsed = parsePackSizeLabel(line?.pack_size_label);
  if (parsed.qty > 0 && parsed.unit) {
    return { qty: parsed.qty, unit: parsed.unit, source: 'pack' };
  }
  return { qty: null, unit: null, source: null };
};

/**
 * Invoice-derived unit cost for a line.
 * Returns { unitCost, unitLabel, totalQty, purchaseUnit } or null.
 */
export const computeInvoiceLineUnitCost = (line, matchedIngredient) => {
  const total = Number(line?.total_cost);
  if (!(total >= 0) || Number.isNaN(total)) return null;
  const basis = linePurchaseBasis(line);
  if (!(basis.qty > 0) || !basis.unit) return null;

  const target =
    matchedIngredient?.standardized_unit || suggestedRecipeUnit(basis.unit);
  const purchased = convertUnits(basis.qty, basis.unit, target);
  if (purchased > 0) {
    return {
      unitCost: total / purchased,
      unitLabel: target,
      totalQty: basis.qty,
      purchaseUnit: basis.unit,
    };
  }
  // e.g. buying kg of an ingredient stored as "each" — still show $/the unit they entered
  return {
    unitCost: total / basis.qty,
    unitLabel: basis.unit,
    totalQty: basis.qty,
    purchaseUnit: basis.unit,
  };
};

const levenshtein = (a, b) => {
  const s = String(a || '');
  const t = String(b || '');
  const m = s.length;
  const n = t.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
};

const tokenScore = (query, name) => {
  const qTokens = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const nTokens = String(name || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!qTokens.length || !nTokens.length) return 0;
  const scores = qTokens.map((qt) =>
    Math.max(
      ...nTokens.map((nt) => {
        if (nt === qt) return 1;
        if (nt.startsWith(qt) || qt.startsWith(nt)) return 0.85;
        const dist = levenshtein(qt, nt);
        return 1 - dist / Math.max(qt.length, nt.length, 1);
      })
    )
  );
  return scores.reduce((sum, value) => sum + value, 0) / scores.length;
};

export const similarIngredients = (query, ingredients, category) => {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  return ingredients
    .map((item) => {
      const name = String(item.name || '').toLowerCase();
      if (!name) return { item, score: 0 };
      let score = 0;
      if (name === q) score = 1;
      else if (name.startsWith(q) || name.includes(q)) score = 0.92;
      else if (q.includes(name) && name.length >= 3) score = 0.86;
      else {
        const dist = levenshtein(q, name);
        const full = 1 - dist / (Math.max(q.length, name.length) || 1);
        score = Math.max(full, tokenScore(q, name));
      }
      if (category && String(item.category || '') === category) score += 0.05;
      return { item, score };
    })
    .filter((row) => row.score >= 0.45)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((row) => row.item);
};

export const formatMoney = (value, digits = 2) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toFixed(digits)}`;
};

export const formatUnitCost = (value, unitLabel) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toFixed(4)}${unitLabel ? `/${unitLabel}` : ''}`;
};

export const invoiceLineKind = (line) => {
  const classification =
    line?.item_classification || (line?.is_non_food ? 'non_food' : 'ingredient');
  if (classification === 'non_food' || (line?.is_non_food && classification !== 'packaging')) {
    return 'non_food';
  }
  const matchedId = line?.ingredient_id || line?.ingredient;
  return matchedId ? 'matched' : 'unmatched';
};

export const invoiceReviewGroups = (lines = []) => {
  const food = lines.filter((line) => invoiceLineKind(line) !== 'non_food');
  const matched = food.filter((line) => invoiceLineKind(line) === 'matched');
  const unmatched = food.filter((line) => invoiceLineKind(line) === 'unmatched');
  return {
    total: food.length,
    matched,
    unmatched,
    matchedCount: matched.length,
    unmatchedCount: unmatched.length,
  };
};
