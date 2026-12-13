/**
 * Pure helpers for expense page initialization / franchise merge.
 * Keeps OperatingExpenses race-safe without changing business rules.
 */

export const FRANCHISE_ROYALTY_LABEL = 'Royalty';
export const FRANCHISE_BRAND_LABEL = 'Brand/Ad Fund';
export const FRANCHISE_CATEGORY = 'Royalty + Ad Fund';
export const LABOR_CATEGORY = 'Labor';
export const LABOR_CATEGORY_DISPLAY = 'Payroll Taxes & Owner Compensation';

const lower = (s) => String(s || '').toLowerCase();

export const isRoyaltyField = (field) => lower(field?.label || field?.name).includes('royalty');

export const isBrandAdFundField = (field) => {
  const label = lower(field?.label || field?.name);
  return label.includes('brand') || label.includes('ad fund') || label.includes('fund');
};

export const isLaborExpenseCategory = (category) => {
  const value = lower(category).trim();
  return (
    value === lower(LABOR_CATEGORY) ||
    value === lower(LABOR_CATEGORY_DISPLAY)
  );
};

export const displayExpenseCategory = (category) => {
  if (isLaborExpenseCategory(category)) return LABOR_CATEGORY_DISPLAY;
  return category || 'Other';
};

/** Stable key for matching saved rows to DEFAULT_EXPENSES. */
export const expenseIdentityKey = (category, name) => {
  const rawName = lower(name).trim();
  const normalizedName =
    rawName === 'supplies' && lower(category).includes('janitor')
      ? 'janitorial supplies'
      : rawName === 'advertising & marketing'
        ? 'advertising and marketing'
        : rawName;
  return `${lower(category).trim()}::${normalizedName}`;
};

export const expenseNameKey = (name) => {
  const rawName = lower(name).trim();
  if (rawName === 'advertising & marketing') return 'advertising and marketing';
  if (rawName === 'supplies') return 'supplies';
  return rawName;
};

/**
 * Build name → default category lookup so old rows with blank/Other category
 * can recover Rent / Labor / Payroll & Acct / etc.
 */
export const buildDefaultExpenseCategoryByName = (defaultExpenses = []) => {
  const map = new Map();
  (defaultExpenses || []).forEach((expense) => {
    const name = expenseNameKey(expense?.name);
    const category = String(expense?.category || '').trim();
    if (!name || !category) return;
    if (!map.has(name)) map.set(name, category);
  });
  return map;
};

/**
 * Prefer an explicit non-Other category; otherwise infer from known default names.
 */
export const resolveExpenseCategory = (field, categoryByName) => {
  const current = String(field?.category || '').trim();
  if (current && lower(current) !== 'other') return current;

  const name = expenseNameKey(field?.label || field?.name);
  if (!name) return current || 'Other';

  // Janitorial "Supplies" is ambiguous with category Supplies.
  if (name === 'supplies' && lower(current).includes('janitor')) {
    return current;
  }

  const inferred = categoryByName?.get?.(name);
  return inferred || current || 'Other';
};

/**
 * Append any DEFAULT_EXPENSES rows that are missing from a saved list.
 * Does not overwrite existing amounts. New rows default to inactive.
 */
export const mergeMissingDefaultExpenseFields = (
  currentFields,
  defaultExpenses,
  createField
) => {
  const current = Array.isArray(currentFields) ? currentFields : [];
  if (typeof createField !== 'function') return current;

  const existingKeys = new Set(
    current.map((field) =>
      expenseIdentityKey(field?.category, field?.label || field?.name)
    )
  );
  const existingNames = new Set(
    current.map((field) => expenseNameKey(field?.label || field?.name)).filter(Boolean)
  );

  const missing = (defaultExpenses || []).filter((expense) => {
    const key = expenseIdentityKey(expense?.category, expense?.name);
    if (existingKeys.has(key)) return false;
    // If the same line item already exists under Other/blank category, don't duplicate.
    const name = expenseNameKey(expense?.name);
    if (name && existingNames.has(name)) return false;
    return true;
  });

  if (missing.length === 0) return current;

  const next = [...current];
  missing.forEach((expense, index) => {
    next.push(
      createField(expense, current.length + index)
    );
  });
  return next;
};

/**
 * True when defaults should be (re)seeded into an empty list.
 * If the list was cleared after init (location reset race), showDefaultExpenses
 * still allows reload; !hasInitialized covers first mount.
 */
export const shouldSeedDefaultExpenses = ({
  suppressDefaultInit = false,
  currentLength = 0,
  showDefaultExpenses = false,
  hasInitialized = false,
} = {}) => {
  if (suppressDefaultInit) return false;
  if (currentLength > 0) return false;
  return showDefaultExpenses || !hasInitialized;
};

/**
 * Franchise extras must never replace a full list.
 * Skip when uninitialized or when the list is empty (wait for defaults / saved rows).
 */
export const shouldApplyFranchiseExpenses = ({
  isFranchise = false,
  hasInitialized = false,
  currentLength = 0,
} = {}) => {
  if (!isFranchise || !hasInitialized) return false;
  if (currentLength === 0) return false;
  return true;
};

/**
 * Append missing Royalty / Brand/Ad Fund rows. Does not remove or rewrite others.
 * Returns the same array reference when nothing changes.
 */
export const mergeFranchiseExpenseFields = (currentFields, createField) => {
  const current = Array.isArray(currentFields) ? currentFields : [];
  if (current.length === 0) return current;

  const hasRoyalty = current.some(isRoyaltyField);
  const hasBrand = current.some(isBrandAdFundField);
  if (hasRoyalty && hasBrand) return current;

  const next = [...current];
  if (!hasRoyalty && typeof createField === 'function') {
    next.push(
      createField({
        label: FRANCHISE_ROYALTY_LABEL,
        category: FRANCHISE_CATEGORY,
        is_value_type: false,
      })
    );
  }
  if (!hasBrand && typeof createField === 'function') {
    next.push(
      createField({
        label: FRANCHISE_BRAND_LABEL,
        category: FRANCHISE_CATEGORY,
        is_value_type: false,
      })
    );
  }
  return next;
};

/**
 * After an external clear (parent location reset), drop the initialized flag
 * so defaults can seed again. Only when first-visit defaults are expected —
 * do not reset while waiting to apply saved expense rows.
 */
export const shouldResetInitializedOnEmptyList = ({
  hasInitialized = false,
  currentLength = 0,
  showDefaultExpenses = false,
} = {}) => hasInitialized && currentLength === 0 && showDefaultExpenses;
