import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Input, Modal, Switch, InputNumber, Select, Tooltip, message } from "antd";
import { PlusOutlined, DeleteOutlined, InfoCircleOutlined, SaveOutlined } from "@ant-design/icons";
import MonthlyWeeklyToggle from "../../../../buttons/MonthlyWeeklyToggle";
import { DEFAULT_EXPENSES, EXPENSE_CATEGORIES, calculateMonthlyCost, calculateWeeklyCost } from "../../../../../utils/simulationUtils";
import { SETUP_LATER_TOOLTIP } from "../../../../../utils/onboardingUtils";
import { sanitizeDecimalInput } from "../../../../../utils/formatUtils";
import {
  shouldSeedDefaultExpenses,
  shouldApplyFranchiseExpenses,
  shouldResetInitializedOnEmptyList,
  mergeFranchiseExpenseFields,
} from "../../../../../utils/expenseInitUtils";

// Removed COST_TYPES - no longer using fixed/variable distinction

const getBlueSwitchStyle = (_checked, disabled) => {
  if (disabled) return undefined;
  return {
    // Force blue track in BOTH states (per UX request)
    backgroundColor: '#1677ff',
  };
};

const clampStrAmount = (v) => {
  if (v === "") return "";
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return "0";
  return String(v);
};

const ADVERTISING_MARKETING_NAMES = new Set([
  "advertising and marketing",
  "advertising & marketing"
]);
const ADVERTISING_PROMOTION_CATEGORY = "Advertising and Promotion";
const ADVERTISING_MARKETING_NAME = "Advertising and Marketing";

const isAdvertisingMarketingExpense = (expense) => (
  ADVERTISING_MARKETING_NAMES.has(String(expense?.name || expense?.label || "").trim().toLowerCase())
);

const getExpenseFieldKey = (field) => (
  `${String(field?.category || "").trim().toLowerCase()}::${
    isAdvertisingMarketingExpense(field)
      ? ADVERTISING_MARKETING_NAME.toLowerCase()
      : String(field?.label || field?.name || "").trim().toLowerCase()
  }`
);

const getDefaultExpenseKey = (expense) => (
  `${String(expense?.category || "").trim().toLowerCase()}::${
    isAdvertisingMarketingExpense(expense)
      ? ADVERTISING_MARKETING_NAME.toLowerCase()
      : String(expense?.name || "").trim().toLowerCase()
  }`
);

const getRequiredDefaultExpenses = () => (
  DEFAULT_EXPENSES.filter(isAdvertisingMarketingExpense)
);

const normalizeRequiredExpenseField = (field) => {
  if (!isAdvertisingMarketingExpense(field)) return field;

  return {
    ...field,
    label: ADVERTISING_MARKETING_NAME,
    category: ADVERTISING_PROMOTION_CATEGORY,
    is_value_type: true,
    value: "500",
    expense_type: "monthly",
  };
};

const isJanitorialSuppliesExpense = (expense) => {
  const category = String(expense?.category || "").trim().toLowerCase();
  const name = String(expense?.name || expense?.label || "").trim().toLowerCase();
  return (
    (category === "janitoral expenses" || category === "janitorial expenses") &&
    name === "supplies"
  );
};

const normalizeJanitorialSuppliesLabel = (label, category) => {
  if (
    isJanitorialSuppliesExpense({ name: label, label, category })
  ) {
    return "Janitorial Supplies";
  }
  return label;
};

const convertDefaultExpenseToField = (expense, index = 0) => ({
  id: Date.now() + index + Math.random(),
  label: normalizeJanitorialSuppliesLabel(expense.name, expense.category),
  value: expense.amount ? expense.amount.toString() : "0",
  key: `dynamic_expense_${Date.now()}_${index}_${Math.random()}`,
  expense_type: expense.fixed_expense_type === 'MONTHLY' ? 'monthly' : 'weekly',
  // First-visit defaults start off; user turns on what applies, or uses Setup later.
  is_active: false,
  is_value_type: expense.is_value_type !== undefined ? expense.is_value_type : true,
  category: expense.category || 'Other',
});

/**
 * Convert DEFAULT_EXPENSES format to dynamicFixedFields format
 */
const convertDefaultExpensesToFields = (defaultExpenses) => {
  return defaultExpenses.map(convertDefaultExpenseToField);
};

/**
 * Single list to manage BOTH fixed + variable costs (as requested).
 * Internally it still updates `dynamicFixedFields` and `dynamicVariableFields`
 * so existing totals + API mapping keep working.
 */
const OperatingExpenses = ({
  data,
  updateData,
  locationId = null,
  suppressDefaultInit = false,
  showDefaultExpenses = false,
  errors = {},
  isFranchise = false,
  onInlineSave,
  loading = false,
  isAutoSaving = false,
  autosaveStatus = "idle",
  lastSavedExpenseRows = {},
  showSetupLater = false,
  onSetupLater,
}) => {
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isDeleteConfirmVisible, setIsDeleteConfirmVisible] = useState(false);
  const [expensePendingDelete, setExpensePendingDelete] = useState(null);
  const [hasInitialized, setHasInitialized] = useState(false);

  useEffect(() => {
    setHasInitialized(false);
  }, [locationId]);
  const [modalForm, setModalForm] = useState({
    category: "",
    name: "",
    is_value_type: true, // true = value ($), false = percentage (%)
    fixed_expense_type: "MONTHLY",
    amount: 0,
  });

  const normalizeExpenseAmount = useCallback((amount, isValueType) => {
    const raw = Number(amount ?? 0);
    const safe = Number.isFinite(raw) ? raw : 0;
    if (isValueType) return Math.max(0, safe);
    return Math.min(100, Math.max(0, safe));
  }, []);

  // Parent location reset can clear rows after this child marked initialized.
  // Re-sync so defaults can seed again instead of leaving an empty/franchise-only list.
  useEffect(() => {
    const currentLength = Array.isArray(data.dynamicFixedFields)
      ? data.dynamicFixedFields.length
      : 0;
    if (
      shouldResetInitializedOnEmptyList({
        hasInitialized,
        currentLength,
        showDefaultExpenses,
      })
    ) {
      setHasInitialized(false);
    }
  }, [data.dynamicFixedFields, hasInitialized, showDefaultExpenses]);

  // Initialize with default expenses if no data exists - do this immediately on mount
  useEffect(() => {
    const current = Array.isArray(data.dynamicFixedFields) ? data.dynamicFixedFields : [];

    // Expense: false on restaurants-onboarding → user has not saved; show all defaults
    if (
      shouldSeedDefaultExpenses({
        suppressDefaultInit,
        currentLength: current.length,
        showDefaultExpenses,
        hasInitialized,
      })
    ) {
      const defaultFields = convertDefaultExpensesToFields(DEFAULT_EXPENSES);
      updateData("dynamicFixedFields", defaultFields);
      setHasInitialized(true);
      return;
    }

    if (suppressDefaultInit || hasInitialized) return;
    
    // If we have existing data, ensure all fields have required properties
    let fieldsWithDefaults = current.map(field => {
      const normalizedField = normalizeRequiredExpenseField(field);
      return {
        ...normalizedField,
        is_active: normalizedField.is_active !== undefined ? normalizedField.is_active : true,
        is_value_type: normalizedField.is_value_type !== undefined ? normalizedField.is_value_type : true,
        category: normalizedField.category || "Other"
      };
    });

    const existingKeys = new Set(fieldsWithDefaults.map(getExpenseFieldKey));
    const missingRequiredDefaults = getRequiredDefaultExpenses()
      .filter((expense) => !existingKeys.has(getDefaultExpenseKey(expense)))
      .map((expense, index) => convertDefaultExpenseToField(expense, fieldsWithDefaults.length + index));

    if (missingRequiredDefaults.length > 0) {
      fieldsWithDefaults = [...fieldsWithDefaults, ...missingRequiredDefaults];
    }
    
    // Check if any fields need updating
    const needsUpdate = fieldsWithDefaults.length !== current.length || fieldsWithDefaults.some((field, index) => {
      const original = current[index];
      if (!original) return true;
      return (
        field.is_active !== (original.is_active !== undefined ? original.is_active : true) ||
        field.is_value_type !== (original.is_value_type !== undefined ? original.is_value_type : true) ||
        field.category !== (original.category || "Other") ||
        field.value !== original.value ||
        field.expense_type !== original.expense_type
      );
    });
    
    if (needsUpdate) {
      updateData("dynamicFixedFields", fieldsWithDefaults);
    }
    
    setHasInitialized(true);
  }, [data.dynamicFixedFields, updateData, hasInitialized, suppressDefaultInit, showDefaultExpenses]);

  // Franchise: append royalty & brand to the existing list — never replace an empty list.
  useEffect(() => {
    const current = Array.isArray(data.dynamicFixedFields) ? data.dynamicFixedFields : [];
    if (
      !shouldApplyFranchiseExpenses({
        isFranchise,
        hasInitialized,
        currentLength: current.length,
      })
    ) {
      return;
    }

    const next = mergeFranchiseExpenseFields(current, ({ label, category, is_value_type }) => ({
      id: Date.now() + Math.random(),
      label,
      value: "",
      key: `dynamic_expense_${label.replace(/\W+/g, "_").toLowerCase()}_${Date.now()}_${Math.random()}`,
      expense_type: "monthly",
      is_active: false,
      is_value_type,
      category,
    }));

    if (next !== current) {
      updateData("dynamicFixedFields", next);
    }
  }, [isFranchise, data.dynamicFixedFields, updateData, hasInitialized]);

  // Convert fields to expense format and group by category
  const expensesByCategory = useMemo(() => {
    // Combine all expenses into a single list
    const fixedFields = Array.isArray(data.dynamicFixedFields) ? data.dynamicFixedFields : [];
    const variableFields = Array.isArray(data.dynamicVariableFields) ? data.dynamicVariableFields : [];
    
    const allExpenses = [
      ...fixedFields,
      ...variableFields
    ].filter(f => f && f.id) // Filter out any invalid entries
    .map((f) => {
      const expenseType = f.expense_type || f.fixed_expense_type || f.variable_expense_type || "monthly";
      const category = f.category || "Other";
      return {
        id: f.id,
        name: normalizeJanitorialSuppliesLabel(f.label || '', category),
        // Keep raw string so mid-entry decimals like "12." are not coerced away.
        amount: f.value === null || f.value === undefined ? '' : String(f.value),
        fixed_expense_type: expenseType.toUpperCase() === "MONTHLY" ? "MONTHLY" : "WEEKLY",
        is_active: f.is_active !== undefined ? f.is_active : true,
        is_value_type: f.is_value_type !== undefined ? f.is_value_type : true, // Default to value type
        category,
        __originalField: f, // Keep reference to original field for updates
      };
    });

    // Group by category
    const grouped = {};
    allExpenses.forEach(expense => {
      if (!grouped[expense.category]) {
        grouped[expense.category] = [];
      }
      grouped[expense.category].push(expense);
    });
    return grouped;
  }, [data.dynamicFixedFields, data.dynamicVariableFields]);

  const categoryOptions = useMemo(() => {
    const fromDefaults = DEFAULT_EXPENSES.map((e) => e?.category).filter(Boolean);
    const merged = [...new Set([...(EXPENSE_CATEGORIES || []), ...fromDefaults, "Other"])];
    return merged.sort((a, b) => String(a).localeCompare(String(b)));
  }, []);

  const showModal = () => {
    setModalForm({
      category: "",
      name: "",
      is_value_type: true,
      fixed_expense_type: "MONTHLY",
      amount: 0,
    });
    setIsModalVisible(true);
  };
  const handleCancel = () => {
    setIsModalVisible(false);
    setModalForm({
      category: "",
      name: "",
      is_value_type: true,
      fixed_expense_type: "MONTHLY",
      amount: 0,
    });
  };

  const handleOk = () => {
    const category = String(modalForm.category || "").trim();
    const name = String(modalForm.name || "").trim();
    if (!category) {
      message.warning("Please select an expense category.");
      return;
    }
    if (!name || name.length < 2) {
      message.warning("Please enter an expense name (at least 2 characters).");
      return;
    }

    // Add to fixed fields (we'll treat all expenses the same way)
    const freq = modalForm.fixed_expense_type === "WEEKLY" ? "weekly" : "monthly";
    const normalizedAmount = normalizeExpenseAmount(modalForm.amount, !!modalForm.is_value_type);
    const newField = {
      id: Date.now() + Math.random(),
      label: name,
      value: String(normalizedAmount),
      key: `dynamic_expense_${Date.now()}_${Math.random()}`,
      expense_type: freq,
      is_active: true,
      is_value_type: !!modalForm.is_value_type,
      category: category || "Other",
    };
    updateData("dynamicFixedFields", [...(data.dynamicFixedFields || []), newField]);

    handleCancel();
  };

  const updateExpense = useCallback(
    (expense, field, value) => {
      const fixedFields = data.dynamicFixedFields || [];
      const variableFields = data.dynamicVariableFields || [];
      
      // Check if row exists in fixed fields
      const inFixed = fixedFields.some(f => f.id === expense.id);
      if (inFixed) {
        const next = fixedFields.map((f) => {
          if (f.id === expense.id) {
            if (field === 'amount') {
              // Store sanitized decimal string while typing; normalize on blur.
              return { ...f, value: value === '' ? '' : String(value) };
            } else if (field === 'name') {
              return { ...f, label: value };
            } else if (field === 'is_active') {
              return { ...f, is_active: value };
            } else if (field === 'is_value_type') {
              const normalized = normalizeExpenseAmount(f.value, !!value);
              return { ...f, is_value_type: value, value: normalized.toString() };
            } else if (field === 'fixed_expense_type') {
              const freq = value === 'MONTHLY' ? 'monthly' : 'weekly';
              return { ...f, expense_type: freq, fixed_expense_type: freq };
            }
          }
          return f;
        });
        updateData("dynamicFixedFields", next);
      } else {
        // Check if row exists in variable fields (for backward compatibility)
        const next = variableFields.map((f) => {
          if (f.id === expense.id) {
            if (field === 'amount') {
              return { ...f, value: value === '' ? '' : String(value) };
            } else if (field === 'name') {
              return { ...f, label: value };
            } else if (field === 'is_active') {
              return { ...f, is_active: value };
            } else if (field === 'is_value_type') {
              const normalized = normalizeExpenseAmount(f.value, !!value);
              return { ...f, is_value_type: value, value: normalized.toString() };
            } else if (field === 'fixed_expense_type') {
              const freq = value === 'MONTHLY' ? 'monthly' : 'weekly';
              return { ...f, expense_type: freq, variable_expense_type: freq };
            }
          }
          return f;
        });
        updateData("dynamicVariableFields", next);
      }
    },
    [data.dynamicFixedFields, data.dynamicVariableFields, updateData, normalizeExpenseAmount]
  );

  const toggleExpenseActive = useCallback(
    (expense) => {
      updateExpense(expense, 'is_active', !expense.is_active);
    },
    [updateExpense]
  );

  const toggleValueType = useCallback(
    (expense, checked) => {
      updateExpense(expense, 'is_value_type', checked);
    },
    [updateExpense]
  );

  const toggleExpenseType = useCallback(
    (expense) => {
      const newType = expense.fixed_expense_type === 'MONTHLY' ? 'WEEKLY' : 'MONTHLY';
      updateExpense(expense, 'fixed_expense_type', newType);
    },
    [updateExpense]
  );

  const deleteExpense = useCallback(
    (expense) => {
      const fixedFields = data.dynamicFixedFields || [];
      const variableFields = data.dynamicVariableFields || [];
      
      // Check if row exists in fixed fields
      const inFixed = fixedFields.some(f => f.id === expense.id);
      if (inFixed) {
        updateData(
          "dynamicFixedFields",
          fixedFields.filter((f) => f.id !== expense.id)
        );
      } else {
        // Check if row exists in variable fields (for backward compatibility)
        updateData(
          "dynamicVariableFields",
          variableFields.filter((f) => f.id !== expense.id)
        );
      }
    },
    [data.dynamicFixedFields, data.dynamicVariableFields, updateData]
  );

  const requestDeleteExpense = useCallback((expense) => {
    setExpensePendingDelete(expense);
    setIsDeleteConfirmVisible(true);
  }, []);

  const handleDeleteCancel = useCallback(() => {
    setIsDeleteConfirmVisible(false);
    setExpensePendingDelete(null);
  }, []);

  const handleDeleteConfirm = useCallback(() => {
    if (expensePendingDelete) {
      deleteExpense(expensePendingDelete);
    }
    setIsDeleteConfirmVisible(false);
    setExpensePendingDelete(null);
  }, [expensePendingDelete, deleteExpense]);

  const isExpenseDirty = useCallback((expense) => {
    const saved = lastSavedExpenseRows?.[String(expense?.id)];
    if (!saved) return true;

    const currentComparable = {
      label: String(expense?.name || "").trim(),
      value: Number(parseFloat(expense?.amount || 0).toFixed(2)),
      expense_type: String(expense?.fixed_expense_type || "MONTHLY").toLowerCase(),
      is_active: expense?.is_active !== undefined ? expense.is_active : true,
      is_value_type: expense?.is_value_type !== undefined ? expense.is_value_type : true,
      category: String(expense?.category || "Other").trim(),
    };

    return JSON.stringify(saved) !== JSON.stringify(currentComparable);
  }, [lastSavedExpenseRows]);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold text-orange-600">Expenses</h3>
          <p className="text-gray-600 text-sm">Non-negotiable. Always plan for them.</p>
          <p className="text-xs mt-1 text-gray-500" aria-live="polite">
            {isAutoSaving || autosaveStatus === "saving"
              ? "Saving changes…"
              : autosaveStatus === "saved"
                ? "All changes saved"
                : autosaveStatus === "error"
                  ? "Autosave failed — use Save to retry"
                  : "Changes save automatically"}
          </p>
        </div>
        <div className="flex items-center gap-4">
          {showSetupLater && typeof onSetupLater === "function" && (
            <Tooltip placement="top" title={SETUP_LATER_TOOLTIP}>
              <Button
                type="default"
                onClick={onSetupLater}
                disabled={loading}
                aria-label="Setup later"
                className="h-10 min-w-[140px] px-6 font-semibold text-sm rounded-lg !bg-gray-200 !text-gray-700 !border-orange-600 shadow-sm hover:!bg-gray-300 hover:!text-gray-800 hover:!border-orange-700"
              >
                Setup later
              </Button>
            </Tooltip>
          )}
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={showModal}
            className="h-10 bg-orange-600 border-orange-600 hover:!bg-orange-700 hover:!border-orange-700"
          >
            Add new expense
          </Button>
          <Tooltip
            placement="left"
            title="Don’t see an expense you need? Click “Add new expense” to create a custom one, choose its category, and enter it as $ or % (weekly or monthly)."
          >
            <button
              type="button"
              className="inline-flex items-center justify-center h-10 w-10 rounded-full border border-gray-200 bg-white text-gray-500 hover:text-gray-800 hover:border-gray-300 transition-colors"
              aria-label='Help: how to add a new expense'
            >
              <InfoCircleOutlined />
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="space-y-4">
        <label className="block text-sm font-semibold text-gray-700 mb-3">
          Operating Expenses <span className="text-red-500">*</span>
        </label>

        {/* Expenses by Category */}
        <div className="space-y-6">
          {Object.keys(expensesByCategory).length > 0 ? (
            (() => {
              // Prefer targeting the "Rent" row for guidance (matches onboarding screenshots).
              // Fall back to the first rendered expense row if Rent isn't present.
              const allExpenseRows = Object.values(expensesByCategory).flat();
              const hasRentRow = allExpenseRows.some((e) =>
                String(e?.name || '').trim().toLowerCase() === 'rent'
              );

              let hasMarkedFallbackFirstExpense = false;
              return Object.entries(expensesByCategory).map(([category, categoryExpenses]) => {
              const isLaborCategory =
                String(category || "").trim().toLowerCase() === "labor";
              const categoryTitle = isLaborCategory
                ? "Payroll Taxes & Owner Compensation"
                : category;
              return (
              <div key={category} className="bg-white border border-gray-200 rounded-lg p-4">
                <h3 className={`text-lg font-semibold text-gray-800 ${isLaborCategory ? "mb-2" : "mb-4"}`}>
                  {categoryTitle}
                </h3>
                {isLaborCategory ? (
                  <p className="mb-4 text-sm leading-6 text-gray-600">
                    Enter payroll taxes and owner compensation here. You&apos;ll enter employee wages,
                    salaries, and hourly rates in the Labor Information step later in this setup. Do
                    not enter staff pay in both sections.
                  </p>
                ) : null}
                <div className="space-y-3">
                  {categoryExpenses.map((expense) => {
                    const isRent = String(expense?.name || '').trim().toLowerCase() === 'rent';
                    const isFallbackFirst = !hasMarkedFallbackFirstExpense;
                    if (!hasMarkedFallbackFirstExpense) hasMarkedFallbackFirstExpense = true;

                    const isGuidanceTarget = hasRentRow ? isRent : isFallbackFirst;
                    return (
                      <ExpenseRow
                        key={expense.id}
                        expense={expense}
                        isFirstExpense={isGuidanceTarget}
                        isDirty={isExpenseDirty(expense)}
                        isSaving={loading || isAutoSaving}
                        autosaveStatus={autosaveStatus}
                        onToggleActive={() => toggleExpenseActive(expense)}
                        onToggleValueType={(checked) => toggleValueType(expense, checked)}
                        onToggleExpenseType={() => toggleExpenseType(expense)}
                        onUpdateAmount={(value) => updateExpense(expense, 'amount', value)}
                        onUpdateName={(value) => updateExpense(expense, 'name', value)}
                        onSave={onInlineSave}
                        onDelete={() => requestDeleteExpense(expense)}
                      />
                    );
                  })}
                </div>
              </div>
              );
              });
            })()
          ) : (
            <div className="text-center py-8 text-gray-500">
              <p>Loading expenses...</p>
            </div>
          )}

          <Button
            type="dashed"
            icon={<PlusOutlined />}
            onClick={showModal}
            className="h-11 text-sm"
          >
            Add new expense
          </Button>
        </div>

        {(errors.no_expenses || errors.no_fixed_costs || errors.no_variable_costs) && (
          <span className="text-red-500 text-xs mt-1">
            {errors.no_expenses || errors.no_fixed_costs || errors.no_variable_costs}
          </span>
        )}
      </div>

      <Modal
        title="Add New Expense"
        open={isModalVisible}
        onOk={handleOk}
        onCancel={handleCancel}
        okText="Add Expense"
        cancelText="Cancel"
        width={600}
      >
        <div className="space-y-4 py-2">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Category <span className="text-red-500">*</span>
            </label>
            <Select
              placeholder="Select Category"
              value={modalForm.category}
              onChange={(value) => setModalForm((prev) => ({ ...prev, category: value }))}
              className="w-full h-11"
              options={categoryOptions.map((cat) => ({ label: cat, value: cat }))}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Expense Name <span className="text-red-500">*</span>
            </label>
            <Input
              placeholder="Enter expense name"
              value={modalForm.name}
              onChange={(e) => setModalForm((prev) => ({ ...prev, name: e.target.value }))}
              className="h-11"
            />
          </div>

          <div className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg">
            <span className="text-sm font-medium text-gray-700">
              How is this expense calculated?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`text-sm ${!modalForm.is_value_type ? "font-semibold" : "text-gray-500"}`}>
                % of sales
              </span>
              <Switch
                checked={modalForm.is_value_type}
                onChange={(checked) =>
                  setModalForm((prev) => ({
                    ...prev,
                    is_value_type: checked,
                    amount: normalizeExpenseAmount(prev.amount, checked),
                  }))
                }
                style={getBlueSwitchStyle(!!modalForm.is_value_type, false)}
              />
              <span className={`text-sm ${modalForm.is_value_type ? "font-semibold" : "text-gray-500"}`}>
                Fixed $ amount
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
            <span className="text-sm font-medium text-gray-700">Frequency</span>
            <div className="flex items-center gap-2">
              <span className={`text-sm ${modalForm.fixed_expense_type === "WEEKLY" ? "font-semibold" : "text-gray-500"}`}>
                Weekly
              </span>
              <Switch
                checked={modalForm.fixed_expense_type === "MONTHLY"}
                onChange={(checked) =>
                  setModalForm((prev) => ({
                    ...prev,
                    fixed_expense_type: checked ? "MONTHLY" : "WEEKLY",
                  }))
                }
                style={getBlueSwitchStyle(modalForm.fixed_expense_type === "MONTHLY", false)}
              />
              <span className={`text-sm ${modalForm.fixed_expense_type === "MONTHLY" ? "font-semibold" : "text-gray-500"}`}>
                Monthly
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Amount {modalForm.is_value_type ? "($)" : "(%)"}
            </label>
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={modalForm.amount === 0 || modalForm.amount ? String(modalForm.amount) : ''}
              onChange={(e) => {
                setModalForm((prev) => ({
                  ...prev,
                  amount: sanitizeDecimalInput(e.target.value),
                }));
              }}
              className="w-full"
              prefix={modalForm.is_value_type ? '$' : undefined}
              suffix={!modalForm.is_value_type ? '%' : undefined}
            />
          </div>
        </div>
      </Modal>

      <Modal
        title="Delete Expense"
        open={isDeleteConfirmVisible}
        onOk={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
        okText="Yes, Delete"
        cancelText={
          expensePendingDelete?.is_active === false
            ? "Cancel, leave it turned off"
            : "Cancel, let me turn it off"
        }
        okButtonProps={{ danger: true }}
      >
        <p>
          {expensePendingDelete?.is_active === false
            ? "Are you sure you want to delete this expense? You can leave it turned off and use it again later."
            : "Are you sure you want to delete this expense? You can turn it off instead and use it again later."}
        </p>
      </Modal>
    </div>
  );
};

// Expense Row Component (similar to simulator)
const ExpenseRow = ({ 
  expense, 
  isFirstExpense = false,
  isDirty = false,
  isSaving = false,
  autosaveStatus = "idle",
  onToggleActive, 
  onToggleValueType, 
  onToggleExpenseType, 
  onUpdateAmount,
  onUpdateName,
  onSave,
  onDelete 
}) => {
  const isRoyaltyAdFund = String(expense?.category || '').trim().toLowerCase() === 'royalty + ad fund';
  const nameLower = String(expense?.name || '').trim().toLowerCase();
  const isProtectedFranchiseFee =
    isRoyaltyAdFund ||
    nameLower.includes('royalty') ||
    nameLower.includes('ad fund') ||
    nameLower.includes('brand');

  // Convert expense to format needed for calculations
  const expenseForCalc = {
    ...expense,
    is_active: expense.is_active !== undefined ? expense.is_active : true,
    fixed_expense_type: expense.fixed_expense_type || 'MONTHLY',
    amount: expense.amount || 0
  };
  
  const monthlyCost = calculateMonthlyCost(expenseForCalc);
  const weeklyCost = calculateWeeklyCost(expenseForCalc);

  return (
    <div className={`p-4 rounded-lg border-2 transition-all ${
      expense.is_active 
        ? 'border-orange-200 bg-orange-50' 
        : 'border-gray-200 bg-gray-50 opacity-60'
    }`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <div data-guidance={isFirstExpense ? "expense_first_toggle" : undefined}>
            <Switch
              checked={expense.is_active}
              onChange={onToggleActive}
              size="small"
            />
          </div>
          <Input
            type="text"
            value={expense.name}
            onChange={(e) => onUpdateName(e.target.value)}
            className="w-48 h-9 text-sm font-medium"
            disabled={!expense.is_active}
            placeholder="Expense name"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="text"
            icon={<SaveOutlined />}
            onClick={onSave}
            size="small"
            disabled={isSaving || (!isDirty && autosaveStatus !== "error")}
            className={
              isDirty || autosaveStatus === "error"
                ? "!text-orange-600 hover:!text-orange-700"
                : "!text-gray-400"
            }
            title={
              isSaving
                ? "Saving…"
                : isDirty
                  ? "Save now (also autosaves)"
                  : autosaveStatus === "error"
                    ? "Retry save"
                    : "Saved"
            }
          >
            {isSaving ? "Saving..." : isDirty ? "Save" : autosaveStatus === "error" ? "Retry" : "Saved"}
          </Button>
          {!isProtectedFranchiseFee && (
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={onDelete}
              size="small"
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {/* Value Type Toggle */}
        <div
          className="flex items-center justify-between p-2 bg-white rounded border"
          data-guidance={isFirstExpense ? "expense_first_type" : undefined}
        >
          <span className="text-xs text-gray-600">Type</span>
          <div className="flex items-center gap-1">
            <span className={`text-xs ${!expense.is_value_type ? 'font-semibold text-blue-600' : 'text-gray-400'}`}>
              %
            </span>
            <Switch
              checked={expense.is_value_type}
              onChange={onToggleValueType}
              size="small"
              disabled={!expense.is_active}
              style={getBlueSwitchStyle(!!expense.is_value_type, !expense.is_active)}
            />
            <span className={`text-xs ${expense.is_value_type ? 'font-semibold text-blue-600' : 'text-gray-400'}`}>
              $
            </span>
          </div>
        </div>

        {/* Frequency Toggle */}
        <div
          className="flex items-center justify-between p-2 bg-white rounded border"
          data-guidance={isFirstExpense ? "expense_first_frequency" : undefined}
        >
          <span className="text-xs text-gray-600">Frequency</span>
          <div className="flex items-center gap-1">
            <span className={`text-xs ${expense.fixed_expense_type === 'WEEKLY' ? 'font-semibold text-blue-600' : 'text-gray-400'}`}>
              W
            </span>
            <Switch
              checked={expense.fixed_expense_type === 'MONTHLY'}
              onChange={(checked) => onToggleExpenseType()}
              size="small"
              disabled={!expense.is_active}
              style={getBlueSwitchStyle(expense.fixed_expense_type === 'MONTHLY', !expense.is_active)}
            />
            <span className={`text-xs ${expense.fixed_expense_type === 'MONTHLY' ? 'font-semibold text-blue-600' : 'text-gray-400'}`}>
              M
            </span>
          </div>
        </div>

        {/* Amount Input */}
        <div className="md:col-span-2" data-guidance={isFirstExpense ? "expense_first_amount" : undefined}>
          <Input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={expense.amount === 0 || expense.amount ? String(expense.amount) : ''}
            onChange={(e) => {
              onUpdateAmount(sanitizeDecimalInput(e.target.value));
            }}
            onBlur={() => {
              const normalized = Number(parseFloat(expense.amount) || 0);
              const capped = expense.is_value_type
                ? Math.max(0, normalized)
                : Math.min(100, Math.max(0, normalized));
              onUpdateAmount(String(capped));
            }}
            className="w-full h-9"
            prefix={expense.is_value_type ? "$" : undefined}
            suffix={!expense.is_value_type ? "%" : undefined}
            disabled={!expense.is_active}
          />
        </div>
      </div>

      {/* Cost Display */}
      {expense.is_active && expense.amount > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-200">
          <div className="flex justify-between text-xs text-gray-600">
            <span data-guidance={isFirstExpense ? "total_monthly_expenses" : undefined}>
              Monthly: <strong className="text-orange-600">${monthlyCost.toFixed(2)}</strong>
            </span>
            <span data-guidance={isFirstExpense ? "total_weekly_expenses" : undefined}>
              Weekly: <strong className="text-orange-600">${weeklyCost.toFixed(2)}</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default OperatingExpenses;


