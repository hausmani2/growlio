
import React, { useState, useCallback, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { message, Modal, Select, Tooltip } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import OperatingExpenses from "./OperatingExpenses";
import TotalExpense from "./TotalExpense";
import { TabProvider } from "../../TabContext";
import { useTabHook } from "../../useTabHook";
import useStore from "../../../../../store/store";
import useStepValidation from "../useStepValidation";
import LoadingSpinner from "../../../../layout/LoadingSpinner";
import OnboardingBreadcrumb from "../../../../common/OnboardingBreadcrumb";
import PrimaryButton from "../../../../buttons/Buttons";
import { useGuidance } from "../../../../../contexts/GuidanceContext";
import useSetupPageLocationReload from "../../../../../hooks/useSetupPageLocationReload";
import {
    shouldShowDefaultExpenses,
    buildSetupLaterExpenses,
    getProfitabilityMonthlyRent,
    SETUP_LATER_TOOLTIP,
    SETUP_LATER_DISCLAIMER,
} from "../../../../../utils/onboardingUtils";
import { DEFAULT_EXPENSES } from "../../../../../utils/simulationUtils";
import {
    buildDefaultExpenseCategoryByName,
    resolveExpenseCategory,
    mergeMissingDefaultExpenseFields,
} from "../../../../../utils/expenseInitUtils";

const AUTO_SAVE_DEBOUNCE_MS = 1000;

const ExpenseWrapperContent = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { startExpenseGuidance, dismissGuidanceUIOnly } = useGuidance();
    const {
        submitStepData,
        onboardingLoading: loading,
        onboardingError: error,
        clearError,
        completeOnboardingData,
        checkOnboardingCompletion,
        isOnBoardingCompleted,
        getSalesInformation,
        salesInformationData,
    } = useStore();
    const { validationErrors, clearFieldError, validateExpense, setValidationErrors, clearAllErrors } = useStepValidation();
    const { navigateToNextStep, completeOnboarding, activeTab, tabs } = useTabHook();

    const isUpdateMode = !location.pathname.includes('/onboarding');
    const {
        selectedLocationId,
        isLoadingLocationData,
    } = useSetupPageLocationReload(isUpdateMode);
    const lastLoadedOnboardingLocationId = useStore(
        (s) => s.lastLoadedOnboardingLocationId
    );
    const restaurantOnboardingData = useStore((s) => s.restaurantOnboardingData);
    const getRestaurantOnboarding = useStore((s) => s.getRestaurantOnboarding);

    const showDefaultExpenses = shouldShowDefaultExpenses(
        restaurantOnboardingData,
        selectedLocationId
    );
    // Incomplete Expense setup (owner onboard): offer Setup Later instead of bare Skip
    const showSetupLater = showDefaultExpenses;
    const onboardingStatusKnown = Boolean(
        restaurantOnboardingData?.restaurants?.length
    );

    // restaurants-onboarding is the source of truth for Expense: false → show defaults
    useEffect(() => {
        if (!selectedLocationId || typeof getRestaurantOnboarding !== 'function') return;
        getRestaurantOnboarding(true, selectedLocationId).catch(() => {});
    }, [selectedLocationId, getRestaurantOnboarding]);

    // Scroll to top when component mounts
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, []);

    // Operating Expenses disclaimer (shown before guidance starts)
    const [isDisclaimerOpen, setIsDisclaimerOpen] = useState(false);
    const [isOeTutorialModalVisible, setIsOeTutorialModalVisible] = useState(false);
    useEffect(() => {
        const pageIsExpense =
            location.pathname.includes('/onboarding/expense') || location.pathname.includes('/dashboard/expense');
        if (!pageIsExpense) return;

        try {
            // Show once per session
            if (sessionStorage.getItem('expense_disclaimer_shown_v1') === 'true') return;
            sessionStorage.setItem('expense_disclaimer_shown_v1', 'true');
        } catch {
            // ignore storage errors (still show once per mount)
        }

        // Ensure guidance overlays are not visible underneath
        dismissGuidanceUIOnly?.();
        setIsDisclaimerOpen(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname]);

    const acknowledgeDisclaimer = useCallback(() => {
        try {
            sessionStorage.setItem('expense_disclaimer_ack_v1', 'true');
        } catch {
            // ignore
        }
        setIsDisclaimerOpen(false);
        // Start expense guidance if eligible (backend controlled).
        startExpenseGuidance?.();
    }, [startExpenseGuidance]);

    const emptyExpenseState = useMemo(() => ({
        totalFixedCost: "0.00",
        totalVariableCost: "0.00",
        dynamicFixedFields: [],
        dynamicVariableFields: [],
    }), []);

    // Get is_franchise data from Basic Information
    const isFranchise = completeOnboardingData["Basic Information"]?.data?.locations?.[0]?.is_franchise || false;

    const [expenseData, setExpenseData] = useState(emptyExpenseState);
    const [apiExpenseData, setApiExpenseData] = useState({ expenses: [] });
    const [lastSavedExpenseRows, setLastSavedExpenseRows] = useState({});
    const [hasInitializedRowBaseline, setHasInitializedRowBaseline] = useState(false);
    const [isAutoSaving, setIsAutoSaving] = useState(false);
    const [autosaveStatus, setAutosaveStatus] = useState("idle"); // idle | saving | saved | error

    const expenseDataRef = useRef(expenseData);
    const lastSavedExpenseRowsRef = useRef(lastSavedExpenseRows);
    const autosaveTimerRef = useRef(null);
    const isAutoSavingRef = useRef(false);
    const autosaveRequestIdRef = useRef(0);

    useEffect(() => {
        expenseDataRef.current = expenseData;
    }, [expenseData]);

    useEffect(() => {
        lastSavedExpenseRowsRef.current = lastSavedExpenseRows;
    }, [lastSavedExpenseRows]);

    // Clear in useLayoutEffect (before child useEffects) so OperatingExpenses init
    // does not seed defaults that this parent then wipes — that race left franchise-only rows.
    const skipLocalResetRef = useRef(true);
    useLayoutEffect(() => {
        if (skipLocalResetRef.current) {
            skipLocalResetRef.current = false;
            return;
        }
        if (!selectedLocationId) return;
        setExpenseData(emptyExpenseState);
        setLastSavedExpenseRows({});
        setHasInitializedRowBaseline(false);
        setIsAutoSaving(false);
        setAutosaveStatus("idle");
        isAutoSavingRef.current = false;
        if (autosaveTimerRef.current) {
            clearTimeout(autosaveTimerRef.current);
            autosaveTimerRef.current = null;
        }
    }, [selectedLocationId, emptyExpenseState]);

    const getComparableExpenseRow = useCallback((field) => ({
        label: String(field?.label || "").trim(),
        value: Number(parseFloat(field?.value || 0).toFixed(2)),
        expense_type: String(field?.expense_type || field?.fixed_expense_type || field?.variable_expense_type || "monthly").toLowerCase(),
        is_active: field?.is_active !== undefined ? field.is_active : true,
        is_value_type: field?.is_value_type !== undefined ? field.is_value_type : true,
        category: String(field?.category || "Other").trim()
    }), []);

    const buildRowSnapshot = useCallback((sourceData) => {
        const rows = [
            ...(sourceData?.dynamicFixedFields || []),
            ...(sourceData?.dynamicVariableFields || [])
        ].filter((field) => field?.id !== undefined && field?.id !== null);

        return rows.reduce((acc, field) => {
            acc[String(field.id)] = getComparableExpenseRow(field);
            return acc;
        }, {});
    }, [getComparableExpenseRow]);

    const buildApiExpenses = useCallback((sourceData) => {
        return [
            ...(sourceData?.dynamicFixedFields || []),
            ...(sourceData?.dynamicVariableFields || []),
        ]
            .filter((field) => field && field.label && field.label.trim() !== "")
            .map((field) => ({
                category: field.category || "Other",
                name: field.label,
                amount: parseFloat(field.value || 0),
                expense_type:
                    field.expense_type ||
                    field.fixed_expense_type ||
                    field.variable_expense_type ||
                    "monthly",
                is_value_type:
                    field.is_value_type !== undefined ? field.is_value_type : true,
                is_active: field.is_active !== undefined ? field.is_active : true,
            }));
    }, []);

    const isExpenseSnapshotDirty = useCallback((sourceData, savedSnapshot) => {
        const currentSnapshot = buildRowSnapshot(sourceData);
        return JSON.stringify(currentSnapshot) !== JSON.stringify(savedSnapshot || {});
    }, [buildRowSnapshot]);

    const canAutosaveExpenses = useCallback((expenses) => {
        if (!Array.isArray(expenses) || expenses.length === 0) return false;
        return expenses.every((expense) => {
            if (!expense?.name?.trim()) return false;
            if (!expense.is_active) return true;
            const amount = parseFloat(expense.amount);
            return !Number.isNaN(amount) && amount > 0;
        });
    }, []);

    const applyExpenseDataFromStore = useCallback(() => {
        if (
            !selectedLocationId ||
            lastLoadedOnboardingLocationId !== selectedLocationId
        ) {
            return;
        }

        const statusData = useStore.getState().restaurantOnboardingData;
        if (shouldShowDefaultExpenses(statusData, selectedLocationId)) {
            return;
        }

        const expenseInfoData = completeOnboardingData["Expense"];
        if (!expenseInfoData?.data) {
            return;
        }

        const data = expenseInfoData.data;
        const allCosts = data.expenses || [
            ...(data.fixed_costs || []),
            ...(data.variable_costs || []),
        ];

        // API returns expenses: [] on first visit (nothing saved yet).
        // Do not wipe the UI — static DEFAULT_EXPENSES from OperatingExpenses must stay visible.
        if (allCosts.length === 0) {
            return;
        }

        const categoryByName = buildDefaultExpenseCategoryByName(DEFAULT_EXPENSES);
        let dynamicExpenses = allCosts.map((cost, index) => {
            const rawName = cost.name || "";
            const resolvedCategory = resolveExpenseCategory(
                { ...cost, label: rawName },
                categoryByName
            );
            const isJanitorialSupplies =
                String(resolvedCategory).trim().toLowerCase().includes("janitor") &&
                String(rawName).trim().toLowerCase() === "supplies";
            return {
            id: cost.id || `loc-${selectedLocationId}-${index}`,
            label: isJanitorialSupplies ? "Janitorial Supplies" : rawName,
            value: cost.amount != null ? String(cost.amount) : "0",
            key: `dynamic_expense_${cost.id || selectedLocationId}_${index}`,
            expense_type:
                cost.expense_type ||
                cost.fixed_expense_type ||
                cost.variable_expense_type ||
                "monthly",
            is_active: cost.is_active !== undefined ? cost.is_active : true,
            is_value_type: cost.is_value_type !== undefined ? cost.is_value_type : true,
            category: resolvedCategory,
        };
        });

        // Older/partial saves often only keep a few rows (or blank categories → Other).
        // Merge missing defaults as inactive so full category list stays visible.
        dynamicExpenses = mergeMissingDefaultExpenseFields(
            dynamicExpenses,
            DEFAULT_EXPENSES,
            (expense, index) => ({
                id: `default-merge-${selectedLocationId}-${index}-${expense.name}`,
                label:
                    String(expense.category || "").toLowerCase().includes("janitor") &&
                    String(expense.name || "").toLowerCase() === "supplies"
                        ? "Janitorial Supplies"
                        : expense.name,
                value: expense.amount != null ? String(expense.amount) : "0",
                key: `dynamic_expense_default_merge_${selectedLocationId}_${index}`,
                expense_type:
                    expense.fixed_expense_type === "WEEKLY" ? "weekly" : "monthly",
                is_active: false,
                is_value_type:
                    expense.is_value_type !== undefined ? expense.is_value_type : true,
                category: expense.category || "Other",
            })
        );

        const WEEKS_PER_MONTH = 4.33;
        const totalExpense = dynamicExpenses.reduce((sum, field) => {
            const isActive = field.is_active !== undefined ? field.is_active : true;
            if (!isActive) return sum;

            const royaltyFields = ["royalty", "brand and fund", "brand/ad fund"];
            const labelLower = field.label.toLowerCase();
            if (royaltyFields.some((name) => labelLower.includes(name))) {
                return sum;
            }

            const fieldValue = parseFloat(field.value || 0);
            if (field.expense_type === "weekly") {
                return sum + fieldValue * WEEKS_PER_MONTH;
            }
            return sum + fieldValue;
        }, 0);

        setExpenseData({
            dynamicFixedFields: dynamicExpenses,
            dynamicVariableFields: [],
            totalFixedCost: totalExpense.toFixed(2),
            totalVariableCost: "0.00",
        });
        setLastSavedExpenseRows(
            dynamicExpenses.reduce((acc, field) => {
                acc[String(field.id)] = getComparableExpenseRow(field);
                return acc;
            }, {})
        );
        setHasInitializedRowBaseline(true);
    }, [
        completeOnboardingData,
        emptyExpenseState,
        getComparableExpenseRow,
        lastLoadedOnboardingLocationId,
        selectedLocationId,
        restaurantOnboardingData,
    ]);

    useEffect(() => {
        applyExpenseDataFromStore();
    }, [applyExpenseDataFromStore]);

    const suppressDefaultInit =
        !onboardingStatusKnown &&
        (isLoadingLocationData || loading);

    useEffect(() => {
        if (hasInitializedRowBaseline) return;
        const hasAnyRows = (expenseData.dynamicFixedFields?.length || 0) > 0 || (expenseData.dynamicVariableFields?.length || 0) > 0;
        if (!hasAnyRows) return;

        setLastSavedExpenseRows(buildRowSnapshot(expenseData));
        setHasInitializedRowBaseline(true);
    }, [expenseData, hasInitializedRowBaseline, buildRowSnapshot]);

    // Clear error when component mounts
    useEffect(() => {
        clearError();
    }, [clearError]);

    // Show error message when there's an error
    useEffect(() => {
        if (error) {
            message.error(error);
        }
    }, [error]);

    // Update API-ready data when expense data changes
    useEffect(() => {
        // Combine all expenses into a single list
        // Include ALL expenses (active and inactive) with their status
        const allExpenses = [
            ...expenseData.dynamicFixedFields,
            ...expenseData.dynamicVariableFields
        ]
            .filter(field => field && field.label && field.label.trim() !== '') // Only filter out invalid entries
            .map(field => ({
                category: field.category || "Other",
                name: field.label,
                amount: parseFloat(field.value || 0),
                expense_type: field.expense_type || field.fixed_expense_type || field.variable_expense_type || "monthly",
                is_value_type: field.is_value_type !== undefined ? field.is_value_type : true,
                is_active: field.is_active !== undefined ? field.is_active : true
            }));

        // Use new unified expenses format
        const newApiData = {
            expenses: allExpenses,
        };

        // Only update if the data has actually changed
        const currentDataString = JSON.stringify(apiExpenseData);
        const newDataString = JSON.stringify(newApiData);

        if (currentDataString !== newDataString) {
            setApiExpenseData(newApiData);
        }
    }, [expenseData, apiExpenseData]);

    // Recalculate totals whenever dynamic fields change
    useEffect(() => {
        // Conversion factor: 4.33 weeks per month (52 weeks ÷ 12 months)
        const WEEKS_PER_MONTH = 4.33;
        
        // Combine all expenses and calculate total
        const allExpenses = [
            ...expenseData.dynamicFixedFields,
            ...expenseData.dynamicVariableFields
        ];
        
        // Calculate total expense - convert all to monthly for consistent calculation
        // Only include active expenses
        const totalExpense = allExpenses.reduce((sum, field) => {
            // Skip inactive expenses
            const isActive = field.is_active !== undefined ? field.is_active : true;
            if (!isActive) {
                return sum;
            }

            // Skip percentage fields (royalty/brand and fund) from total calculation
            const royaltyFields = ["royalty", "brand and fund", "brand/ad fund"];
            const labelLower = field.label.toLowerCase();
            const isPercentageField = royaltyFields.some(fieldName => labelLower.includes(fieldName));

            if (isPercentageField) {
                return sum;
            }
            
            const fieldValue = parseFloat(field.value || 0);
            const expenseType = field.expense_type || field.fixed_expense_type || field.variable_expense_type || "monthly";
            
            if (expenseType === 'weekly') {
                // Convert weekly to monthly: weekly * 4.33
                return sum + (fieldValue * WEEKS_PER_MONTH);
            } else {
                // Already monthly
                return sum + fieldValue;
            }
        }, 0);

        // Update total (using totalFixedCost as the unified total)
        if (parseFloat(expenseData.totalFixedCost) !== totalExpense) {
            setExpenseData(prev => ({ 
                ...prev, 
                totalFixedCost: totalExpense.toFixed(2),
                totalVariableCost: "0.00" // No longer using variable costs
            }));
        }
    }, [expenseData.dynamicFixedFields, expenseData.dynamicVariableFields]);

    const updateExpenseData = useCallback((field, value) => {
        setExpenseData(prev => {
            // Only update if the value has actually changed
            if (prev[field] === value) {
                return prev;
            }
            return {
                ...prev,
                [field]: value
            };
        });
        // Clear validation error for this field when user starts typing
        if (validationErrors[field]) {
            clearFieldError(field);
        }
    }, [clearFieldError, validationErrors]);

    // Custom validation for expense data
    const validateExpenseData = (data) => {
        const errors = {};

        // Check if at least one expense is added
        const hasExpenses = data.expenses && data.expenses.length > 0;

        if (!hasExpenses) {
            errors.no_fields = "Please add at least one expense field before saving";
            return errors;
        }

        // Validate each expense has a name
        // Amount can be 0 for inactive expenses
        if (data.expenses && data.expenses.length > 0) {
            data.expenses.forEach((expense, index) => {
                if (!expense.name?.trim()) {
                    errors[`expense_${index}_name`] = "Expense name is required";
                }
                // Only validate amount > 0 for active expenses
                if (expense.is_active && (!expense.amount || isNaN(expense.amount) || parseFloat(expense.amount) <= 0)) {
                    errors[`expense_${index}_amount`] = "Please enter a valid amount greater than 0 for active expenses";
                }
            });
        }

        return errors;
    };

    const proceedWithSave = useCallback(async (expensesOverride = null, options = {}) => {
        const {
            successMessage,
            rowSnapshotSource,
            silent = false,
            skipNavigation = false,
        } = options;
        try {
            const expensesToSave =
                expensesOverride != null
                    ? expensesOverride
                    : buildApiExpenses(expenseDataRef.current);

            // Prepare data for API
            const stepData = {
                expenses: expensesToSave,
            };

            // Call API through Zustand store with success callback
            const result = await submitStepData(
                "Expense",
                stepData,
                async (responseData) => {
                // Success callback - handle navigation based on mode

                // Clear all validation errors on successful save
                clearAllErrors();
                setLastSavedExpenseRows(
                    buildRowSnapshot(rowSnapshotSource || expenseDataRef.current)
                );
                setHasInitializedRowBaseline(true);

                // Check if restaurant_id was returned and log it
                if (responseData && responseData.restaurant_id) {
                }

                if (silent || skipNavigation) {
                    if (successMessage) {
                        message.success(successMessage);
                    }
                    return;
                }

                if (isUpdateMode && isOnBoardingCompleted) {
                    // Update mode AND onboarding is complete: stay on Operating Expenses after saving
                    message.success(successMessage || "Expense information updated successfully!");
                } else {
                    // Onboarding mode OR new user in update mode: navigate to next step
                    message.success(successMessage || "Expense information saved successfully!");
                    navigate('/dashboard/sales-channels');
                }
            },
            { silent }
            );

            if (!result.success) {
                console.error("Failed to save expense data:", result.error);
                if (!silent) {
                    message.error("Failed to save expense data. Please try again.");
                }
                return false;
            }

            return true;
        } catch (error) {
            console.error("Error saving expense data:", error);
            if (!silent) {
                message.error("An unexpected error occurred. Please try again.");
            }
            return false;
        }
    }, [
        buildApiExpenses,
        buildRowSnapshot,
        clearAllErrors,
        isOnBoardingCompleted,
        isUpdateMode,
        navigate,
        submitStepData,
    ]);

    const handleSetupLater = async () => {
        try {
            const salesResult = await getSalesInformation();
            const salesInfo =
                salesResult?.data ??
                useStore.getState().salesInformationData ??
                salesInformationData;
            const monthlyRent = getProfitabilityMonthlyRent(
                salesInfo,
                selectedLocationId
            );

            let sourceExpenses = apiExpenseData.expenses;
            if (!sourceExpenses?.length) {
                const fromUi = [
                    ...(expenseData.dynamicFixedFields || []),
                    ...(expenseData.dynamicVariableFields || []),
                ]
                    .filter((field) => field && field.label && field.label.trim() !== "")
                    .map((field) => ({
                        category: field.category || "Other",
                        name: field.label,
                        amount: parseFloat(field.value || 0),
                        expense_type:
                            field.expense_type ||
                            field.fixed_expense_type ||
                            field.variable_expense_type ||
                            "monthly",
                        is_value_type:
                            field.is_value_type !== undefined ? field.is_value_type : true,
                        is_active: field.is_active !== undefined ? field.is_active : true,
                    }));

                sourceExpenses = fromUi.length
                    ? fromUi
                    : DEFAULT_EXPENSES.map((expense) => ({
                          category: expense.category || "Other",
                          name: expense.name,
                          amount: Number(expense.amount) || 0,
                          expense_type:
                              expense.fixed_expense_type === "WEEKLY" ? "weekly" : "monthly",
                          is_value_type:
                              expense.is_value_type !== undefined
                                  ? expense.is_value_type
                                  : true,
                          is_active:
                              expense.is_active !== undefined ? expense.is_active : true,
                          fixed_expense_type: expense.fixed_expense_type || "MONTHLY",
                      }));
            }

            const setupLaterExpenses = buildSetupLaterExpenses(
                sourceExpenses,
                monthlyRent
            );

            const dynamicFields = setupLaterExpenses.map((expense, index) => ({
                id: `setup-later-${selectedLocationId || "loc"}-${index}`,
                label: expense.name,
                value: String(expense.amount ?? 0),
                key: `dynamic_expense_setup_later_${selectedLocationId || "loc"}_${index}`,
                expense_type: expense.expense_type || "monthly",
                is_active: expense.is_active,
                is_value_type:
                    expense.is_value_type !== undefined ? expense.is_value_type : true,
                category: expense.category || "Other",
            }));

            setExpenseData((prev) => ({
                ...prev,
                dynamicFixedFields: dynamicFields,
                dynamicVariableFields: [],
            }));
            setApiExpenseData({ expenses: setupLaterExpenses });

            await proceedWithSave(setupLaterExpenses, {
                successMessage:
                    "We'll use your rent for now. You can finish the rest of your expenses later.",
                rowSnapshotSource: {
                    dynamicFixedFields: dynamicFields,
                    dynamicVariableFields: [],
                },
            });
        } catch (error) {
            console.error("Error in handleSetupLater:", error);
            message.error("Failed to set up expenses for later. Please try again.");
        }
    };

    const handleSave = async () => {
        try {
            // Flush any pending autosave before a manual save
            if (autosaveTimerRef.current) {
                clearTimeout(autosaveTimerRef.current);
                autosaveTimerRef.current = null;
            }

            // Check if we have any expenses to save
            const hasExpenses = apiExpenseData.expenses && apiExpenseData.expenses.length > 0;

            if (!hasExpenses) {
                // Show confirmation popup asking if user wants to skip expenses
                Modal.confirm({
                    title: 'Are you sure?',
                    content: (
                        <div>
                            <p>By skipping expenses, your cash flow model may not reflect the true picture of your restaurant's performance.</p>
                        </div>
                    ),
                    okText: 'Yes, Skip for now',
                    cancelText: 'No, Lets enter expenses',
                    okType: 'default',
                    cancelType: 'primary',
                    onOk: () => {
                        // User chose to skip - proceed with empty expenses
                        proceedWithSave();
                    },
                    onCancel: () => {
                        // User chose to enter expenses - do nothing, let them continue editing
                    }
                });
                return;
            }

            // If we have expenses, proceed normally
            await proceedWithSave();

        } catch (error) {
            console.error("Error in handleSave:", error);
            message.error("An unexpected error occurred. Please try again.");
        }
    };

    // Debounced autosave: persist changes without requiring Save
    useEffect(() => {
        if (!hasInitializedRowBaseline) return;
        if (suppressDefaultInit) return;
        if (loading) return;
        if (!isExpenseSnapshotDirty(expenseData, lastSavedExpenseRows)) return;

        const expensesToSave = buildApiExpenses(expenseData);
        if (!canAutosaveExpenses(expensesToSave)) return;

        if (autosaveTimerRef.current) {
            clearTimeout(autosaveTimerRef.current);
        }

        autosaveTimerRef.current = setTimeout(async () => {
            autosaveTimerRef.current = null;
            if (isAutoSavingRef.current || useStore.getState().onboardingLoading) return;

            const latestData = expenseDataRef.current;
            const latestSaved = lastSavedExpenseRowsRef.current;
            if (!isExpenseSnapshotDirty(latestData, latestSaved)) return;

            const latestExpenses = buildApiExpenses(latestData);
            if (!canAutosaveExpenses(latestExpenses)) return;

            const requestId = ++autosaveRequestIdRef.current;
            isAutoSavingRef.current = true;
            setIsAutoSaving(true);
            setAutosaveStatus("saving");

            const ok = await proceedWithSave(latestExpenses, {
                silent: true,
                skipNavigation: true,
                rowSnapshotSource: latestData,
            });

            if (autosaveRequestIdRef.current !== requestId) return;

            isAutoSavingRef.current = false;
            setIsAutoSaving(false);
            setAutosaveStatus(ok ? "saved" : "error");

            if (!ok) {
                message.error("Couldn't autosave expenses. Please try Save again.");
            }
        }, AUTO_SAVE_DEBOUNCE_MS);

        return () => {
            if (autosaveTimerRef.current) {
                clearTimeout(autosaveTimerRef.current);
                autosaveTimerRef.current = null;
            }
        };
    }, [
        expenseData,
        lastSavedExpenseRows,
        hasInitializedRowBaseline,
        suppressDefaultInit,
        loading,
        buildApiExpenses,
        canAutosaveExpenses,
        isExpenseSnapshotDirty,
        proceedWithSave,
    ]);

    if (isUpdateMode && isLoadingLocationData && !loading) {
        return (
            <div className="w-full min-h-[320px] flex items-center justify-center py-16">
                <LoadingSpinner
                    message="Loading operating expenses..."
                    size="medium"
                    subtext="Fetching data for the selected location"
                    showSubtext={true}
                />
            </div>
        );
    }

    // Show loading spinner overlay when loading
    if (loading) {
        return (
            <div className="relative">
                <div className="absolute inset-0 bg-white bg-opacity-90 z-50 flex items-center justify-center">
                    <LoadingSpinner 
                        message="Saving expense information..." 
                        size="medium" 
                        subtext="Please wait while we save your changes..."
                        showSubtext={true}
                    />
                </div>
                <div className="opacity-50 pointer-events-none">
                    <div className="w-full mx-auto">
                        {/* Header Section with same styling as dashboard */}
                        <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-6 mb-6 flex justify-between items-center">
                            <OnboardingBreadcrumb
                                currentStep="Operating Expenses"
                                description="When running a restaurant, it's important to understand your cost structure—especially when calculating your break-even point and managing cash flow."
                                heading="Fixed Costs =" description2=" Non-negotiable. Always plan for them."
                                heading2="Variable Fixed Costs = " description3=" Can sometimes be paused or reduced if needed."
                            />
                        </div>

                        {/* Content Section */}
                        <div className="space-y-6">
                            <OperatingExpenses
                                key={selectedLocationId ?? 'expense'}
                                locationId={selectedLocationId}
                                suppressDefaultInit={suppressDefaultInit}
                                showDefaultExpenses={showDefaultExpenses}
                                data={expenseData}
                                updateData={updateExpenseData}
                                errors={validationErrors}
                                isFranchise={isFranchise}
                                onInlineSave={handleSave}
                                loading={loading}
                                isAutoSaving={isAutoSaving}
                                autosaveStatus={autosaveStatus}
                                lastSavedExpenseRows={lastSavedExpenseRows}
                                showSetupLater={showSetupLater}
                                onSetupLater={handleSetupLater}
                            />
                            <TotalExpense
                                data={expenseData}
                                onSave={handleSave}
                                loading={loading}
                            />
                        </div>

                        {isUpdateMode && (
                            <div className="flex justify-end gap-3 mt-8 pt-6">
                                {showSetupLater ? (
                                    <Tooltip placement="top" title={SETUP_LATER_TOOLTIP}>
                                        <button
                                            type="button"
                                            onClick={handleSetupLater}
                                            disabled={loading}
                                            className={`bg-gray-200 text-gray-700 px-8 py-3 rounded-lg transition-colors flex items-center gap-2 font-semibold ${
                                                loading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-300'
                                            }`}
                                        >
                                            Setup Later
                                        </button>
                                    </Tooltip>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            navigate('/dashboard/sales-channels');
                                        }}
                                        disabled={loading}
                                        className={`bg-gray-200 text-gray-700 px-8 py-3 rounded-lg transition-colors flex items-center gap-2 font-semibold ${
                                            loading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-300'
                                        }`}
                                    >
                                        Skip
                                    </button>
                                )}
                                <button
                                    onClick={handleSave}
                                    className="bg-orange-500 text-white px-8 py-3 rounded-lg hover:bg-orange-600 transition-colors font-semibold"
                                    disabled={loading}
                                >
                                    {loading ? "Saving..." : "Save Changes"}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full mx-auto">
            <Modal
                title={
                    <div className="flex items-center gap-2">
                        <span className="text-orange-600 font-bold">ℹ️</span>
                        <span>Operating Expenses Disclaimer</span>
                    </div>
                }
                open={isDisclaimerOpen}
                onCancel={acknowledgeDisclaimer}
                footer={null}
                width={720}
                centered={false}
                destroyOnClose
                maskClosable={false}
                style={{ top: 20 }}
                zIndex={10050}
            >
                <div className="space-y-3">
                    <p className="text-gray-800">
                        These expenses are preloaded as a guide. They start off. The amounts shown are not your actual
                        numbers—turn on the ones that apply and replace them with your real costs.
                    </p>
                    <ul className="list-disc pl-5 text-gray-700 space-y-1">
                        <li>Turn on only the expenses that apply to your restaurant.</li>
                        <li>Do not include Labor or Cost of Goods (COGS) here. Growlio calculates those separately.</li>
                        <li>Not sure about an expense? Ask LIO for help.</li>
                    </ul>
                    <p className="text-gray-800">
                        <span className="font-semibold">Setup later: </span>
                        {SETUP_LATER_DISCLAIMER}
                    </p>
                    <div className="pt-3 flex justify-end">
                        <button
                            type="button"
                            onClick={acknowledgeDisclaimer}
                            className="bg-orange-500 text-white px-6 py-2 rounded-lg hover:bg-orange-600 transition-colors font-semibold"
                        >
                            Got it
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Header Section with same styling as dashboard */}
            <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-6 mb-6 flex justify-between items-center">
                <OnboardingBreadcrumb
                    currentStep="Operating Expenses"
                    description="When running a restaurant, it's important to understand your cost structure—especially when calculating your break-even point and managing cash flow."
                    heading="Operating Expenses=" description2=" Operating expenses are everything you pay to run the business—except food and labor."
                />

            </div>

            <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-4 mb-6">
                <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-base text-orange-600">
                        Watch a tutorial on{' '}
                        <button
                            type="button"
                            onClick={() => setIsOeTutorialModalVisible(true)}
                            className="text-purple-600 hover:text-purple-700 underline decoration-transparent hover:decoration-current transition-colors"
                            title="Watch Operating Expenses Tutorial"
                        >
                            Operating Expenses I Have
                        </button>
                    </p>
                    <button
                        onClick={() => setIsOeTutorialModalVisible(true)}
                        className="text-blue-600 hover:text-blue-800 transition-colors font-medium text-sm border border-blue-600 rounded-md px-3 py-2"
                        title="Watch Operating Expenses Tutorial"
                        aria-label="Watch Operating Expenses Tutorial"
                        type="button"
                    >
                        Watch Video
                    </button>
                </div>
            </div>

            <Modal
                title="Operating Expenses Tutorial"
                open={isOeTutorialModalVisible}
                onCancel={() => setIsOeTutorialModalVisible(false)}
                footer={null}
                width={900}
                centered
                destroyOnClose
            >
                <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', maxWidth: '100%' }}>
                    <iframe
                        style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            border: 0
                        }}
                        src="https://www.youtube.com/embed/XYxZacU_zsk?rel=0"
                        title="Operating Expenses Tutorial"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                    />
                </div>
            </Modal>

            {/* Content Section */}
            <div className="space-y-6">
                <OperatingExpenses
                    key={selectedLocationId ?? 'expense'}
                    locationId={selectedLocationId}
                    suppressDefaultInit={suppressDefaultInit}
                    showDefaultExpenses={showDefaultExpenses}
                    data={expenseData}
                    updateData={updateExpenseData}
                    errors={validationErrors}
                    isFranchise={isFranchise}
                    onInlineSave={handleSave}
                    loading={loading}
                    isAutoSaving={isAutoSaving}
                    autosaveStatus={autosaveStatus}
                    lastSavedExpenseRows={lastSavedExpenseRows}
                    showSetupLater={showSetupLater}
                    onSetupLater={handleSetupLater}
                />
                <TotalExpense
                    data={expenseData}
                    onSave={handleSave}
                    loading={loading}
                />
            </div>

            <div className="flex justify-end gap-3 mt-8 pt-6">
                {showSetupLater ? (
                    <Tooltip placement="top" title={SETUP_LATER_TOOLTIP}>
                        <button
                            type="button"
                            onClick={handleSetupLater}
                            disabled={loading}
                            className={`bg-gray-200 text-gray-700 px-8 py-3 rounded-lg transition-colors flex items-center gap-2 font-semibold ${
                                loading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-300'
                            }`}
                        >
                            Setup Later
                        </button>
                    </Tooltip>
                ) : (
                    <button
                        type="button"
                        onClick={() => {
                            navigate('/dashboard/sales-channels');
                        }}
                        disabled={loading}
                        className={`bg-gray-200 text-gray-700 px-8 py-3 rounded-lg transition-colors flex items-center gap-2 font-semibold ${
                            loading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-300'
                        }`}
                    >
                        Skip
                    </button>
                )}
                {isUpdateMode && (
                    <button
                        onClick={handleSave}
                        className="bg-orange-500 text-white px-8 py-3 rounded-lg hover:bg-orange-600 transition-colors font-semibold"
                        disabled={loading}
                    >
                        {loading ? "Saving..." : "Save Changes"}
                    </button>
                )}
            </div>
        </div>
    );
};

const ExpenseWrapper = () => {
    return (
        <TabProvider>
            <ExpenseWrapperContent />
        </TabProvider>
    );
};

export default ExpenseWrapper;
