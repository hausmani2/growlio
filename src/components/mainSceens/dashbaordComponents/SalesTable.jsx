import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Modal, Button, Input, Table, Card, Row, Col, Typography, Space, message, Empty, Spin, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DollarOutlined, ExclamationCircleOutlined, CalendarOutlined, WarningOutlined, LockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import weekOfYear from 'dayjs/plugin/weekOfYear';
dayjs.extend(weekOfYear);
import { useNavigate } from 'react-router-dom';
import useStore from '../../../store/store';
import LoadingSpinner from '../../layout/LoadingSpinner';
import ToggleSwitch from '../../buttons/ToggleSwitch';
import { CalendarHelpers } from '../../../utils/CalendarHelpers';
import { CLOSE_OUT_NO_BUDGET_MESSAGE } from '../../../utils/closeOutEmptyMessages';
import { useGuidance } from '../../../contexts/GuidanceContext';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import {
  captureCloseOutFingerprintsBeforeSave,
  recordCloseOutSessionChanges,
  flushCloseOutSessionNotification,
  maybeWarnPreviousWeekIncomplete,
} from '../../../utils/reportCardReminders';
import {
  OPEN_SALES_MODAL_EVENT,
  collectSalesEnteredDatesFromFormDays,
  hasSalesAmountEvidence,
  markSalesEnteredDates,
  normalizeCloseOutDate,
} from '../../../utils/salesEnteredGate';
import {
  CANNOT_CLOSE_DAY_WITH_DATA_MESSAGE,
  dayHasExistingOperatingData,
  isDayCurrentlyOpen,
  showCannotCloseDayWithDataModal,
} from '../../../utils/dayCloseGuard';
import { getNextIncompleteSetupRoute } from '../../../utils/onboardingUtils';
import { roundToCents, sanitizeDecimalInput } from '../../../utils/formatUtils';
import { daySalesBreakdownParts, salesBasisNote } from '../../../utils/salesBasis';
const { Title, Text } = Typography;

function moneyLabel(value) {
  const amount = parseFloat(value);
  if (!Number.isFinite(amount)) return null;
  return `$${amount.toFixed(2)}`;
}

function salesBreakdownNote(days) {
  const rows = (days || []).filter((day) => day && (day.salesBasis === 'net' || day.salesBasis === 'manual'));
  const parts = [];
  const sum = (key) => rows.reduce((total, day) => total + (parseFloat(day[key]) || 0), 0);
  const tax = sum('salesTax');
  const tips = sum('tips');
  const discounts = sum('discounts');
  const refunds = sum('refunds');
  const service = sum('serviceCharges');
  if (tax) parts.push(`Tax ${moneyLabel(tax)}`);
  if (tips) parts.push(`Tips ${moneyLabel(tips)}`);
  if (service) parts.push(`Service ${moneyLabel(service)}`);
  if (discounts) parts.push(`Discounts ${moneyLabel(discounts)}`);
  if (refunds) parts.push(`Refunds ${moneyLabel(refunds)}`);
  return parts.join(' · ');
}

function netSalesBreakdownTooltip(day) {
  const parts = daySalesBreakdownParts(day);
  if (!parts.length) {
    return 'No tax, tips, service, or discounts recorded for this day';
  }
  return (
    <div className="text-xs leading-5">
      <div className="font-semibold mb-0.5">Excluded from net sales</div>
      {parts.map((part) => (
        <div key={part}>{part}</div>
      ))}
    </div>
  );
}

function NetSalesActualCell({ amount, day, closed = false, budgetedSales = null }) {
  if (closed) {
    return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
  }
  const net = Number(amount || 0);
  const budget = Number(budgetedSales);
  const hasBudget = Number.isFinite(budget) && budget > 0;
  // Color vs budget like labor/variance: green when at or better than plan,
  // red when worse. For sales, "better" = at/over the sales goal.
  const isUnderBudget = hasBudget && net + 0.009 < budget;
  const color = !hasBudget ? '#1890ff' : isUnderBudget ? '#d32f2f' : '#2e7d32';
  const backgroundColor = !hasBudget ? '#f0f8ff' : isUnderBudget ? '#ffebee' : '#e8f5e8';
  const borderBottom = !hasBudget
    ? '1px dashed #91caff'
    : isUnderBudget
      ? '1px dashed #ef9a9a'
      : '1px dashed #a5d6a7';

  return (
    <Tooltip title={netSalesBreakdownTooltip(day)} placement="topLeft">
      <Text
        style={{
          backgroundColor,
          color,
          padding: '2px 6px',
          borderRadius: '3px',
          cursor: 'help',
          borderBottom,
          fontWeight: 600,
        }}
      >
        ${net.toFixed(2)}
      </Text>
    </Tooltip>
  );
}

function isDayClosedForWtd(record) {
  if (!record) return true;
  if (typeof record.restaurant_open === 'boolean') {
    return !record.restaurant_open;
  }
  return record.restaurant_open === 0;
}

function getDayNetActualSalesForWtd(record, providersList) {
  if (!record) return 0;
  let net = parseFloat(record.actualSalesInStore) || 0;
  net += parseFloat(record.actualSalesAppOnline) || 0;
  net += parseFloat(record.actualSalesOnline) || 0;
  (providersList || []).forEach((provider) => {
    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
    net += parseFloat(record[providerKey]) || 0;
  });
  return net;
}

/**
 * Week-to-date % vs budget: sum actual and budget only for open days where net actual sales > 0.
 */
function computeWtdActualVsBudgetVariance(dailyData, providersList) {
  if (!dailyData?.length) {
    return { percent: null, display: 'N/A', isNA: true, color: '#666' };
  }
  let actualWTD = 0;
  let budgetWTD = 0;
  for (const record of dailyData) {
    if (isDayClosedForWtd(record)) continue;
    const dayNet = getDayNetActualSalesForWtd(record, providersList);
    if (dayNet <= 0) continue;
    actualWTD += dayNet;
    budgetWTD += parseFloat(record.budgetedSales) || 0;
  }
  if (budgetWTD === 0) {
    return { percent: null, display: 'N/A', isNA: true, color: '#666' };
  }
  const pct = ((actualWTD - budgetWTD) / budgetWTD) * 100;
  return {
    percent: pct,
    display: pct.toFixed(1),
    isNA: false,
    color: pct < 0 ? '#ff4d4f' : '#52c41a'
  };
}

const SalesTable = ({ selectedDate, selectedYear, selectedMonth, weekDays = [], dashboardData = null, refreshDashboardData = null, dashboardLoading = false }) => {
  const navigate = useNavigate();
  const { canAccessReportCard } = useRestaurantRole();
  // Guidance hook for data guidance - safe to use even without provider (returns defaults)
  const { startDataGuidance, hasSeenDataGuidance, isDataGuidanceActive } = useGuidance();
  
  // Store integration
  const {
    saveDashboardData,
    loading: storeLoading,
    error: storeError,
    completeOnboardingData,
    loadExistingOnboardingData,
    restaurantGoals,
    getRestaurentGoal,
    checkWeeklyAverageData,
    submitWeeklyAverageData,
    weeklyAverageLoading,
    selectedLocationId,
    lastLoadedOnboardingLocationId,
  } = useStore();

  // True only when Zustand onboarding matches the currently selected location.
  // While false, do not treat reset defaults (online=false, providers=[]) as real config.
  const onboardingReadyForLocation = Boolean(
    selectedLocationId &&
      lastLoadedOnboardingLocationId != null &&
      String(lastLoadedOnboardingLocationId) === String(selectedLocationId)
  );

  const isOnBoardingCompleted = useStore((s) => s.isOnBoardingCompleted);
  const restaurantOnboardingData = useStore((s) => s.restaurantOnboardingData);
  const isSetupComplete =
    isOnBoardingCompleted === true ||
    restaurantOnboardingData?.restaurants?.[0]?.onboarding_complete === true ||
    restaurantOnboardingData?.data?.restaurants?.[0]?.onboarding_complete === true;
  const nextSetupRoute = useMemo(
    () => getNextIncompleteSetupRoute(restaurantOnboardingData),
    [restaurantOnboardingData]
  );

  const onboardingGateModalOpenRef = useRef(false);
  const showOnboardingRequiredModal = () => {
    if (onboardingGateModalOpenRef.current) return;
    onboardingGateModalOpenRef.current = true;

    Modal.confirm({
      title: 'Complete onboarding to continue',
      content:
        'To add actual weekly sales, please complete onboarding first so we can set up your restaurant details correctly.',
      okText: 'Complete onboarding',
      cancelText: 'Close',
      centered: true,
      maskClosable: true,
      onOk: () => navigate(nextSetupRoute),
      onCancel: () => {},
      afterClose: () => {
        onboardingGateModalOpenRef.current = false;
      },
    });
  };

  // Read provider amount from Sales Performance — supports name keys ("Door Dash")
  // and actual_sales_* keys used by some payloads.
  const readThirdPartyAmount = (salesPerformance, provider) => {
    if (!salesPerformance || !provider) return 0;
    const name = (provider.provider_name || '').toString().trim();
    const providerFieldName =
      provider.originalField ||
      `actual_sales_${name.toLowerCase().replace(/\s+/g, '_')}`;
    const tps = salesPerformance.third_party_sales;
    const fromTps =
      (tps && typeof tps === 'object'
        ? tps[providerFieldName] ?? tps[name] ?? tps[name.toLowerCase()]
        : undefined);
    const direct = salesPerformance?.[providerFieldName];
    return parseFloat(fromTps ?? direct) || 0;
  };

  // Get providers from onboarding data
  const getProviders = () => {
    if (!completeOnboardingData) return [];

    // Primary source: "Third Party" step (current onboarding model)
    const thirdPartyStep = completeOnboardingData['Third Party'];
    const thirdPartyProviders = Array.isArray(thirdPartyStep?.data?.providers)
      ? thirdPartyStep.data.providers
      : [];
    const isThirdPartyEnabled = thirdPartyStep?.data?.third_party === true || thirdPartyProviders.length > 0;

    // Backward compatibility: some older data stored providers under "Sales Channels"
    const salesChannelsStep = completeOnboardingData['Sales Channels'];
    const legacyProviders = Array.isArray(salesChannelsStep?.data?.providers)
      ? salesChannelsStep.data.providers
      : [];

    const merged = isThirdPartyEnabled ? [...thirdPartyProviders, ...legacyProviders] : legacyProviders;

    // Normalize and de-duplicate by provider_name
    const map = new Map();
    merged.forEach((p) => {
      const name = (p?.provider_name || p?.name || '').toString().trim();
      if (!name) return;
      map.set(name.toLowerCase(), {
        ...p,
        provider_name: name
      });
    });

    // Guard against bad provider config that can create duplicate columns:
    // These are core channels and should not appear as "providers".
    const RESERVED_PROVIDER_NAMES = new Set([
      'in store',
      'instore',
      'app/online',
      'app online',
      'apponline',
      'online',
      'from app',
      'from_app',
    ]);

    return Array.from(map.values()).filter((p) => {
      const n = (p?.provider_name || '').toString().trim().toLowerCase();
      return n && !RESERVED_PROVIDER_NAMES.has(n);
    });
  };

  // Get sales channels configuration from onboarding data
  const getSalesChannelsConfig = () => {
    if (!completeOnboardingData || !completeOnboardingData['Sales Channels'] || !completeOnboardingData['Sales Channels'].data) {
      return {
        in_store: true, // Default to true for backward compatibility
        online: false,
        from_app: false
      };
    }
    const salesChannelsData = completeOnboardingData['Sales Channels'].data;
    return {
      in_store: salesChannelsData.in_store !== undefined ? salesChannelsData.in_store : true,
      online: salesChannelsData.online || false,
      from_app: salesChannelsData.from_app || false
    };
  };

  const [providers, setProviders] = useState([]);
  // Stable list used for UI + calculations. Visibility SSOT = onboarding providers only.
  const [displayProviders, setDisplayProviders] = useState([]);
  const [salesChannelsConfig, setSalesChannelsConfig] = useState({
    in_store: true,
    online: false,
    from_app: false
  });
  // Last location whose onboarding was applied to local visibility state.
  const lastAppliedOnboardingLocationRef = useRef(null);

  // Prefer displayProviders once set from onboarding; never invent from API-only sales.
  const providerList = displayProviders.length > 0 ? displayProviders : providers;

  // Update providers and sales channels when onboarding is ready for this location.
  // While not ready, keep the last known columns. Forcing online:false / empty
  // providers here caused Close Day to stick on In-Store-only after a failed refresh.
  useEffect(() => {
    if (!onboardingReadyForLocation) {
      return;
    }
    const currentProviders = getProviders();
    const currentConfig = getSalesChannelsConfig();
    setProviders(currentProviders);
    setDisplayProviders(currentProviders);
    setSalesChannelsConfig(currentConfig);
    lastAppliedOnboardingLocationRef.current = selectedLocationId;
  }, [completeOnboardingData, onboardingReadyForLocation, selectedLocationId]);

  // Keep onboarding fresh for Close Day (mount, focus, location change).
  useEffect(() => {
    let isMounted = true;

    const refreshOnboarding = async (forceRefresh = false) => {
      try {
        await loadExistingOnboardingData?.(forceRefresh);
      } catch (_) {
        // Non-blocking: page should still work with cached onboarding data
      }
    };

    // Force when this location is not loaded yet (e.g. after location-change reset).
    refreshOnboarding(!onboardingReadyForLocation);

    const onFocus = () => {
      if (!isMounted) return;
      // Soft refresh on focus — avoid clobbering good columns when a forced
      // reload fails or returns a days-only Sales Channels payload.
      refreshOnboarding(!onboardingReadyForLocation);
    };

    const onLocationChanged = () => {
      if (!isMounted) return;
      refreshOnboarding(true);
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('growlio:location-changed', onLocationChanged);
    return () => {
      isMounted = false;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('growlio:location-changed', onLocationChanged);
    };
  }, [loadExistingOnboardingData, selectedLocationId, onboardingReadyForLocation]);

  // Function to check if a day should be closed based on restaurant goals.
  // API rule: days listed in restaurant_days are OPEN; missing days are CLOSED.
  const shouldDayBeClosed = (dayName) => {
    if (!restaurantGoals || !restaurantGoals.restaurant_days || !Array.isArray(restaurantGoals.restaurant_days)) {
      return false; // Default to open if no goals data
    }

    // Normalize day names for case-insensitive comparison
    // dayjs format('dddd') returns full day names like "Sunday", "Monday"
    // restaurant_days array contains capitalized day names like "Sunday", "Monday"
    // Make comparison case-insensitive to handle any format differences
    const normalizedDayName = dayName ? dayName.trim() : '';
    const normalizedRestaurantDays = restaurantGoals.restaurant_days.map(day => 
      day ? day.trim() : ''
    );

    // If day is listed, it's OPEN. Missing means CLOSED.
    const isOpen = normalizedRestaurantDays.some(openDay =>
      openDay.toLowerCase() === normalizedDayName.toLowerCase()
    );

    return !isOpen;
  };

  // Function to fetch restaurant goals - always fetch on component mount
  const hasFetchedGoalsRef = useRef(false);
  const fetchRestaurantGoals = async () => {
    // Always fetch on component mount to ensure fresh data
    // Reset ref when component unmounts to allow fresh fetch on remount
    if (hasFetchedGoalsRef.current) {
      // Only skip if we already fetched in this session
      // But still allow fetch if restaurant_days is missing
      const needsFetch = !restaurantGoals || !restaurantGoals.restaurant_days || !Array.isArray(restaurantGoals.restaurant_days);
      if (!needsFetch) {
        return;
      }
    }
    
    try {
      hasFetchedGoalsRef.current = true;
      const goalsData = await getRestaurentGoal();
      
      if (goalsData) {
        if (goalsData.restaurant_days && Array.isArray(goalsData.restaurant_days)) {
        } else {
        }
      } else {
        console.warn('⚠️ Restaurant goals API returned null');
      }
    } catch (error) {
      console.error('❌ Error fetching restaurant goals:', error);
      hasFetchedGoalsRef.current = false; // Allow retry on error
    }
  };

  // Fetch restaurant goals on component mount - always fetch on page load
  useEffect(() => {
    // Reset ref on mount to ensure fresh fetch
    hasFetchedGoalsRef.current = false;
    fetchRestaurantGoals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refetch restaurant goals when needed and reprocess data
  useEffect(() => {
    if (restaurantGoals && dashboardData) {
      // When restaurant goals are available, reprocess the dashboard data
      // to apply the restaurant days settings
      processDashboardData();
    }
  }, [restaurantGoals]);

  const [weeklyGoals, setWeeklyGoals] = useState({
    budgetedSales: 0,
    actualSalesInStore: 0,
    actualSalesAppOnline: 0,
    actualSalesOnline: 0,
    netSalesActual: 0,
    actualVsBudgetSales: 0,
    dailyTickets: 0,
    averageDailyTicket: 0,
    // Dynamic provider fields will be added here
  });

  // Separate state for weekly totals (calculated from daily data)
  const [weeklyTotals, setWeeklyTotals] = useState({
    budgetedSales: 0,
    actualSalesInStore: 0,
    actualSalesAppOnline: 0,
    actualSalesOnline: 0,
    netSalesActual: 0,
    actualVsBudgetSales: 0,
    dailyTickets: 0,
    averageDailyTicket: 0,
    // Dynamic provider fields will be added here
  });

  // const [weeklyTotals, setWeeklyTotals] = useState({
  //   salesBudget: 0,
  //   actualSalesInStore: 0,
  //   actualSalesAppOnline: 0,
  //   netSalesActual: 0,
  //   actualVsBudgetSales: 0,
  //   dailyTickets: 0,
  //   averageDailyTicket: 0,
  //   // Dynamic provider fields will be added here
  // });

  const [weeklyData, setWeeklyData] = useState([]);
  const wtdActualVsBudgetVariance = useMemo(
    () => computeWtdActualVsBudgetVariance(weeklyData[0]?.dailyData, providerList),
    [weeklyData, providerList]
  );
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingWeek, setEditingWeek] = useState(null);
  const [dataNotFound, setDataNotFound] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingPreviousWeek, setIsCheckingPreviousWeek] = useState(false);
  
  // Weekly average modal states
  const [isWeeklyAverageDataPopupVisible, setIsWeeklyAverageDataPopupVisible] = useState(false);
  const [weeklyAveragePopupData, setWeeklyAveragePopupData] = useState(null);
  const weeklyAverageModalShown = useRef(null);
  const [isAutoAverageLoading, setIsAutoAverageLoading] = useState(false);

  // Used in the "Last 3 Weeks" modal copy (previous 3 weeks relative to selectedDate)
  const calendarDateRange = selectedDate
    ? [
        dayjs(selectedDate).subtract(3, 'week').startOf('week'),
        dayjs(selectedDate).subtract(1, 'week').endOf('week'),
      ]
    : null;
  
  // Week warning modal states
  const [showWeekWarningModal, setShowWeekWarningModal] = useState(false);
  const [weekWarningData, setWeekWarningData] = useState(null);
  const [pendingModalAction, setPendingModalAction] = useState(null); // Store the action to execute after warning
  const [pendingActionType, setPendingActionType] = useState(null); // Store whether it's 'add' or 'edit'

  // Process dashboard data when it changes
  useEffect(() => {
    if (dashboardData) {
      processDashboardData();

      // Persist sales-entered marks for days with sales evidence (POS sync / prior saves)
      const evidencedDates = (dashboardData.daily_entries || [])
        .filter((entry) => hasSalesAmountEvidence(entry?.['Sales Performance']))
        .map((entry) => normalizeCloseOutDate(entry?.date))
        .filter(Boolean);
      if (evidencedDates.length > 0) {
        markSalesEnteredDates(evidencedDates);
      }
    } else {
      // Reset data when no dashboard data is available
      setWeeklyData([]);
      setWeeklyGoals({
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        netSalesActual: 0,
        actualVsBudgetSales: 0,
        dailyTickets: 0,
        averageDailyTicket: 0
      });
      setWeeklyTotals({
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        netSalesActual: 0,
        actualVsBudgetSales: 0,
        dailyTickets: 0,
        averageDailyTicket: 0
      });
      // setWeeklyTotals({
      //   salesBudget: 0,
      //   actualSalesInStore: 0,
      //   actualSalesAppOnline: 0,
      //   netSalesActual: 0,
      //   dailyTickets: 0,
      //   averageDailyTicket: 0
      // });
      setDataNotFound(true);
    }
  }, [dashboardData, weekDays]);

  // Ref to track if data guidance has been triggered for current data
  const dataGuidanceTriggeredRef = useRef(false);
  const lastWeeklyDataRef = useRef(null);

  // Ref to track if data guidance has been triggered when modal opens
  const modalDataGuidanceTriggeredRef = useRef(false);
  
  // Reset trigger ref if data guidance should be shown but isn't active
  useEffect(() => {
    const hasData = weeklyData.length > 0 && !areAllValuesZero(weeklyData);
    const shouldShowGuidance = hasData && 
      (hasSeenDataGuidance === false || hasSeenDataGuidance === null) &&
      !isModalVisible;
    
    if (shouldShowGuidance && !isDataGuidanceActive && dataGuidanceTriggeredRef.current) {
      const checkTimer = setTimeout(() => {
        if (!isDataGuidanceActive) {
          dataGuidanceTriggeredRef.current = false;
        }
      }, 8000);
      return () => clearTimeout(checkTimer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDataGuidanceActive, weeklyData, hasSeenDataGuidance, isModalVisible]);

  // Trigger data guidance when modal opens and data exists
  useEffect(() => {
    if (isModalVisible) {
      dataGuidanceTriggeredRef.current = false;
    }
    
    if (
      isModalVisible &&
      weeklyData.length > 0 && 
      !areAllValuesZero(weeklyData) &&
      (hasSeenDataGuidance === false || hasSeenDataGuidance === null) &&
      !modalDataGuidanceTriggeredRef.current
    ) {
      modalDataGuidanceTriggeredRef.current = true;
      
      const timer = setTimeout(async () => {
        await startDataGuidance(false, true);
        setTimeout(() => {
          if (!isDataGuidanceActive) {
            modalDataGuidanceTriggeredRef.current = false;
          }
        }, 8000); // Increased timeout to allow more time for modal elements to render
      }, 2500); // Increased delay to ensure modal content is fully rendered
      return () => clearTimeout(timer);
    } else if (!isModalVisible) {
      modalDataGuidanceTriggeredRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isModalVisible, weeklyData, hasSeenDataGuidance, isDataGuidanceActive]);

  // Trigger data guidance when data is present and user hasn't seen it (for non-modal elements)
  useEffect(() => {
    const hasData = weeklyData.length > 0 && !areAllValuesZero(weeklyData);
    const weeklyDataKey = JSON.stringify(weeklyData);
    const dataChanged = lastWeeklyDataRef.current !== weeklyDataKey && lastWeeklyDataRef.current !== null;
    
    if (
      hasData && 
      (hasSeenDataGuidance === false || hasSeenDataGuidance === null) &&
      !isModalVisible &&
      (!dataGuidanceTriggeredRef.current || dataChanged)
    ) {
      dataGuidanceTriggeredRef.current = true;
      lastWeeklyDataRef.current = weeklyDataKey;
      
      const timer = setTimeout(async () => {
        await startDataGuidance(false, true);
        setTimeout(() => {
          if (!isDataGuidanceActive) {
            dataGuidanceTriggeredRef.current = false;
          }
        }, 5000);
      }, 2000);
      return () => clearTimeout(timer);
    } else if (!hasData || hasSeenDataGuidance === true) {
      dataGuidanceTriggeredRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeklyData, hasSeenDataGuidance, isModalVisible, isDataGuidanceActive]);

  // Handle navigation context from Summary Dashboard - Auto-open sales modal
  useEffect(() => {
    const navigationContext = localStorage.getItem('dashboardNavigationContext');

    if (navigationContext) {
      try {
        const context = JSON.parse(navigationContext);

        // Check if this navigation came from Summary Dashboard and should open sales modal
        if (context.source === 'summary-dashboard' && context.shouldOpenSalesModal) {

          // Store the budgeted sales data for use in the modal
          if (context.budgetedSalesData) {
            localStorage.setItem('budgetedSalesData', JSON.stringify(context.budgetedSalesData));
          }

          // Wait for dashboard data to be processed before opening modal
          // The modal will be opened in the next useEffect after data is processed
        }
      } catch (error) {
        console.error('Error processing navigation context for sales modal:', error);
        localStorage.removeItem('dashboardNavigationContext');
      }
    }
  }, []); // Only run once on mount

  // Auto-open modal after dashboard data is processed
  useEffect(() => {
    const navigationContext = localStorage.getItem('dashboardNavigationContext');

    if (navigationContext && dashboardData !== null) {
      try {
        const context = JSON.parse(navigationContext);

        if (context.source === 'summary-dashboard' && context.shouldOpenSalesModal) {
          // Check if we have budgeted sales data from summary dashboard
          const budgetedSalesData = localStorage.getItem('budgetedSalesData');

          if (budgetedSalesData) {
            // We have budgeted sales data from summary dashboard, open in edit mode
            showEditWeeklyModal(weeklyData[0]);
            message.info('Editing sales data with budgeted sales from summary dashboard...');
          } else if (dataNotFound || areAllValuesZero(weeklyData)) {
            // No data exists, open in add mode
            showAddWeeklyModal();
            message.info('Adding sales data for the selected week...');
          } else {
            // Data exists, open in edit mode
            showEditWeeklyModal(weeklyData[0]);
            message.info('Editing existing sales data for the selected week...');
          }

          // Clear the navigation context after processing
          localStorage.removeItem('dashboardNavigationContext');
        }
      } catch (error) {
        console.error('Error auto-opening sales modal:', error);
        localStorage.removeItem('dashboardNavigationContext');
      }
    }
  }, [dashboardData, dataNotFound, weeklyData]);

  // Open Sales modal when Labor/COGS guide the user here (sales-first gate)
  useEffect(() => {
    const handleOpenSalesModal = () => {
      if (dashboardData === null) return;
      setTimeout(() => {
        if (dataNotFound || areAllValuesZero(weeklyData)) {
          showAddWeeklyModal();
        } else if (weeklyData[0]) {
          showEditWeeklyModal(weeklyData[0]);
        } else {
          showAddWeeklyModal();
        }
        message.info('Enter sales for this day before adding labor or COGS.');
      }, 100);
    };

    window.addEventListener(OPEN_SALES_MODAL_EVENT, handleOpenSalesModal);
    return () => window.removeEventListener(OPEN_SALES_MODAL_EVENT, handleOpenSalesModal);
  }, [dashboardData, dataNotFound, weeklyData]);

  // Recalculate weekly totals when weeklyData changes
  // useEffect(() => {
  //   if (weeklyData.length > 0) {
  //     calculateWeeklyTotalsFromData(weeklyData);
  //   }
  // }, [weeklyData]);

  // Helper function to check if all values in weeklyData are zeros
  const areAllValuesZero = (weeklyData) => {
    if (!weeklyData || weeklyData.length === 0) return true;

    return weeklyData.every(week => {
      if (!week.dailyData || week.dailyData.length === 0) return true;

      return week.dailyData.every(day => {
        const budgetedSales = parseFloat(day.budgetedSales) || 0;
        const actualSalesInStore = parseFloat(day.actualSalesInStore) || 0;
        const actualSalesAppOnline = parseFloat(day.actualSalesAppOnline) || 0;
        const actualSalesOnline = parseFloat(day.actualSalesOnline) || 0;
        const dailyTickets = ensureWholeNumberTickets(day.dailyTickets);
        const averageDailyTicket = parseFloat(day.averageDailyTicket) || 0;

        // Check dynamic provider fields
        const providerFields = providerList.map(provider => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          return parseFloat(day[providerKey]) || 0;
        });

        const allProviderFieldsZero = providerFields.every(field => field === 0);

        return budgetedSales === 0 &&
          actualSalesInStore === 0 &&
          actualSalesAppOnline === 0 &&
          actualSalesOnline === 0 &&
          dailyTickets === 0 &&
          averageDailyTicket === 0 &&
          allProviderFieldsZero;
      });
    });
  };

  // Helper function to calculate actual sales budget ratio
  const calculateActualSalesBudget = (budgetedSales, netSales) => {
    if (budgetedSales === 0) return 0;
    return ((netSales - budgetedSales) / budgetedSales) * 100;
  };

  // Helper function to calculate average daily ticket with decimal precision
  const calculateAverageDailyTicket = (netSales, dailyTickets) => {
    if (dailyTickets === 0) return 0;
    return Math.round(netSales / dailyTickets);
  };

  // Helper function to ensure daily tickets are always whole numbers
  // Daily tickets represent actual customer count and cannot be fractional
  const ensureWholeNumberTickets = (value) => {
    return Math.round(parseFloat(value) || 0);
  };

  // Helper function to handle daily tickets input change with validation
  const handleDailyTicketsChange = (value, setterFunction) => {
    // Keep empty while typing; do not coerce to 0 mid-keystroke (Windows/Chrome focus loss).
    const cleanValue = value.toString().replace(/[^0-9]/g, '');
    setterFunction(cleanValue === '' ? '' : parseInt(cleanValue, 10));
  };

  // Helper function to validate daily tickets input
  const validateDailyTicketsInput = (value) => {
    if (value === '' || value === null || value === undefined) return true;
    const numValue = parseFloat(value);
    return Number.isInteger(numValue) && numValue >= 0;
  };

  // Check if a day is closed (restaurant not open)
  const isDayClosed = (record) => {
    // Handle both boolean and integer values
    if (typeof record.restaurant_open === 'boolean') {
      return !record.restaurant_open;
    }
    return record.restaurant_open === 0;
  };

  // Check if a date is in the future (after today)
  const isFutureDate = (date) => {
    if (!date) return false;
    try {
      const recordDate = dayjs.isDayjs(date) ? date : dayjs(date);
      if (!recordDate.isValid()) return false;
      
      const today = dayjs().startOf('day');
      const recordDateStart = recordDate.startOf('day');
      
      // Return true if date is after today (tomorrow or later)
      return recordDateStart.isAfter(today);
    } catch (error) {
      console.error('Error checking future date:', error, date);
      return false;
    }
  };

  // Handle toggle changes in the main table
  const handleMainTableToggleChange = async (dayIndex, field, value, record) => {
    try {
      // Update the local state immediately for better UX
      const updatedWeeklyData = [...weeklyData];
      if (updatedWeeklyData[0] && updatedWeeklyData[0].dailyData) {
        updatedWeeklyData[0].dailyData[dayIndex] = {
          ...updatedWeeklyData[0].dailyData[dayIndex],
          [field]: value
        };
        setWeeklyData(updatedWeeklyData);
      }

      // Prepare the data for API update
      const currentWeekData = weeklyData[0];
      if (!currentWeekData || !currentWeekData.dailyData) {
        message.error('No weekly data found to update');
        return;
      }

      // Calculate week_start as Sunday of the week (API requires Sunday)
      const getWeekStartSunday = (date) => {
        if (!date) return null;
        const dateObj = dayjs.isDayjs(date) ? date : dayjs(date);
        return dateObj.startOf('week').format('YYYY-MM-DD'); // startOf('week') returns Sunday
      };
      
      const weekStartDate = weekDays.length > 0 
        ? weekDays[0].date 
        : selectedDate 
          ? selectedDate 
          : selectedYear && selectedMonth 
            ? dayjs(`${selectedYear}-${selectedMonth.toString().padStart(2, '0')}-01`)
            : null;
      
      const weekStartSunday = getWeekStartSunday(weekStartDate);
      
      // Sort daily data by date and ensure it starts from Sunday
      const sortedDailyData = [...currentWeekData.dailyData]
        .sort((a, b) => {
          const dateA = dayjs.isDayjs(a.date) ? a.date : dayjs(a.date);
          const dateB = dayjs.isDayjs(b.date) ? b.date : dayjs(b.date);
          return dateA.diff(dateB);
        })
        .filter(day => {
          // Only include days that belong to this week (Sunday to Saturday)
          const dayDate = dayjs.isDayjs(day.date) ? day.date : dayjs(day.date);
          const weekStart = dayjs(weekStartSunday).startOf('week');
          const weekEnd = dayjs(weekStartSunday).endOf('week');
          // Use diff() to check if date is within week range
          return dayDate.diff(weekStart) >= 0 && dayDate.diff(weekEnd) <= 0;
        });
      
      // Ensure we have exactly 7 days starting from Sunday
      const weekStartDateObj = dayjs(weekStartSunday);
      const completeDailyData = [];
      for (let i = 0; i < 7; i++) {
        const targetDate = weekStartDateObj.add(i, 'day');
        const existingDay = sortedDailyData.find(d => {
          const dayDate = dayjs.isDayjs(d.date) ? d.date : dayjs(d.date);
          return dayDate.format('YYYY-MM-DD') === targetDate.format('YYYY-MM-DD');
        });
        
        if (existingDay) {
          completeDailyData.push(existingDay);
        } else {
          // Create a default day entry for missing days
          const dayName = targetDate.format('dddd');
          completeDailyData.push({
            date: targetDate,
            dayName: dayName,
            budgetedSales: 0,
            actualSalesInStore: 0,
            actualSalesAppOnline: 0,
            actualSalesOnline: 0,
            dailyTickets: 0,
            averageDailyTicket: 0,
            restaurant_open: shouldDayBeClosed(dayName) ? 0 : 1
          });
        }
      }
      
      // Create the transformed data for API
      const transformedData = {
        week_start: weekStartSunday,
        section: "Sales Performance",
        section_data: {
          weekly: {
            sales_budget: roundToCents(weeklyGoals.budgetedSales || 0),
            actual_sales_in_store: roundToCents(weeklyGoals.actualSalesInStore || 0),
            actual_sales_app_online: roundToCents(weeklyGoals.actualSalesAppOnline || 0),
            actual_sales_online: roundToCents(weeklyGoals.actualSalesOnline || 0),
            net_sales_actual: roundToCents(weeklyGoals.netSalesActual || 0),
            actual_vs_budget_sales: (() => {
              const wtdVar = computeWtdActualVsBudgetVariance(completeDailyData, providerList);
              return wtdVar.percent != null ? wtdVar.percent : 0;
            })(),
            daily_tickets: ensureWholeNumberTickets(weeklyGoals.dailyTickets),
            average_daily_ticket: Math.round(weeklyGoals.averageDailyTicket || 0),
            // Add dynamic provider fields to weekly data
            ...providerList.reduce((acc, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = roundToCents(weeklyGoals[providerKey] || 0);
              return acc;
            }, {})
          },
          daily: completeDailyData.map(day => {
            const dailyData = {
              date: day.date.format('YYYY-MM-DD'),
              day: day.dayName.charAt(0).toUpperCase() + day.dayName.slice(1),
              sales_budget: roundToCents(day.budgetedSales),
              actual_sales_in_store: roundToCents(day.actualSalesInStore),
              actual_sales_app_online: roundToCents(day.actualSalesAppOnline),
              actual_sales_online: roundToCents(day.actualSalesOnline),
              daily_tickets: ensureWholeNumberTickets(day.dailyTickets),
              average_daily_ticket: Math.round(parseFloat(day.averageDailyTicket) || 0),
              restaurant_open: (() => {
                const dayValue = day.restaurant_open;
                // Ensure we always send integer values (0 or 1)
                if (typeof dayValue === 'boolean') {
                  return dayValue ? 1 : 0;
                }
                if (dayValue === null || dayValue === undefined || dayValue === false) {
                  return 0;
                }
                if (typeof dayValue === 'string') {
                  return dayValue.toLowerCase() === 'true' || dayValue === '1' ? 1 : 0;
                }
                return dayValue !== 0 ? 1 : 0;
              })(),
              // Add dynamic provider fields to daily data
              ...providerList.reduce((acc, provider) => {
                const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = roundToCents(day[providerKey]);
                return acc;
              }, {})
            };

            // Calculate net sales actual including dynamic providers
            const baseSales = (parseFloat(day.actualSalesInStore) || 0) +
              (parseFloat(day.actualSalesAppOnline) || 0) +
              (parseFloat(day.actualSalesOnline) || 0);
            const providerSales = providerList.reduce((sum, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              return sum + (parseFloat(day[providerKey]) || 0);
            }, 0);
            dailyData.net_sales_actual = roundToCents(baseSales + providerSales);

            return dailyData;
          })
        }
      };

      // Save to API
      await saveDashboardData(transformedData);

      // Show success message
      message.success(`Day ${value === 1 ? 'opened' : 'closed'} successfully!`);

      // Refresh dashboard data
      if (refreshDashboardData) {
        await refreshDashboardData();
      }
    } catch (error) {
      console.error('Error updating restaurant open/closed status:', error);
      message.error(`Failed to update day status: ${error.message}`);

      // Revert the local state change on error
      const revertedWeeklyData = [...weeklyData];
      if (revertedWeeklyData[0] && revertedWeeklyData[0].dailyData) {
        revertedWeeklyData[0].dailyData[dayIndex] = {
          ...revertedWeeklyData[0].dailyData[dayIndex],
          [field]: record[field]
        };
        setWeeklyData(revertedWeeklyData);
      }
    }
  };

  // Process dashboard data to extract sales information
  const processDashboardData = () => {
    if (!dashboardData) {
      setDataNotFound(true);
      return;
    }

    setDataNotFound(false);

    // Visibility SSOT = onboarding Third Party providers only.
    // API sales amounts fill values for those providers but must not invent/show columns when OFF.
    const configuredProviders = onboardingReadyForLocation
      ? (Array.isArray(providers) ? providers : [])
      : (Array.isArray(displayProviders) && displayProviders.length > 0
          ? displayProviders
          : (Array.isArray(providers) ? providers : []));

    const configuredMap = new Map();
    configuredProviders.forEach((p) => {
      const name = (p?.provider_name || '').toString().trim();
      if (!name) return;
      configuredMap.set(name.toLowerCase(), { ...p, provider_name: name });
    });

    const mergedProviders = Array.from(configuredMap.values());
    if (onboardingReadyForLocation) {
      setDisplayProviders(mergedProviders);
    }

    // Load weekly goals from the Sales Performance section
    if (dashboardData['Sales Performance']) {
      const salesPerformance = dashboardData['Sales Performance'];
      const goals = {
        budgetedSales: parseFloat(salesPerformance.sales_budget) || 0,
        actualSalesInStore: parseFloat(salesPerformance.actual_sales_in_store) || 0,
        actualSalesAppOnline: parseFloat(salesPerformance.actual_sales_app_online) || 0,
        actualSalesOnline: parseFloat(salesPerformance.actual_sales_online) || 0,
        netSalesActual: parseFloat(salesPerformance.net_sales_actual) || 0,
        actualVsBudgetSales: parseFloat(salesPerformance.actual_vs_budget_sales) || 0,
        dailyTickets: ensureWholeNumberTickets(salesPerformance.daily_tickets),
        averageDailyTicket: parseFloat(salesPerformance.average_daily_ticket) || 0
      };

      // Add dynamic provider fields to goals from third_party_sales object
      mergedProviders.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        goals[providerKey] = readThirdPartyAmount(salesPerformance, provider);
      });

      setWeeklyGoals(goals);
    }

    // Extract all daily entries into one consolidated table
    const allDailyEntries = dashboardData.daily_entries?.map((entry) => {
      const dailyData = {
        key: `day-${entry.date}`,
        date: dayjs(entry.date),
        dayName: dayjs(entry.date).format('dddd'),
        budgetedSales: entry['Sales Performance']?.sales_budget || 0,
        actualSalesInStore: entry['Sales Performance']?.actual_sales_in_store || 0,
        actualSalesAppOnline: entry['Sales Performance']?.actual_sales_app_online || 0,
        actualSalesOnline: entry['Sales Performance']?.actual_sales_online || 0,
        actualVsBudgetSales: entry['Sales Performance']?.actual_vs_budget_sales || 0,
        dailyTickets: ensureWholeNumberTickets(entry['Sales Performance']?.daily_tickets),
        averageDailyTicket: entry['Sales Performance']?.average_daily_ticket || 0,
        salesBasis: entry['Sales Performance']?.sales_basis || '',
        manualOverride: Boolean(entry['Sales Performance']?.manual_override),
        salesTax: entry['Sales Performance']?.sales_tax,
        tips: entry['Sales Performance']?.tips,
        discounts: entry['Sales Performance']?.discounts,
        refunds: entry['Sales Performance']?.refunds,
        serviceCharges: entry['Sales Performance']?.service_charges,
        restaurant_open: (() => {
          const value = entry['Sales Performance']?.restaurant_open;
          // Handle both boolean and integer values
          if (typeof value === 'boolean') {
            return value ? 1 : 0;
          }
          // Handle null, undefined, or falsy values
          if (value === null || value === undefined || value === false) {
            return 0;
          }
          // Handle string values
          if (typeof value === 'string') {
            return value.toLowerCase() === 'true' || value === '1' ? 1 : 0;
          }
          // Handle numeric values
          return value !== 0 ? 1 : 0;
        })() // Default to 1 (open) if not specified
      };

      // Add dynamic provider fields to daily data from third_party_sales object
      mergedProviders.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        dailyData[providerKey] = readThirdPartyAmount(
          entry['Sales Performance'] || {},
          provider
        );
      });

      return dailyData;
    }) || [];

    // If weekDays are provided, use them to create the daily data structure
    let dailyData = allDailyEntries;
    if (weekDays.length > 0) {
      // Create daily data structure based on weekDays
      dailyData = weekDays.map((day) => {
        // Find existing entry for this day
        const existingEntry = allDailyEntries.find(entry =>
          entry.date.format('YYYY-MM-DD') === day.date.format('YYYY-MM-DD')
        );

        const defaultData = {
          key: `day-${day.date.format('YYYY-MM-DD')}`,
          date: day.date,
          dayName: day.dayName,
          budgetedSales: 0,
          actualSalesInStore: 0,
          actualSalesAppOnline: 0,
          actualSalesOnline: 0,
          actualVsBudgetSales: 0,
          dailyTickets: 0,
          averageDailyTicket: 0,
          restaurant_open: (() => {
            // If we have existing data, use it and convert if needed
            if (existingEntry?.restaurant_open !== undefined) {
              const value = existingEntry.restaurant_open;
              // Handle both boolean and integer values
              if (typeof value === 'boolean') {
                return value ? 1 : 0;
              }
              // Handle null, undefined, or falsy values
              if (value === null || value === undefined || value === false) {
                return 0;
              }
              // Handle string values
              if (typeof value === 'string') {
                return value.toLowerCase() === 'true' || value === '1' ? 1 : 0;
              }
              // Handle numeric values
              return value !== 0 ? 1 : 0;
            }

            // Check restaurant goals to determine if this day should be closed
            const shouldBeClosed = shouldDayBeClosed(day.dayName);
            return shouldBeClosed ? 0 : 1; // 0 for closed, 1 for open
          })()
        };

        // Add dynamic provider fields to default data
        mergedProviders.forEach(provider => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          defaultData[providerKey] = 0;
        });

        return existingEntry || defaultData;
      });
    } else {
      // If no weekDays provided, use all daily entries or generate default structure
      dailyData = allDailyEntries.length > 0 ? allDailyEntries : [];
    }

    const weekStartDate = weekDays.length > 0 ? weekDays[0].date : selectedDate;

    setWeeklyData([{
      id: 'consolidated-week',
      weekTitle: 'Actual Weekly Sales ',
      startDate: weekStartDate,
      dailyData: dailyData
    }]);

    // Calculate weekly totals from daily data
    if (dailyData.length > 0) {
      const calculatedTotals = dailyData.reduce((acc, record) => {
        acc.budgetedSales += parseFloat(record.budgetedSales) || 0;
        acc.actualSalesInStore += parseFloat(record.actualSalesInStore) || 0;
        acc.actualSalesAppOnline += parseFloat(record.actualSalesAppOnline) || 0;
        acc.actualSalesOnline += parseFloat(record.actualSalesOnline) || 0;
        acc.dailyTickets += ensureWholeNumberTickets(record.dailyTickets);

        // Add dynamic provider totals
        providerList.forEach(provider => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          if (!acc[providerKey]) acc[providerKey] = 0;
          acc[providerKey] += parseFloat(record[providerKey]) || 0;
        });

        return acc;
      }, {
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        dailyTickets: 0,
        ...providerList.reduce((acc, provider) => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          acc[providerKey] = 0;
          return acc;
        }, {})
      });

      // Calculate net sales actual total (including dynamic providers)
      const allSalesFields = ['actualSalesInStore', 'actualSalesAppOnline', 'actualSalesOnline'];
      providerList.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        allSalesFields.push(providerKey);
      });
      calculatedTotals.netSalesActual = allSalesFields.reduce((sum, field) => sum + calculatedTotals[field], 0);

      // Calculate average daily ticket
      calculatedTotals.averageDailyTicket = calculatedTotals.dailyTickets > 0
        ? calculateAverageDailyTicket(calculatedTotals.netSalesActual, calculatedTotals.dailyTickets)
        : 0;

      const wtdVar = computeWtdActualVsBudgetVariance(dailyData, mergedProviders);
      calculatedTotals.actualVsBudgetSales = wtdVar.percent != null ? wtdVar.percent : 0;

      setWeeklyTotals(calculatedTotals);

      if (dashboardData['Sales Performance']) {
        setWeeklyGoals((prev) => ({
          ...prev,
          actualVsBudgetSales: calculatedTotals.actualVsBudgetSales
        }));
      }
    }
  };





  // Helper function to check week status and show warning if needed
  const checkWeekStatusAndShowWarning = async (weekStartDate, onConfirm, actionType = 'add') => {
    if (!weekStartDate) {
      message.warning('Please select a date first.');
      return;
    }
    
    const weekStatus = CalendarHelpers.getWeekStatus(weekStartDate);
    
    // Block future weeks on Close Out Your Day(s) page - users cannot add data to future days
    if (weekStatus.isFutureWeek) {
      message.error('Cannot add data to future weeks. Please select a current or past week.');
      return;
    }
    
    const showPastWeekWarningThenConfirm = () => {
      if (!weekStatus.isCurrentWeek && weekStatus.isPastWeek) {
        setWeekWarningData({
          isPastWeek: weekStatus.isPastWeek,
          isFutureWeek: weekStatus.isFutureWeek,
          weekStart: weekStatus.weekStart,
          weekEnd: weekStatus.weekEnd,
          currentWeekStart: weekStatus.currentWeekStart,
          currentWeekEnd: weekStatus.currentWeekEnd,
          daysDifference: weekStatus.daysDifference
        });
        setPendingModalAction(() => onConfirm);
        setPendingActionType(actionType);
        setShowWeekWarningModal(true);
        return;
      }
      onConfirm();
    };

    // Current week only — warn if the immediately previous week is still incomplete
    await maybeWarnPreviousWeekIncomplete({
      weekStartDate,
      onProceed: showPastWeekWarningThenConfirm,
    });
  };

  // Handle weekly data modal - Directly open modal without checking for weekly average data
  const showAddWeeklyModal = async () => {
    if (isCheckingPreviousWeek) return;
    if (!isSetupComplete) {
      showOnboardingRequiredModal();
      return;
    }
    if (!selectedDate) {
      message.warning('Please select a date first.');
      return;
    }
    
    const weekStartDate = weekDays.length > 0 ? weekDays[0].date : selectedDate;
    
    setIsCheckingPreviousWeek(true);
    try {
      // Check week status and show warning if needed
      await checkWeekStatusAndShowWarning(weekStartDate, () => {
        setEditingWeek(null);
        setIsEditMode(false);
        setIsModalVisible(true);
      });
    } finally {
      setIsCheckingPreviousWeek(false);
    }
  };

  const showEditWeeklyModal = async (weekData) => {
    if (isCheckingPreviousWeek) return;
    // Get week start date from weekData or selectedDate
    const weekStartDate = weekData?.startDate || 
                         (weekDays.length > 0 ? weekDays[0].date : selectedDate);
    
    setIsCheckingPreviousWeek(true);
    try {
      // Ensure restaurant goals are fetched before opening modal
      // This ensures restaurant_days from API are available when generating daily data
      await fetchRestaurantGoals();
      
      // Check week status and show warning if needed
      await checkWeekStatusAndShowWarning(weekStartDate, () => {
        setEditingWeek(weekData);
        setIsEditMode(true);
        setIsModalVisible(true);
      }, 'edit');
    } finally {
      setIsCheckingPreviousWeek(false);
    }
  };
  
  // Handle week warning modal confirmation
  const handleWeekWarningConfirm = () => {
    setShowWeekWarningModal(false);
    if (pendingModalAction) {
      pendingModalAction();
      setPendingModalAction(null);
    }
    setPendingActionType(null);
    setWeekWarningData(null);
  };
  
  // Handle week warning modal cancellation
  const handleWeekWarningCancel = () => {
    setShowWeekWarningModal(false);
    setPendingModalAction(null);
    setPendingActionType(null);
    setWeekWarningData(null);
  };

  const closeModal = () => {
    setIsModalVisible(false);
    setEditingWeek(null);
    setIsEditMode(false);
  };

  // Handle weekly average data popup actions
  const applyAutoAverage = async () => {
    try {
      if (selectedDate) {
        const weekStartDate = dayjs(selectedDate).startOf('week');
        const startDate = weekStartDate.format('YYYY-MM-DD');
        const endDate = weekStartDate.endOf('week').format('YYYY-MM-DD');
        const dateRangeKey = `${startDate}-${endDate}`;
        
        // Set loading state
        setIsAutoAverageLoading(true);
        
        // Close modal immediately to prevent duplicate clicks
        setIsWeeklyAverageDataPopupVisible(false);
        
        // Submit the previous 3 weeks data via POST API (same endpoint)
        const response = await submitWeeklyAverageData(null, startDate, endDate, {
          use_previous_data: true
        });
        
        // Check if API response indicates success
        // API response format: {"message": "Processed 1 weekly entries.", "entries": [...]}
        const isSuccess = response && 
                         (response.message?.includes('Processed') || 
                          response.entries?.length > 0);
        
        if (isSuccess && response.entries && response.entries.length > 0) {
          // Extract week_start from the response
          const createdEntry = response.entries[0];
          const responseWeekStart = createdEntry.week_start;
          
          // Mark as shown so it doesn't show again
          weeklyAverageModalShown.current = dateRangeKey;
          
          message.success('Previous 3 weeks data applied successfully! 🎉');
          
          // Wait a moment for the backend to process, then fetch the dashboard data for the created week
          setTimeout(async () => {
            // If we have the week_start from response, refresh with that specific week
            if (responseWeekStart && refreshDashboardData) {
              // Give backend a moment to fully process the data
              await new Promise(resolve => setTimeout(resolve, 500));
              
              // Refresh dashboard data multiple times to ensure data is loaded
              await refreshDashboardData();
              
              // Wait a bit more and refresh again
              await new Promise(resolve => setTimeout(resolve, 300));
              await refreshDashboardData();
              
              // One more refresh to be sure
              await new Promise(resolve => setTimeout(resolve, 200));
              await refreshDashboardData();
            } else if (refreshDashboardData) {
              // Fallback: refresh with current selected date
              await refreshDashboardData();
            }
            
            // Open the sales modal to show the auto-filled data
            setEditingWeek(null);
            setIsEditMode(false);
            setIsModalVisible(true);
            
            // Clear loading state after data is populated
            setIsAutoAverageLoading(false);
          }, 800);
        } else {
          throw new Error('Unexpected response format');
        }
      }
    } catch (error) {
      console.error('Error using auto average:', error);
      message.error('Failed to apply previous data. Please try again.');
      // Clear loading state on error
      setIsAutoAverageLoading(false);
      // Re-open modal on error so user can try again
      setIsWeeklyAverageDataPopupVisible(true);
    }
  };

  const handleAutoAverage = async () => {
    if (!selectedDate) return;
    setIsWeeklyAverageDataPopupVisible(false);
    await maybeWarnPreviousWeekIncomplete({
      weekStartDate: dayjs(selectedDate).startOf('week'),
      onProceed: applyAutoAverage,
    });
  };

  const handleManualEntry = async () => {
    setIsWeeklyAverageDataPopupVisible(false);

    const weekStartDate = weekDays.length > 0 ? weekDays[0].date : selectedDate;
    await checkWeekStatusAndShowWarning(weekStartDate, () => {
      setEditingWeek(null);
      setIsEditMode(false);
      setIsModalVisible(true);
    });
  };

  const handleCloseWeeklyAverageDataPopup = () => {
    setIsWeeklyAverageDataPopupVisible(false);
    // Return to week selection state without making changes
    setWeeklyAveragePopupData(null);
    // Clear loading state if modal is closed
    setIsAutoAverageLoading(false);
  };

  const handleWeeklySubmit = async (weekData, touchedDates = []) => {
    try {
      setIsSubmitting(true);

      if (!weekData || !weekData.dailyData) {
        message.warning('No weekly data to save. Please add weekly Sales data first.');
        return;
      }

      if (editingWeek) {
        // Edit existing week
        setWeeklyData(prev => prev.map(week =>
          week.id === editingWeek.id ? { ...weekData, id: week.id } : week
        ));
      } else {
        // Add new week
        const newWeek = {
          ...weekData,
          id: Date.now(),
          weekNumber: weeklyData.length + 1
        };
        setWeeklyData(prev => [...prev, newWeek]);
      }

      // Update weekly totals from the modal data (this will update the right sidebar)
      if (weekData.weeklyTotals) {
        setWeeklyTotals({
          budgetedSales: weekData.weeklyTotals.budgetedSales || 0,
          actualSalesInStore: weekData.weeklyTotals.actualSalesInStore || 0,
          actualSalesAppOnline: weekData.weeklyTotals.actualSalesAppOnline || 0,
          actualSalesOnline: weekData.weeklyTotals.actualSalesOnline || 0,
          netSalesActual: weekData.weeklyTotals.netSalesActual || 0,
          actualVsBudgetSales: weekData.weeklyTotals.actualVsBudgetSales || 0,
          dailyTickets: weekData.weeklyTotals.dailyTickets || 0,
          averageDailyTicket: weekData.weeklyTotals.averageDailyTicket || 0,
          ...providerList.reduce((acc, provider) => {
            const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
            acc[providerKey] = weekData.weeklyTotals[providerKey] || 0;
            return acc;
          }, {})
        });
      }

      // Use the weekly totals from the modal data
      const weeklyTotals = weekData.weeklyTotals || {
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        netSalesActual: 0,
        actualVsBudgetSales: 0,
        dailyTickets: 0,
        averageDailyTicket: 0
      };

      // Calculate final totals for this week
      const finalTotals = {
        budgetedSales: weeklyTotals.budgetedSales,
        actualSalesInStore: weeklyTotals.actualSalesInStore,
        actualSalesAppOnline: weeklyTotals.actualSalesAppOnline,
        actualSalesOnline: weeklyTotals.actualSalesOnline,
        netSalesActual: weeklyTotals.netSalesActual || (weeklyTotals.actualSalesInStore + weeklyTotals.actualSalesAppOnline + weeklyTotals.actualSalesOnline),
        actualVsBudgetSales: weeklyTotals.actualVsBudgetSales || 0,
        dailyTickets: weeklyTotals.dailyTickets,
        averageDailyTicket: weeklyTotals.averageDailyTicket
      };

      // Calculate week_start as Sunday of the week (API requires Sunday)
      const getWeekStartSunday = (date) => {
        if (!date) return null;
        const dateObj = dayjs.isDayjs(date) ? date : dayjs(date);
        return dateObj.startOf('week').format('YYYY-MM-DD'); // startOf('week') returns Sunday
      };
      
      const weekStartDate = weekDays.length > 0 
        ? weekDays[0].date 
        : selectedDate 
          ? selectedDate 
          : selectedYear && selectedMonth 
            ? dayjs(`${selectedYear}-${selectedMonth.toString().padStart(2, '0')}-01`)
            : null;
      
      // Calculate the Sunday of the week for week_start
      const weekStartSunday = getWeekStartSunday(weekStartDate);
      
      // Sort daily data by date and ensure it starts from Sunday
      // Filter and sort to ensure we have exactly 7 days starting from Sunday
      const sortedDailyData = [...weekData.dailyData]
        .sort((a, b) => {
          const dateA = dayjs.isDayjs(a.date) ? a.date : dayjs(a.date);
          const dateB = dayjs.isDayjs(b.date) ? b.date : dayjs(b.date);
          return dateA.diff(dateB);
        })
        .filter(day => {
          // Only include days that belong to this week (Sunday to Saturday)
          const dayDate = dayjs.isDayjs(day.date) ? day.date : dayjs(day.date);
          const weekStart = dayjs(weekStartSunday).startOf('week');
          const weekEnd = dayjs(weekStartSunday).endOf('week');
          // Use diff() to check if date is within week range
          return dayDate.diff(weekStart) >= 0 && dayDate.diff(weekEnd) <= 0;
        });
      
      // If we don't have 7 days starting from Sunday, generate missing days
      const weekStartDateObj = dayjs(weekStartSunday);
      const completeDailyData = [];
      for (let i = 0; i < 7; i++) {
        const targetDate = weekStartDateObj.add(i, 'day');
        const existingDay = sortedDailyData.find(d => {
          const dayDate = dayjs.isDayjs(d.date) ? d.date : dayjs(d.date);
          return dayDate.format('YYYY-MM-DD') === targetDate.format('YYYY-MM-DD');
        });
        
        if (existingDay) {
          completeDailyData.push(existingDay);
        } else {
          // Create a default day entry for missing days
          const dayName = targetDate.format('dddd');
          completeDailyData.push({
            date: targetDate,
            dayName: dayName,
            budgetedSales: 0,
            actualSalesInStore: 0,
            actualSalesAppOnline: 0,
            actualSalesOnline: 0,
            dailyTickets: 0,
            averageDailyTicket: 0,
            restaurant_open: shouldDayBeClosed(dayName) ? 0 : 1
          });
        }
      }

      const wtdSubmit = computeWtdActualVsBudgetVariance(completeDailyData, providerList);
      finalTotals.actualVsBudgetSales = wtdSubmit.percent != null ? wtdSubmit.percent : 0;
      
      // Transform data to API format - only save the current week's daily data
      const transformedData = {
        week_start: weekStartSunday,
        section: "Sales Performance",
        section_data: {
          weekly: {
            sales_budget: roundToCents(finalTotals.budgetedSales),
            actual_sales_in_store: roundToCents(finalTotals.actualSalesInStore),
            actual_sales_app_online: roundToCents(finalTotals.actualSalesAppOnline),
            actual_sales_online: roundToCents(finalTotals.actualSalesOnline || 0),
            net_sales_actual: roundToCents(finalTotals.netSalesActual),
            actual_vs_budget_sales: finalTotals.actualVsBudgetSales || 0,
            daily_tickets: finalTotals.dailyTickets || 0,
            average_daily_ticket: Math.round(finalTotals.averageDailyTicket || 0),
            // Add dynamic provider fields to weekly data
            ...providerList.reduce((acc, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = roundToCents(finalTotals[providerKey] || 0);
              return acc;
            }, {})
          },
          daily: completeDailyData.map(day => {
            const dailyData = {
              date: day.date.format('YYYY-MM-DD'),
              day: day.dayName.charAt(0).toUpperCase() + day.dayName.slice(1), // Capitalize first letter
              sales_budget: roundToCents(day.budgetedSales),
              actual_sales_in_store: roundToCents(day.actualSalesInStore),
              actual_sales_app_online: roundToCents(day.actualSalesAppOnline),
              actual_sales_online: roundToCents(day.actualSalesOnline),
              daily_tickets: ensureWholeNumberTickets(day.dailyTickets),
              average_daily_ticket: Math.round(parseFloat(day.averageDailyTicket) || 0),
              restaurant_open: (() => {
                const value = day.restaurant_open;
                // Ensure we always send integer values (0 or 1)
                if (typeof value === 'boolean') {
                  return value ? 1 : 0;
                }
                if (value === null || value === undefined || value === false) {
                  return 0;
                }
                if (typeof value === 'string') {
                  return value.toLowerCase() === 'true' || value === '1' ? 1 : 0;
                }
                return value !== 0 ? 1 : 0;
              })(), // Include the restaurant open/closed status
              // Add dynamic provider fields to daily data
              ...providerList.reduce((acc, provider) => {
                const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = roundToCents(day[providerKey]);
                return acc;
              }, {})
            };

            // Calculate net sales actual including dynamic providers
            const baseSales = (parseFloat(day.actualSalesInStore) || 0) +
              (parseFloat(day.actualSalesAppOnline) || 0) +
              (parseFloat(day.actualSalesOnline) || 0);
            const providerSales = providerList.reduce((sum, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              return sum + (parseFloat(day[providerKey]) || 0);
            }, 0);
            dailyData.net_sales_actual = roundToCents(baseSales + providerSales);

            return dailyData;
          })
        }
      };

      const beforeFingerprints = captureCloseOutFingerprintsBeforeSave();
      await saveDashboardData(transformedData);

      // Frontend sales-entered marks (supports $0 days via touched dates)
      const enteredDates = collectSalesEnteredDatesFromFormDays(completeDailyData, touchedDates);
      markSalesEnteredDates(enteredDates);

      // Show success message
      message.success(isEditMode ? 'Sales data updated successfully!' : 'Sales data saved successfully!');

      // Refresh before sequential prompt / close-out check so completeness uses fresh data
      if (refreshDashboardData) {
        await refreshDashboardData();
      } else {
        await processDashboardData();
      }

      // Keep Sales date changes in the session; notify only when this chain ends
      recordCloseOutSessionChanges(beforeFingerprints, 'sales');

      // Show confirmation popup asking if user wants to add COGS data
      Modal.confirm({
        title: '🎉 Sales Data Saved Successfully!',
        content: (
          <div>
            <p>Your sales performance data has been saved successfully.</p>
            <p style={{ marginTop: '8px', fontWeight: 'bold', color: '#1890ff' }}>
            Would you like to add Any COGS (Cost Of Goods Sold) Invoices?
            </p>
          </div>
        ),
        okText: 'Yes, Add COGS Invoices',
        cancelText: 'No, Later',
        okType: 'primary',
        onOk: () => {
          // Close the sales modal first — session kept for COGS/Labor
          setIsModalVisible(false);
          setEditingWeek(null);
          setIsEditMode(false);


          // Trigger COGS modal opening by dispatching a custom event
          const weekStartDate = weekDays.length > 0 ? weekDays[0].date.format('YYYY-MM-DD') : selectedDate ? selectedDate.format('YYYY-MM-DD') : selectedYear && selectedMonth ? dayjs(`${selectedYear}-${selectedMonth.toString().padStart(2, '0')}-01`).format('YYYY-MM-DD') : null;

          const event = new CustomEvent('openCogsModal', {
            detail: {
              weekStartDate: weekStartDate
            }
          });
          window.dispatchEvent(event);
        },
        onCancel: () => {
          // Chain ended — summarize all session dates (Sales + any earlier)
          setIsModalVisible(false);
          setEditingWeek(null);
          setIsEditMode(false);
          flushCloseOutSessionNotification({
            navigate,
            beforeFingerprints,
            canAccessReportCard,
          });
        }
      });

      // Trigger data guidance after data is saved (if user hasn't seen it yet)
      if (hasSeenDataGuidance === false || hasSeenDataGuidance === null) {
        // Reset trigger refs to allow guidance to show again after data is added
        dataGuidanceTriggeredRef.current = false;
        modalDataGuidanceTriggeredRef.current = false;
        lastWeeklyDataRef.current = null;
        
        setTimeout(() => {
          startDataGuidance(false, true);
        }, 2000); // Increased delay to ensure DOM is ready
      }
    } catch (error) {
      console.error('Error in handleWeeklySubmit:', error);
      message.error(`Failed to ${isEditMode ? 'update' : 'save'} sales data: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };





  // Generate 7 days of data starting from a given date
  // Always starts from Sunday of the week (API requires week_start to be Sunday)
  const generateDailyData = (startDate) => {
    // Ensure we always start from Sunday of the week
    const weekStartSunday = dayjs(startDate).startOf('week'); // startOf('week') returns Sunday
    
    const days = [];
    for (let i = 0; i < 7; i++) {
      const currentDate = weekStartSunday.add(i, 'day');
      const dayName = currentDate.format('dddd');

      // Check restaurant goals to determine if this day should be closed
      const shouldBeClosed = shouldDayBeClosed(dayName);

      const dayData = {
        key: `day-${currentDate.format('YYYY-MM-DD')}`,
        date: currentDate,
        dayName: dayName,
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        dailyTickets: 0,
        averageDailyTicket: 0,
        restaurant_open: shouldBeClosed ? 0 : 1 // Use restaurant goals to set open/closed status
      };

      // Add dynamic provider fields
      providerList.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        dayData[providerKey] = 0;
      });

      days.push(dayData);
    }
    return days;
  };

  // Return a day object with all value fields set to 0 (for closed days).
  const zeroDayValues = (day) => {
    const zeroed = {
      ...day,
      restaurant_open: 0,
      budgetedSales: 0,
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      dailyTickets: 0,
      averageDailyTicket: 0
    };
    providerList.forEach(provider => {
      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
      zeroed[providerKey] = 0;
    });
    return zeroed;
  };

  // Weekly Modal Component
  const WeeklyModal = () => {
    const [touchedSalesDates, setTouchedSalesDates] = useState(() => new Set());
    const [weekFormData, setWeekFormData] = useState({
      weekTitle: '',
      startDate: weekDays.length > 0 ? weekDays[0].date : selectedDate,
      dailyData: generateDailyData(weekDays.length > 0 ? weekDays[0].date : selectedDate),
      // Add weekly totals for the modal
      weeklyTotals: {
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        dailyTickets: 0,
        averageDailyTicket: 0,
        netSalesActual: 0,
        actualVsBudgetSales: 0,
        // Dynamic provider fields will be added here
      }
    });

    useEffect(() => {
      if (isModalVisible) {
        setTouchedSalesDates(new Set());
      }
    }, [isModalVisible, editingWeek]);

    // Regenerate daily data when restaurant goals become available
    // This ensures restaurant_days from the API are applied correctly
    useEffect(() => {
      if (isModalVisible && restaurantGoals && restaurantGoals.restaurant_days) {
        // Regenerate daily data with restaurant goals applied
        const newDailyData = generateDailyData(weekDays.length > 0 ? weekDays[0].date : selectedDate);
        
        // Merge with existing data to preserve user inputs
        const mergedDailyData = newDailyData.map(newDay => {
          const existingDay = weekFormData.dailyData.find(d => 
            d.date?.format('YYYY-MM-DD') === newDay.date.format('YYYY-MM-DD')
          );
          
          if (existingDay) {
            // Keep existing data but update restaurant_open if it was auto-set
            const mergedDay = {
              ...existingDay,
              // Only update restaurant_open if it matches the auto-closed status
              // This preserves manual toggles but applies API restaurant_days for new days
              restaurant_open: existingDay.restaurant_open !== undefined 
                ? existingDay.restaurant_open 
                : newDay.restaurant_open
            };
            // When day is closed, show all zeros (do not keep old saved values)
            if (mergedDay.restaurant_open === 0) {
              return zeroDayValues(mergedDay);
            }
            return mergedDay;
          }
          
          return newDay;
        });
        
        setWeekFormData(prev => ({
          ...prev,
          dailyData: mergedDailyData
        }));
      }
    }, [isModalVisible, restaurantGoals?.restaurant_days]);

    // Flag to prevent showing the message multiple times
    const [hasShownRestaurantDaysMessage, setHasShownRestaurantDaysMessage] = useState(false);

    // Show message about restaurant days when modal opens (only once per modal session)
    useEffect(() => {
      // Only show message when modal is visible and we haven't shown it yet
      if (isModalVisible &&
        !hasShownRestaurantDaysMessage &&
        restaurantGoals &&
        restaurantGoals.restaurant_days &&
        restaurantGoals.restaurant_days.length > 0 &&
        weekFormData.dailyData.length > 0) {

        const closedDays = weekFormData.dailyData.filter(day => day.restaurant_open === 0);
        if (closedDays.length > 0) {
          const closedDayNames = closedDays.map(day => day.dayName.charAt(0).toUpperCase() + day.dayName.slice(1)).join(', ');
          setHasShownRestaurantDaysMessage(true);
        }
      }

      // Reset flag when modal closes
      if (!isModalVisible) {
        setHasShownRestaurantDaysMessage(false);
      }
    }, [isModalVisible, restaurantGoals, hasShownRestaurantDaysMessage]);

    // Check if a day is closed (restaurant not open)
    const isDayClosed = (record) => {
      // Handle both boolean and integer values
      if (typeof record.restaurant_open === 'boolean') {
        return !record.restaurant_open;
      }
      return record.restaurant_open === 0;
    };

    useEffect(() => {
      if (editingWeek) {
        // When editing, use the weeklyGoals for weeklyTotals since that's where the weekly data is stored
        let dailyData = (editingWeek.dailyData || []).map(day => {
          const isClosed = day.restaurant_open === 0 || day.restaurant_open === false;
          return isClosed ? zeroDayValues({ ...day, restaurant_open: 0 }) : day;
        });

        // Check if we have budgeted sales data from Summary Dashboard (even in edit mode)
        const budgetedSalesData = localStorage.getItem('budgetedSalesData');
        if (budgetedSalesData) {
          try {
            const parsedBudgetedData = JSON.parse(budgetedSalesData);

            // Pre-fill the daily data with budgeted sales
            dailyData = dailyData.map((day, index) => {
              const budgetedDay = parsedBudgetedData[index];
              if (budgetedDay && budgetedDay.budgetedSales > 0) {
                return {
                  ...day,
                  budgetedSales: budgetedDay.budgetedSales
                };
              }
              return day;
            });

            // Clear the budgeted sales data after using it
            localStorage.removeItem('budgetedSalesData');
          } catch (error) {
            console.error('Error parsing budgeted sales data in edit mode:', error);
            localStorage.removeItem('budgetedSalesData');
          }
        }

        // Calculate weekly totals from daily data
        const calculatedWeeklyTotals = calculateWeeklyTotals(dailyData);

        setWeekFormData({
          ...editingWeek,
          dailyData: dailyData,
          weeklyTotals: calculatedWeeklyTotals
        });
      } else {
        // Check if we have budgeted sales data from Summary Dashboard
        const budgetedSalesData = localStorage.getItem('budgetedSalesData');
        let dailyData = generateDailyData(weekDays.length > 0 ? weekDays[0].date : selectedDate);

        if (budgetedSalesData) {
          try {
            const parsedBudgetedData = JSON.parse(budgetedSalesData);

            // Pre-fill the daily data with budgeted sales
            dailyData = dailyData.map((day, index) => {
              const budgetedDay = parsedBudgetedData[index];
              if (budgetedDay && budgetedDay.budgetedSales > 0) {
                return {
                  ...day,
                  budgetedSales: budgetedDay.budgetedSales
                };
              }
              return day;
            });

            // Clear the budgeted sales data after using it
            localStorage.removeItem('budgetedSalesData');
          } catch (error) {
            console.error('Error parsing budgeted sales data:', error);
            localStorage.removeItem('budgetedSalesData');
          }
        }

        // Calculate weekly totals from daily data
        const calculatedWeeklyTotals = calculateWeeklyTotals(dailyData);

        setWeekFormData({
          weekTitle: `Week ${weeklyData.length + 1}`,
          startDate: weekDays.length > 0 ? weekDays[0].date : selectedDate,
          dailyData: dailyData,
          weeklyTotals: calculatedWeeklyTotals
        });
      }
    }, [editingWeek, weeklyData.length, weekDays, selectedDate, weeklyGoals]);

    // Function to calculate weekly totals from daily data
    const calculateWeeklyTotals = (dailyData) => {
      const totals = dailyData.reduce((acc, record) => {
        acc.budgetedSales += parseFloat(record.budgetedSales) || 0;
        acc.actualSalesInStore += parseFloat(record.actualSalesInStore) || 0;
        acc.actualSalesAppOnline += parseFloat(record.actualSalesAppOnline) || 0;
        acc.actualSalesOnline += parseFloat(record.actualSalesOnline) || 0;
        acc.dailyTickets += ensureWholeNumberTickets(record.dailyTickets);

        // Add dynamic provider totals
        providerList.forEach(provider => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          if (!acc[providerKey]) acc[providerKey] = 0;
          acc[providerKey] += parseFloat(record[providerKey]) || 0;
        });

        return acc;
      }, {
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        actualSalesOnline: 0,
        dailyTickets: 0,
        ...providerList.reduce((acc, provider) => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          acc[providerKey] = 0;
          return acc;
        }, {})
      });

      // Calculate net sales actual total (including dynamic providers)
      const allSalesFields = ['actualSalesInStore', 'actualSalesAppOnline', 'actualSalesOnline'];
      providerList.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        allSalesFields.push(providerKey);
      });
      totals.netSalesActual = allSalesFields.reduce((sum, field) => sum + totals[field], 0);

      // Calculate average daily ticket
      totals.averageDailyTicket = totals.dailyTickets > 0
        ? calculateAverageDailyTicket(totals.netSalesActual, totals.dailyTickets)
        : 0;

      const wtdVar = computeWtdActualVsBudgetVariance(dailyData, providerList);
      totals.actualVsBudgetSales = wtdVar.percent != null ? wtdVar.percent : 0;

      return totals;
    };

    const handleDailyDataChange = (dayIndex, field, value, record) => {
      // Budgeted sales must be edited from the Budget screen, not Close Out Your Day(s).
      if (field === 'budgetedSales') {
        message.warning('Sales budget cannot be edited from this screen. Please update it from the Budget page.');
        return;
      }

      // Block all future dates (tomorrow and beyond) - including restaurant_open (close out days)
      if (isFutureDate(record.date)) {
        if (field === 'restaurant_open') {
          message.warning(`Cannot change restaurant status for ${record.dayName} - This date is in the future.`);
        } else {
          message.warning(`Cannot add data for ${record.dayName} - This date is in the future. Only current date and past dates can be edited.`);
        }
        return;
      }

      // Allow changes to restaurant_open field even when day is closed
      if (isDayClosed(record) && field !== 'restaurant_open') {
        message.warning(`Cannot add data for ${record.dayName} - Restaurant is closed on this day.`);
        return;
      }

      if (field === 'restaurant_open' && (value === 0 || value === false) && isDayCurrentlyOpen(record)) {
        if (dayHasExistingOperatingData(record, dashboardData)) {
          showCannotCloseDayWithDataModal();
          return;
        }
      }

      // Track intentional day edits (supports marking valid $0 sales days)
      const dateKey = record?.date?.format
        ? record.date.format('YYYY-MM-DD')
        : String(record?.date || '');
      if (dateKey && field !== 'restaurant_open') {
        setTouchedSalesDates((prev) => {
          const next = new Set(prev);
          next.add(dateKey);
          return next;
        });
      }

      const newDailyData = [...weekFormData.dailyData];
      const currentDay = newDailyData[dayIndex];
      // When toggling day to closed, set all that day's input values to zero
      if (field === 'restaurant_open' && (value === 0 || value === false)) {
        newDailyData[dayIndex] = zeroDayValues({ ...currentDay, restaurant_open: 0 });
      } else {
        newDailyData[dayIndex] = { ...currentDay, [field]: value };
      }

      // Calculate new weekly totals based on updated daily data
      const newWeeklyTotals = calculateWeeklyTotals(newDailyData);

      setWeekFormData({
        ...weekFormData,
        dailyData: newDailyData,
        weeklyTotals: newWeeklyTotals
      });
    };

    const handleSubmit = () => {
      handleWeeklySubmit(weekFormData, Array.from(touchedSalesDates));
    };

    return (
      <Modal
        title={isEditMode ? "Edit Your Actual Daily Sales " : "Enter Your Actual Daily Sales"}
        open={isModalVisible}
        onCancel={closeModal}
        footer={[
          <Button key="cancel" onClick={closeModal}>
            Cancel
          </Button>,
          <Button key="submit" type="primary" onClick={handleSubmit} loading={isSubmitting || storeLoading}>
            {isEditMode ? 'Update' : 'Add'} Your Daily Sales
          </Button>
        ]}
        width="90vw"
        style={{ maxWidth: '1200px' }}
      >
        {(isSubmitting || storeLoading) && (
          <LoadingSpinner
            spinning={true}
            tip="Saving data..."
            fullScreen={false}
          />
        )}
        <Space direction="vertical" style={{ width: '100%' }} size="large" className="w-full">

          {/* Weekly Totals Section - Responsive Grid (Read-only) */}
          <div
            style={{
              background: '#f5f5f5',
              border: '1px solid #d9d9d9',
              borderRadius: '6px',
              padding: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <Text strong style={{ fontSize: '15px', color: '#262626' }}>Weekly Sales Summary</Text>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                    color: '#595959',
                    backgroundColor: '#e8e8e8',
                    border: '1px solid #d9d9d9',
                    borderRadius: '4px',
                    padding: '1px 8px',
                    fontWeight: 500,
                    lineHeight: '20px',
                  }}
                >
                  <LockOutlined style={{ fontSize: '10px' }} /> Read only
                </span>
            </div>
            <Text style={{ fontSize: '12px', color: '#8c8c8c', display: 'block', marginBottom: '14px' }}>
              These values are calculated automatically from the weekly sales budget and your daily sales entries.
            </Text>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="w-full">
                <Text strong style={{ color: '#434343', fontSize: '13px' }}>Sales Budget</Text>
                <Input
                  type='number'
                  value={Math.round(weekFormData.weeklyTotals.budgetedSales || 0)}
                  prefix="$"
                  placeholder="0.00"
                  className="w-full mt-1"
                  disabled={true}
                  style={{
                    backgroundColor: '#e6e6e6',
                    color: '#1a6fb5',
                    borderColor: '#bfbfbf',
                    opacity: 1,
                    WebkitTextFillColor: '#1a6fb5',
                    cursor: 'default',
                  }}
                />
              </div>
              {salesChannelsConfig.in_store && (
                <div className="w-full">
                  <Text strong style={{ color: '#434343', fontSize: '13px' }}>Actual Sales - In Store</Text>
                  <Input
                    type='number'
                    value={roundToCents(weekFormData.weeklyTotals.actualSalesInStore || 0)}
                    prefix="$"
                    placeholder="0.00"
                    className="w-full mt-1"
                    disabled={true}
                    style={{
                      backgroundColor: '#e6e6e6',
                      color: '#1a6fb5',
                      borderColor: '#bfbfbf',
                      opacity: 1,
                      WebkitTextFillColor: '#1a6fb5',
                      cursor: 'default',
                    }}
                  />
                </div>
              )}
              {salesChannelsConfig.from_app && (
                <div className="w-full">
                  <Text strong style={{ color: '#434343', fontSize: '13px' }}>Actual Sales - App</Text>
                  <Input
                    type='number'
                    value={roundToCents(weekFormData.weeklyTotals.actualSalesAppOnline || 0)}
                    prefix="$"
                    placeholder="0.00"
                    className="w-full mt-1"
                    disabled={true}
                    style={{
                      backgroundColor: '#e6e6e6',
                      color: '#1a6fb5',
                      borderColor: '#bfbfbf',
                      opacity: 1,
                      WebkitTextFillColor: '#1a6fb5',
                      cursor: 'default',
                    }}
                  />
                </div>
              )}
              {salesChannelsConfig.online && (
                <div className="w-full">
                  <Text strong style={{ color: '#434343', fontSize: '13px' }}>Actual Sales - Online</Text>
                  <Input
                    type='number'
                    value={roundToCents(weekFormData.weeklyTotals.actualSalesOnline || 0)}
                    prefix="$"
                    placeholder="0.00"
                    className="w-full mt-1"
                    disabled={true}
                    style={{
                      backgroundColor: '#e6e6e6',
                      color: '#1a6fb5',
                      borderColor: '#bfbfbf',
                      opacity: 1,
                      WebkitTextFillColor: '#1a6fb5',
                      cursor: 'default',
                    }}
                  />
                </div>
              )}
              <div className="w-full">
                <Text strong style={{ color: '#434343', fontSize: '13px' }}># Daily Tickets</Text>
                <Input
                  type='number'
                  value={weekFormData.weeklyTotals.dailyTickets}
                  placeholder="0"
                  step="1"
                  min="0"
                  pattern="[0-9]*"
                  className="w-full mt-1"
                  disabled={true}
                  style={{
                    backgroundColor: '#e6e6e6',
                    color: '#1a6fb5',
                    borderColor: '#bfbfbf',
                    opacity: 1,
                    WebkitTextFillColor: '#1a6fb5',
                    cursor: 'default',
                  }}
                />
              </div>
              <div className="w-full">
                <Text strong style={{ color: '#434343', fontSize: '13px' }}>Net Sales - Actual</Text>
                <Input
                  type='number'
                  value={roundToCents(weekFormData.weeklyTotals.netSalesActual || 0)}
                  prefix="$"
                  placeholder="0.00"
                  className="w-full mt-1"
                  disabled={true}
                  style={{
                    backgroundColor: '#e6e6e6',
                    color: '#1a6fb5',
                    borderColor: '#bfbfbf',
                    opacity: 1,
                    WebkitTextFillColor: '#1a6fb5',
                    cursor: 'default',
                  }}
                />
              </div>
              <div className="w-full">
                <Text strong style={{ color: '#434343', fontSize: '13px' }}>Average Daily Ticket ($)</Text>
                <Input
                  type='number'
                  value={Math.round(weekFormData.weeklyTotals.averageDailyTicket || 0)}
                  prefix="$"
                  placeholder="0.00"
                  className="w-full mt-1"
                  disabled={true}
                  style={{
                    backgroundColor: '#e6e6e6',
                    color: '#1a6fb5',
                    borderColor: '#bfbfbf',
                    opacity: 1,
                    WebkitTextFillColor: '#1a6fb5',
                    cursor: 'default',
                  }}
                />
              </div>
            </div>

            {providerList.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4 pt-4" style={{ borderTop: '1px solid #d9d9d9' }}>
                {providerList.map((provider) => (
                  <div key={provider.provider_name} className="w-full">
                    <Text strong style={{ color: '#434343', fontSize: '13px' }}>Actual Sales - {provider.provider_name}</Text>
                    <Input
                      type='number'
                      value={roundToCents(weekFormData.weeklyTotals[`actualSales${provider.provider_name.replace(/\s+/g, '')}`] || 0)}
                      prefix="$"
                      placeholder="0.00"
                      className="w-full mt-1"
                      disabled={true}
                      style={{
                        backgroundColor: '#e6e6e6',
                        color: '#1a6fb5',
                        borderColor: '#bfbfbf',
                        opacity: 1,
                        WebkitTextFillColor: '#1a6fb5',
                        cursor: 'default',
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>



          <div className="overflow-x-auto">
            <Table
              dataSource={weekFormData.dailyData}
              pagination={false}
              size="small"
              rowKey={(record) => record.key || `modal-day-${record.date?.format('YYYY-MM-DD')}`}
              scroll={{ x: 'max-content' }}
              rowClassName={(record) => isDayClosed(record) ? 'opacity-50 bg-gray-50' : ''}
              summary={(pageData) => {
                const totals = pageData.reduce((acc, record) => {
                  acc.budgetedSales += parseFloat(record.budgetedSales) || 0;
                  acc.actualSalesInStore += parseFloat(record.actualSalesInStore) || 0;
                  acc.actualSalesAppOnline += parseFloat(record.actualSalesAppOnline) || 0;
                  acc.actualSalesOnline += parseFloat(record.actualSalesOnline) || 0;
                  acc.dailyTickets += ensureWholeNumberTickets(record.dailyTickets);
                  acc.averageDailyTicket += parseFloat(record.averageDailyTicket) || 0;

                  // Add dynamic provider totals
                  providerList.forEach(provider => {
                    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                    if (!acc[providerKey]) acc[providerKey] = 0;
                    acc[providerKey] += parseFloat(record[providerKey]) || 0;
                  });

                  return acc;
                }, {
                  budgetedSales: 0,
                  actualSalesInStore: 0,
                  actualSalesAppOnline: 0,
                  actualSalesOnline: 0,
                  dailyTickets: 0,
                  averageDailyTicket: 0,
                  ...providerList.reduce((acc, provider) => {
                    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                    acc[providerKey] = 0;
                    return acc;
                  }, {})
                });

                // Calculate net sales actual total (including dynamic providers) - only include enabled sales channels
                const allSalesFields = [];
                if (salesChannelsConfig.in_store) {
                  allSalesFields.push('actualSalesInStore');
                }
                if (salesChannelsConfig.from_app) {
                  allSalesFields.push('actualSalesAppOnline');
                }
                if (salesChannelsConfig.online) {
                  allSalesFields.push('actualSalesOnline');
                }
                providerList.forEach(provider => {
                  const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                  allSalesFields.push(providerKey);
                });
                const netSalesActualTotal = allSalesFields.reduce((sum, field) => sum + totals[field], 0);
                const netUnderBudget =
                  totals.budgetedSales > 0 &&
                  netSalesActualTotal + 0.009 < totals.budgetedSales;
                const netTotalColor =
                  totals.budgetedSales > 0
                    ? netUnderBudget
                      ? '#d32f2f'
                      : '#2e7d32'
                    : '#1890ff';

                // After Day (0), Date (1), Budgeted Sales (2), Net Sales - Actual (3)
                let cellIndex = 4;

                return (
                  <Table.Summary.Row style={{ backgroundColor: '#fafafa', fontWeight: 'bold' }}>
                    <Table.Summary.Cell index={0}>
                      <Text strong style={{ color: '#1890ff' }}>TOTAL</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={1}>
                      <Text strong style={{ color: '#1890ff' }}>-</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2}>
                      <Text strong style={{ color: '#1890ff' }}>${Math.round(totals.budgetedSales)}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3}>
                      <Text strong style={{ color: netTotalColor }}>${roundToCents(netSalesActualTotal)}</Text>
                    </Table.Summary.Cell>
                    {salesChannelsConfig.in_store && (
                      <Table.Summary.Cell index={cellIndex++}>
                        <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesInStore)}</Text>
                      </Table.Summary.Cell>
                    )}
                    {salesChannelsConfig.from_app && (
                      <Table.Summary.Cell index={cellIndex++}>
                        <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesAppOnline)}</Text>
                      </Table.Summary.Cell>
                    )}
                    {salesChannelsConfig.online && (
                      <Table.Summary.Cell index={cellIndex++}>
                        <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesOnline)}</Text>
                      </Table.Summary.Cell>
                    )}
                    {/* Dynamic Provider Summary Cells */}
                    {providerList.map((provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return (
                        <Table.Summary.Cell key={providerKey} index={cellIndex++}>
                          <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals[providerKey] || 0)}</Text>
                        </Table.Summary.Cell>
                      );
                    })}
                    <Table.Summary.Cell index={cellIndex++}>
                      <Text strong style={{ color: '#1890ff' }}>{Math.round(totals.dailyTickets)}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={cellIndex++}>
                      <Text strong style={{ color: '#1890ff' }}>
                        {totals.budgetedSales > 0 && netSalesActualTotal > 0
                          ? Math.round(calculateActualSalesBudget(totals.budgetedSales, netSalesActualTotal))
                          : '0.0'}%
                      </Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={cellIndex++}>
                      <Text strong style={{ color: '#1890ff' }}>
                        {totals.dailyTickets > 0
                          ? `$${Math.round(calculateAverageDailyTicket(netSalesActualTotal, totals.dailyTickets))}`
                          : '$0.00'}
                      </Text>
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                );
              }}
              columns={[
                {
                  title: 'Day',
                  dataIndex: 'dayName',
                  key: 'dayName',
                  width: 120,
                  fixed: 'left',
                  render: (text, record) => {
                    const isAutoClosed = shouldDayBeClosed(record.dayName);
                    return (
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {text}
                          {isDayClosed(record) && (
                            <span className={`text-xs px-2 py-1 rounded ${isAutoClosed
                                ? 'bg-orange-100 text-orange-600'
                                : 'bg-red-100 text-red-600'
                              }`}>
                              {isAutoClosed ? 'CLOSED' : 'CLOSED'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: '#666' }}>
                          {record.date.format('MMM DD, YYYY')}
                        </div>
                      </div>
                    );
                  }
                },
                {
                  title: 'Days',
                  dataIndex: 'restaurant_open',
                  key: 'restaurant_open',
                  width: 100,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const closeBlocked = isDayCurrentlyOpen(record) && dayHasExistingOperatingData(record, dashboardData);
                    return (
                      <div className="flex items-center gap-2" data-guidance="close-your-days">
                        <ToggleSwitch
                          isOn={value === 1}
                          setIsOn={(isOn) => {
                            if (isFuture) {
                              message.warning(`Cannot change restaurant status for ${record.dayName} - This date is in the future.`);
                              return;
                            }
                            if (!isOn && closeBlocked) {
                              showCannotCloseDayWithDataModal();
                              return;
                            }
                            const newValue = isOn ? 1 : 0;
                            handleDailyDataChange(index, 'restaurant_open', newValue, record);
                          }}
                          size="small"
                          disabled={isFuture}
                          locked={closeBlocked}
                          tooltip={closeBlocked ? CANNOT_CLOSE_DAY_WITH_DATA_MESSAGE : undefined}
                        />
                        <span className="text-xs text-gray-600">
                          {value === 1 ? 'Open' : 'Closed'}
                        </span>
                      </div>
                    );
                  }
                },
                {
                  title: 'Budgeted Sales',
                  dataIndex: 'budgetedSales',
                  key: 'budgetedSales',
                  width: 120,
                  render: (value, record, index) => (
                    <Input
                      type='number'
                      value={value}
                      placeholder="0.00"
                      className="w-full"
                      disabled={true}
                      readOnly={true}
                      style={{
                        backgroundColor: '#f5f5f5',
                        cursor: 'not-allowed',
                        color: '#1890ff'
                      }}
                    />
                  )
                },
                {
                  title: 'Net Sales - Actual',
                  dataIndex: 'netSalesActual',
                  key: 'netSalesActual',
                  width: 180,
                  render: (value, record) => {
                    // Calculate the sum of actual sales for this day (including dynamic providers)
                    // Only include enabled sales channels
                    let calculatedNetSales = 0;
                    
                    if (salesChannelsConfig.in_store) {
                      calculatedNetSales += parseFloat(record.actualSalesInStore) || 0;
                    }
                    if (salesChannelsConfig.from_app) {
                      calculatedNetSales += parseFloat(record.actualSalesAppOnline) || 0;
                    }
                    if (salesChannelsConfig.online) {
                      calculatedNetSales += parseFloat(record.actualSalesOnline) || 0;
                    }

                    // Add dynamic provider sales
                    const providerSales = providerList.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);

                    calculatedNetSales += providerSales;

                    return (
                      <NetSalesActualCell
                        amount={calculatedNetSales}
                        day={record}
                        budgetedSales={record.budgetedSales}
                      />
                    );
                  }
                },
                ...(salesChannelsConfig.in_store ? [{
                  title: 'Actual Sales - In Store',
                  dataIndex: 'actualSalesInStore',
                  key: 'actualSalesInStore',
                  width: 180,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isDisabled = isDayClosed(record) || isFuture;
                    return (
                      <Input
                        type='text'
                        inputMode='decimal'
                        autoComplete='off'
                        value={value ?? ''}
                        onChange={(e) => handleDailyDataChange(index, 'actualSalesInStore', sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isFuture ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                }] : []),
                ...(salesChannelsConfig.from_app ? [{
                  title: 'Actual Sales - App',
                  dataIndex: 'actualSalesAppOnline',
                  key: 'actualSalesAppOnline',
                  width: 180,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isDisabled = isDayClosed(record) || isFuture;
                    return (
                      <Input
                        type='text'
                        inputMode='decimal'
                        autoComplete='off'
                        value={value ?? ''}
                        onChange={(e) => handleDailyDataChange(index, 'actualSalesAppOnline', sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isFuture ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                }] : []),
                ...(salesChannelsConfig.online ? [{
                  title: 'Actual Sales - Online',
                  dataIndex: 'actualSalesOnline',
                  key: 'actualSalesOnline',
                  width: 180,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isDisabled = isDayClosed(record) || isFuture;
                    return (
                      <Input
                        type='text'
                        inputMode='decimal'
                        autoComplete='off'
                        value={value ?? ''}
                        onChange={(e) => handleDailyDataChange(index, 'actualSalesOnline', sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isFuture ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                }] : []),
                // Dynamic Provider Columns
                ...providerList.map(provider => ({
                  title: `Actual Sales - ${provider.provider_name}`,
                  dataIndex: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                  key: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                  width: 180,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isDisabled = isDayClosed(record) || isFuture;
                    return (
                      <Input
                        type='text'
                        inputMode='decimal'
                        autoComplete='off'
                        value={value ?? ''}
                        onChange={(e) => handleDailyDataChange(index, `actualSales${provider.provider_name.replace(/\s+/g, '')}`, sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isFuture ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                })),
                {
                  title: (
                    <div className="flex items-center gap-2">
                      <span># Daily Tickets</span>

                    </div>
                  ),
                  dataIndex: 'dailyTickets',
                  key: 'dailyTickets',
                  width: 180,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isDisabled = isDayClosed(record) || isFuture;
                    return (
                      <div>
                        <Input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={value === 0 || value ? value : ''}
                          onChange={(e) => handleDailyTicketsChange(e.target.value, (next) => handleDailyDataChange(index, 'dailyTickets', next, record))}
                          onBlur={(e) => {
                            const wholeNumber = ensureWholeNumberTickets(e.target.value);
                            handleDailyDataChange(index, 'dailyTickets', wholeNumber, record);
                          }}
                          placeholder="0"
                          className="w-full"
                          disabled={isDisabled}
                          readOnly={isFuture}
                          style={{
                            opacity: isDisabled ? 0.5 : 1,
                            cursor: isDisabled ? 'not-allowed' : 'text',
                            backgroundColor: isFuture ? '#f5f5f5' : 'white'
                          }}
                        />
                      </div>
                    );
                  }
                },
                {
                  title: 'Sales Variance %',
                  dataIndex: 'salesVariancePct',
                  key: 'salesVariancePct',
                  width: 180,
                  render: (value, record) => {
                    const budgetedSales = parseFloat(record.budgetedSales) || 0;

                    // Only include enabled sales channels
                    let netSales = 0;
                    if (salesChannelsConfig.in_store) {
                      netSales += parseFloat(record.actualSalesInStore) || 0;
                    }
                    if (salesChannelsConfig.from_app) {
                      netSales += parseFloat(record.actualSalesAppOnline) || 0;
                    }
                    if (salesChannelsConfig.online) {
                      netSales += parseFloat(record.actualSalesOnline) || 0;
                    }

                    // Add dynamic provider sales
                    const providerSales = providerList.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);
                    netSales += providerSales;

                    if (budgetedSales <= 0) {
                      return (
                        <Text style={{ backgroundColor: '#f3f4f6', padding: '2px 6px', borderRadius: '3px', color: '#6b7280' }}>
                          —
                        </Text>
                      );
                    }

                    const pct = calculateActualSalesBudget(budgetedSales, netSales);
                    const pctColor = pct >= 0 ? '#16a34a' : '#dc2626';
                    return (
                      <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px', color: pctColor }}>
                        {pct.toFixed(1)}%
                      </Text>
                    );
                  }
                },
                
                {
                  title: (
                    <div className="flex items-center gap-2">
                      <span>Average Daily Ticket ($)</span>

                    </div>
                  ),
                  dataIndex: 'averageDailyTicket',
                  key: 'averageDailyTicket',
                  width: 150,
                  render: (value, record) => {
                    // Only include enabled sales channels
                    let netSales = 0;
                    if (salesChannelsConfig.in_store) {
                      netSales += parseFloat(record.actualSalesInStore) || 0;
                    }
                    if (salesChannelsConfig.from_app) {
                      netSales += parseFloat(record.actualSalesAppOnline) || 0;
                    }
                    if (salesChannelsConfig.online) {
                      netSales += parseFloat(record.actualSalesOnline) || 0;
                    }

                    // Add dynamic provider sales
                    const providerSales = providers.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);

                    netSales += providerSales;
                    const dailyTickets = ensureWholeNumberTickets(record.dailyTickets);
                    const avgDailyTicket = calculateAverageDailyTicket(netSales, dailyTickets);
                    return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${avgDailyTicket.toFixed(2)}</Text>;
                  }
                }
              ]}
            />
          </div>
        </Space>
      </Modal>
    );
  };

  return (
    <div className="w-full" style={{ position: 'relative' }}>
      {/* Loading overlay when auto average is processing or dashboard data is loading */}
      {(isAutoAverageLoading || dashboardLoading || storeLoading) && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
          borderRadius: '8px'
        }}>
          <Spin size="large" tip={
            isAutoAverageLoading 
              ? "Applying previous 3 weeks data and loading..." 
              : dashboardLoading || storeLoading
              ? "Loading dashboard data..."
              : "Loading..."
          } />
        </div>
      )}
      
      <div className="pb-3 border-b border-gray-200">
        <h3 className="text-xl font-bold text-orange-600">
          Sales Performance
          {(() => {
            const start = weekDays.length > 0 ? weekDays[0].date : selectedDate;
            if (!start) return null;
            const end = dayjs(start).add(6, 'day');
            const wk = dayjs(start).week();
            return (
              <span className="ml-2 text-orange-600 text-sm font-semibold">
                Week {wk} ({dayjs(start).format('MMM DD')} - {end.format('MMM DD')})
              </span>
            );
          })()}
        </h3>
        {restaurantGoals && restaurantGoals.restaurant_days && (
          <div className="mt-2 text-sm text-gray-600">
            <span className="font-medium">Open Days:</span> {restaurantGoals.restaurant_days.join(', ')}
            <span className="ml-2 text-xs text-gray-500">
              (Days not listed are automatically closed)
            </span>
          </div>
        )}
      </div>

      {storeError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded">
          <Text type="danger">{storeError}</Text>
        </div>
      )}

      <Row gutter={[16, 16]}>


        {/* Weekly Data Section */}
        <Col xs={24} sm={24} md={24} lg={18} xl={18}>
          <Card
            title="Actual Weekly Sales"
            data-guidance="actual-weekly-sales-table"
            extra={
              <Space>
                <Button
                  type="default"
                  icon={dataNotFound || areAllValuesZero(weeklyData) ? <PlusOutlined /> : <EditOutlined />}
                  onClick={dataNotFound || areAllValuesZero(weeklyData) ? showAddWeeklyModal : () => showEditWeeklyModal(weeklyData[0])}
                  disabled={!selectedDate || isCheckingPreviousWeek}
                  loading={isCheckingPreviousWeek}
                  data-guidance="add-actual-weekly-sales"
                  style={{
                    backgroundColor: "#85d7a2",
                    borderColor: "#5bc783",
                    color: "white !important",
                    fontWeight: '500'
                  }}
                >
                  {dataNotFound || areAllValuesZero(weeklyData) ? "Add Actual Weekly Sales" : "Edit Actual Weekly Sales"}
                </Button>
              </Space>
            }
          >
            {dataNotFound || areAllValuesZero(weeklyData) ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  dataNotFound
                    ? CLOSE_OUT_NO_BUDGET_MESSAGE
                    : 'No sales data found for the selected period.'
                }
                className="py-8"
              />
            ) : (
              <Space direction="vertical" style={{ width: '100%' }} size="large" className="w-full">
                {weeklyData.map((week) => {
                  return (
                    <Card
                      key={week.id || `week-${week.weekTitle}`}
                      size="small"
                      title={
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span>Actual Weekly Sales</span>
                            {(() => {
                              const note = salesBasisNote(week.dailyData);
                              const breakdown = salesBreakdownNote(week.dailyData);
                              return (
                                <>
                                  <span className={`text-xs font-semibold ${note.tone}`}>
                                    {note.text}
                                  </span>
                                  {breakdown ? (
                                    <span className="text-xs font-normal text-gray-500">
                                      {breakdown}
                                    </span>
                                  ) : null}
                                </>
                              );
                            })()}
                          </div>
                          {week.dailyData && (
                            <span className="text-xs text-gray-500 whitespace-nowrap shrink-0">
                              {week.dailyData.filter(day => day.restaurant_open === 0).length} of 7 days closed
                            </span>
                          )}
                        </div>
                      }
                    >
                      <div className="overflow-x-auto">
                        <Table
                          dataSource={week.dailyData || []}
                          pagination={false}
                          size="small"
                          rowKey={(record) => record.key || `day-${record.date?.format('YYYY-MM-DD')}`}
                          scroll={{ x: 'max-content' }}
                          rowClassName={(record) => isDayClosed(record) ? 'opacity-50 bg-gray-50' : ''}
                          summary={(pageData) => {
                            const totals = pageData.reduce((acc, record) => {
                              acc.budgetedSales += parseFloat(record.budgetedSales) || 0;
                              acc.actualSalesInStore += parseFloat(record.actualSalesInStore) || 0;
                              acc.actualSalesAppOnline += parseFloat(record.actualSalesAppOnline) || 0;
                              acc.actualSalesOnline += parseFloat(record.actualSalesOnline) || 0;
                              acc.dailyTickets += ensureWholeNumberTickets(record.dailyTickets);
                              acc.averageDailyTicket += parseFloat(record.averageDailyTicket) || 0;

                              // Add dynamic provider totals
                              providers.forEach(provider => {
                                const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                if (!acc[providerKey]) acc[providerKey] = 0;
                                acc[providerKey] += parseFloat(record[providerKey]) || 0;
                              });

                              return acc;
                            }, {
                              budgetedSales: 0,
                              actualSalesInStore: 0,
                              actualSalesAppOnline: 0,
                              actualSalesOnline: 0,
                              dailyTickets: 0,
                              averageDailyTicket: 0,
                              ...providers.reduce((acc, provider) => {
                                const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                acc[providerKey] = 0;
                                return acc;
                              }, {})
                            });

                            // Calculate net sales actual total (including dynamic providers) - only include enabled sales channels
                            const allSalesFields = [];
                            if (salesChannelsConfig.in_store) {
                              allSalesFields.push('actualSalesInStore');
                            }
                            if (salesChannelsConfig.from_app) {
                              allSalesFields.push('actualSalesAppOnline');
                            }
                            if (salesChannelsConfig.online) {
                              allSalesFields.push('actualSalesOnline');
                            }
                            providers.forEach(provider => {
                              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                              allSalesFields.push(providerKey);
                            });
                            const netSalesActualTotal = allSalesFields.reduce((sum, field) => sum + totals[field], 0);
                            const netUnderBudget =
                              totals.budgetedSales > 0 &&
                              netSalesActualTotal + 0.009 < totals.budgetedSales;
                            const netTotalColor =
                              totals.budgetedSales > 0
                                ? netUnderBudget
                                  ? '#d32f2f'
                                  : '#2e7d32'
                                : '#1890ff';

                            // After Day (0), Budgeted Sales (1), Net Sales - Actual (2)
                            let cellIndex = 3;

                            return (
                              <Table.Summary.Row style={{ backgroundColor: '#fafafa', fontWeight: 'bold' }}>
                                <Table.Summary.Cell index={0}>
                                  <Text strong style={{ color: '#1890ff' }}>TOTAL</Text>
                                </Table.Summary.Cell>

                                <Table.Summary.Cell index={1}>
                                  <Text strong style={{ color: '#1890ff' }}>${Math.round(totals.budgetedSales)}</Text>
                                </Table.Summary.Cell>
                                <Table.Summary.Cell index={2}>
                                  <Text strong style={{ color: netTotalColor }}>${roundToCents(netSalesActualTotal)}</Text>
                                </Table.Summary.Cell>
                                {salesChannelsConfig.in_store && (
                                  <Table.Summary.Cell index={cellIndex++}>
                                    <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesInStore)}</Text>
                                  </Table.Summary.Cell>
                                )}
                                {salesChannelsConfig.from_app && (
                                  <Table.Summary.Cell index={cellIndex++}>
                                    <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesAppOnline)}</Text>
                                  </Table.Summary.Cell>
                                )}
                                {salesChannelsConfig.online && (
                                  <Table.Summary.Cell index={cellIndex++}>
                                    <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals.actualSalesOnline)}</Text>
                                  </Table.Summary.Cell>
                                )}
                                {/* Dynamic Provider Summary Cells */}
                                {providers.map((provider) => {
                                  const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                  return (
                                    <Table.Summary.Cell key={providerKey} index={cellIndex++}>
                                      <Text strong style={{ color: '#1890ff' }}>${roundToCents(totals[providerKey] || 0)}</Text>
                                    </Table.Summary.Cell>
                                  );
                                })}
                                <Table.Summary.Cell index={cellIndex++}>
                                  <Text strong style={{ color: '#1890ff' }}>{Math.round(totals.dailyTickets)}</Text>
                                </Table.Summary.Cell>
                                <Table.Summary.Cell index={cellIndex++}>
                                  <Text strong style={{ color: '#1890ff' }}>
                                    {totals.budgetedSales > 0 && netSalesActualTotal > 0
                                      ? Math.round(calculateActualSalesBudget(totals.budgetedSales, netSalesActualTotal))
                                      : '0.0'}%
                                  </Text>
                                </Table.Summary.Cell>
                                <Table.Summary.Cell index={cellIndex++}>
                                  <Text strong style={{ color: '#1890ff' }}>
                                    {totals.dailyTickets > 0
                                      ? `$${Math.round(calculateAverageDailyTicket(netSalesActualTotal, totals.dailyTickets))}`
                                      : '$0.00'}
                                  </Text>
                                </Table.Summary.Cell>
                              </Table.Summary.Row>
                            );
                          }}
                          columns={[
                            {
                              title: 'Day',
                              dataIndex: 'dayName',
                              key: 'dayName',
                              width: 120,
                              fixed: 'left',
                              render: (text, record) => {
                                const isAutoClosed = shouldDayBeClosed(record.dayName);
                                return (
                                  <div>
                                    <div className="font-medium flex items-center gap-2">
                                      {text}
                                      {record.restaurant_open === 0 && (
                                        <span className={`text-xs px-2 py-1 rounded ${isAutoClosed
                                            ? 'bg-orange-100 text-orange-600'
                                            : 'bg-red-100 text-red-600'
                                          }`}>
                                          {isAutoClosed ? 'CLOSED' : 'CLOSED'}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '12px', color: '#666' }}>
                                      {record.date.format('MMM DD, YYYY')}
                                    </div>
                                  </div>
                                );
                              }
                            },
                            {
                              title: 'Budgeted Sales',
                              dataIndex: 'budgetedSales',
                              key: 'budgetedSales',
                              width: 120,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text>${(parseFloat(value) || 0).toFixed(2)}</Text>;
                              }
                            },
                            {
                              title: 'Net Sales - Actual',
                              dataIndex: 'netSalesActual',
                              key: 'netSalesActual',
                              width: 150,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <NetSalesActualCell closed day={record} />;
                                }
                                // Calculate the sum of actual sales for this day (including dynamic providers)
                                // Only include enabled sales channels
                                let calculatedNetSales = 0;
                                
                                if (salesChannelsConfig.in_store) {
                                  calculatedNetSales += parseFloat(record.actualSalesInStore) || 0;
                                }
                                if (salesChannelsConfig.from_app) {
                                  calculatedNetSales += parseFloat(record.actualSalesAppOnline) || 0;
                                }
                                if (salesChannelsConfig.online) {
                                  calculatedNetSales += parseFloat(record.actualSalesOnline) || 0;
                                }

                                // Add dynamic provider sales
                                const providerSales = providers.reduce((sum, provider) => {
                                  const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                  return sum + (parseFloat(record[providerKey]) || 0);
                                }, 0);

                                calculatedNetSales += providerSales;

                                return (
                                  <NetSalesActualCell
                                    amount={calculatedNetSales}
                                    day={record}
                                    budgetedSales={record.budgetedSales}
                                  />
                                );
                              }
                            },
                            ...(salesChannelsConfig.in_store ? [{
                              title: 'Actual Sales - In Store',
                              dataIndex: 'actualSalesInStore',
                              key: 'actualSalesInStore',
                              width: 180,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${(parseFloat(value) || 0).toFixed(2)}</Text>;
                              }
                            }] : []),
                            ...(salesChannelsConfig.from_app ? [{
                              title: 'Actual Sales - App',
                              dataIndex: 'actualSalesAppOnline',
                              key: 'actualSalesAppOnline',
                              width: 150,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${(parseFloat(value) || 0).toFixed(2)}</Text>;
                              }
                            }] : []),
                            ...(salesChannelsConfig.online ? [{
                              title: 'Actual Sales - Online',
                              dataIndex: 'actualSalesOnline',
                              key: 'actualSalesOnline',
                              width: 150,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${(parseFloat(value) || 0).toFixed(2)}</Text>;
                              }
                            }] : []),
                            // Dynamic Provider Columns
                            ...providers.map(provider => ({
                              title: `Actual Sales - ${provider.provider_name}`,
                              dataIndex: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                              key: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                              width: 180,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${(parseFloat(value) || 0).toFixed(2)}</Text>;
                              }
                            })),
                            {
                              title: (
                                <div className="flex items-center gap-2">
                                  <span># Daily Tickets</span>

                                </div>
                              ),
                              dataIndex: 'dailyTickets',
                              key: 'dailyTickets',
                              width: 150,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>{(parseFloat(value) || 0).toFixed(0)}</Text>;
                              }
                            },
                            {
                              title: ' Sales Variance %',
                              dataIndex: 'actualSalesBudget',
                              key: 'actualSalesBudget',
                              width: 150,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                const budgetedSales = parseFloat(record.budgetedSales) || 0;
                                
                                // Only include enabled sales channels
                                let netSales = 0;
                                if (salesChannelsConfig.in_store) {
                                  netSales += parseFloat(record.actualSalesInStore) || 0;
                                }
                                if (salesChannelsConfig.from_app) {
                                  netSales += parseFloat(record.actualSalesAppOnline) || 0;
                                }
                                if (salesChannelsConfig.online) {
                                  netSales += parseFloat(record.actualSalesOnline) || 0;
                                }

                                // Add dynamic provider sales
                                const providerSales = providers.reduce((sum, provider) => {
                                  const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                  return sum + (parseFloat(record[providerKey]) || 0);
                                }, 0);

                                netSales += providerSales;
                                const actualSalesBudget = calculateActualSalesBudget(budgetedSales, netSales);

                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>{actualSalesBudget.toFixed(1)}%</Text>;
                              }
                            },
                            {
                              title: (
                                <div className="flex items-center gap-2">
                                  <span>Average Daily Ticket ($)</span>

                                </div>
                              ),
                              dataIndex: 'averageDailyTicket',
                              key: 'averageDailyTicket',
                              width: 180,
                              render: (value, record) => {
                                if (record.restaurant_open === 0) {
                                  return <Text style={{ color: '#999', fontStyle: 'italic' }}>CLOSED</Text>;
                                }
                                // Only include enabled sales channels
                                let netSales = 0;
                                if (salesChannelsConfig.in_store) {
                                  netSales += parseFloat(record.actualSalesInStore) || 0;
                                }
                                if (salesChannelsConfig.from_app) {
                                  netSales += parseFloat(record.actualSalesAppOnline) || 0;
                                }
                                if (salesChannelsConfig.online) {
                                  netSales += parseFloat(record.actualSalesOnline) || 0;
                                }

                                // Add dynamic provider sales
                                const providerSales = providers.reduce((sum, provider) => {
                                  const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                                  return sum + (parseFloat(record[providerKey]) || 0);
                                }, 0);

                                netSales += providerSales;
                                const dailyTickets = ensureWholeNumberTickets(record.dailyTickets);
                                const avgDailyTicket = calculateAverageDailyTicket(netSales, dailyTickets);
                                return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>${avgDailyTicket.toFixed(2)}</Text>;
                              }
                            }
                          ]}
                        />
                      </div>
                    </Card>
                  );
                })}
              </Space>
            )}
          </Card>
        </Col>
        {/* Weekly Sales Totals Section */}
        <Col xs={24} sm={24} md={24} lg={6} xl={6}>
          <Card title="Actual Weekly Sales Totals" className="h-fit" data-guidance="actual-weekly-sales-totals">
            {dataNotFound ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={CLOSE_OUT_NO_BUDGET_MESSAGE}
                className="py-4"
              />
            ) : (
              <Space direction="vertical" style={{ width: '100%' }} size="middle">
                <div>
                  <Text strong>Sales - Budget:</Text>
                  <Input
                    value={`${(weeklyTotals.budgetedSales || 0).toFixed(2)}`}
                    className="mt-1"
                    disabled
                    style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                    prefix="$"
                  />
                </div>

                {salesChannelsConfig.in_store && (
                  <div>
                    <Text strong>Actual Sales - In Store:</Text>
                    <Input
                      value={`${(weeklyTotals.actualSalesInStore || 0).toFixed(2)}`}
                      className="mt-1"
                      disabled
                      style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                      prefix="$"
                    />
                  </div>
                )}

                {salesChannelsConfig.from_app && (
                  <div>
                    <Text strong>Actual Sales - App:</Text>
                    <Input
                      value={`${(weeklyTotals.actualSalesAppOnline || 0).toFixed(2)}`}
                      className="mt-1"
                      disabled
                      style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                      prefix="$"
                    />
                  </div>
                )}

                {salesChannelsConfig.online && (
                  <div>
                    <Text strong>Actual Sales - Online:</Text>
                    <Input
                      value={`${(weeklyTotals.actualSalesOnline || 0).toFixed(2)}`}
                      className="mt-1"
                      disabled
                      style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                      prefix="$"
                    />
                  </div>
                )}

                {/* Dynamic Provider Fields — onboarding Third Party providers only */}
                {providerList.map((provider) => (
                  <div key={provider.provider_name}>
                    <Text strong>Actual Sales - {provider.provider_name}:</Text>
                    <Input
                      value={`${(weeklyTotals[`actualSales${provider.provider_name.replace(/\s+/g, '')}`] || 0).toFixed(2)}`}
                      className="mt-1"
                      disabled
                      style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                      prefix="$"
                    />
                  </div>
                ))}

                <div>
                  {(() => {
                    const weekBreakdown = salesBreakdownNote(weeklyData?.[0]?.dailyData);
                    return (
                      <Tooltip
                        title={
                          weekBreakdown ? (
                            <div className="text-xs leading-5">
                              <div className="font-semibold mb-0.5">Week total excluded from net sales</div>
                              {weekBreakdown.split(' · ').map((part) => (
                                <div key={part}>{part}</div>
                              ))}
                            </div>
                          ) : (
                            'No tax, tips, service, or discounts recorded for this week'
                          )
                        }
                        placement="left"
                      >
                        <Text strong style={{ cursor: 'help', borderBottom: '1px dashed #91caff' }}>
                          Net Sales - Actual:
                        </Text>
                      </Tooltip>
                    );
                  })()}
                  <Text type="secondary" style={{ fontSize: '12px', display: 'block', marginBottom: '4px' }}>
                    (Calculated: In Store + App + Online + Providers) · hover for tax/tips
                  </Text>
                  <Input
                    value={`${(weeklyTotals.netSalesActual || 0).toFixed(2)}`}
                    className="mt-1"
                    disabled
                    style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                    prefix="$"
                  />
                </div>

                <div>
                  <Text strong>Week-to-Date Actual vs Budget Sales (% Over/Under):</Text>
                  <Input
                    value={wtdActualVsBudgetVariance.display}
                    className="mt-1"
                    disabled
                    style={{
                      color: wtdActualVsBudgetVariance.color,
                      backgroundColor: '#fff7ed',
                    }}
                    prefix={wtdActualVsBudgetVariance.isNA ? undefined : '%'}
                  />
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Text strong># Daily Tickets:</Text>
                  </div>
                  <Input
                    value={ensureWholeNumberTickets(weeklyTotals.dailyTickets)}
                    className="mt-1"
                    disabled
                    style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                  />
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Text strong>Average Daily Ticket ($)</Text>

                  </div>
                  <Input
                    value={`${(weeklyTotals.averageDailyTicket || 0).toFixed(2)}`}
                    className="mt-1"
                    disabled
                    style={{ backgroundColor: '#fff7ed', color: '#1890ff' }}
                    prefix="$"
                  />
                </div>
              </Space>
            )}
          </Card>
        </Col>
      </Row>

      <WeeklyModal />

      {/* Weekly Average Data Popup - Show when 3 weeks data available */}
      <Modal
        title="Weekly Average Data Available"
        open={isWeeklyAverageDataPopupVisible}
        onCancel={handleCloseWeeklyAverageDataPopup}
        footer={[
          <Button
            key="manual"
            onClick={handleManualEntry}
            className="border-gray-300 hover:border-gray-400 shadow-md hover:shadow-lg transition-all duration-200"
          >
            Manual
          </Button>,
          <Button
            key="auto"
            type="primary"
            icon={<DollarOutlined />}
            onClick={handleAutoAverage}
            loading={weeklyAverageLoading || isAutoAverageLoading}
            disabled={weeklyAverageLoading || isAutoAverageLoading}
            className="bg-gradient-to-r from-blue-500 to-indigo-500 border-0 shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200"
          >
            Auto
          </Button>,
          <Button
            key="close"
            onClick={handleCloseWeeklyAverageDataPopup}
            className="border-gray-300 hover:border-gray-400 shadow-md hover:shadow-lg transition-all duration-200"
          >
            Close
          </Button>
        ]}
        width={600}
        centered
        maskClosable={false}
        destroyOnClose={true}
        zIndex={10000}
        getContainer={false}
        maskStyle={{ zIndex: 9999 }}
        style={{ zIndex: 10000 }}
        className="weekly-average-modal-top"
      >
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl shadow-md p-4 mb-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-blue-100 p-2 rounded-lg">
                  <span className="text-2xl">📊</span>
                </div>
                <h3 className="text-xl font-bold text-blue-800">
                We Found Your Last 3 Weeks of Data
                </h3>
              </div>
              <p className="text-blue-700 text-base leading-relaxed mb-4">
              Good News: Because you've entered your actual sales and labor data for the past 3 weeks {calendarDateRange?.[0]?.format('MMM DD, YYYY')} - {calendarDateRange?.[1]?.format('MMM DD, YYYY')}, the Auto feature is now active.
              </p>
              <p className="text-yellow-700 text-md leading-relaxed mb-4">When you choose Auto, Growlio will automatically create a budget a for you using your daily averages over the previous 3 weeks. You'll still have full control to review, edit and adjust your budget.</p>
              
              <div className="bg-white rounded-lg p-4 border border-blue-200 mb-4">
                {/* <h4 className="font-semibold text-blue-800 mb-3">Your Options:</h4> */}
                <ul className="list-disc list-inside space-y-2 text-gray-700">
                  <li><span className="font-medium">Auto:</span> When selected, LIO, our AI assistant builds your budget using your last 3 weeks of real sales and labor data — averaged by day of week. This gives you a more accurate daily, data driven plan.</li>
                  <li><span className="font-medium">Manual:</span> Enter all data yourself. A quick warning will appear if it's a future week.</li>
                  <li><span className="font-medium">Close:</span> Return to the week selection screen without making changes.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* Week Warning Modal - Show when trying to add/edit data for previous or next week */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <CalendarOutlined className="text-blue-500" />
            <span>Week Selection Confirmation</span>
          </div>
        }
        open={showWeekWarningModal}
        onCancel={handleWeekWarningCancel}
        footer={[
          <Button key="cancel" onClick={handleWeekWarningCancel}>
            Cancel
          </Button>,
          <Button 
            key="proceed" 
            type="primary" 
            onClick={handleWeekWarningConfirm}
            icon={<CalendarOutlined />}
            style={{ backgroundColor: '#1890ff', borderColor: '#1890ff' }}
          >
            {weekWarningData?.isFutureWeek ? 'Yes to process' : 'Yes, Proceed'}
          </Button>
        ]}
        width={600}
        destroyOnClose={true}
        maskClosable={false}
        zIndex={10001}
        getContainer={false}
        maskStyle={{ zIndex: 10000 }}
        style={{ zIndex: 10001 }}
      >
        {weekWarningData && (
          <div className="text-center">
            <WarningOutlined 
              className="text-6xl mb-4" 
              style={{ fontSize: '64px', color: weekWarningData.isPastWeek ? '#ff4d4f' : '#ff4d4f' }}
            />
            {weekWarningData.isFutureWeek ? (
              <>
                <Title level={4} className="mb-4">
                  {`${pendingActionType === 'edit' ? 'Editing' : 'Adding'} Data to Future Week`}
                </Title>
                
                <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg mb-4">
                  <Text strong className="text-blue-700 mb-2 block">
                    Week Information:
                  </Text>
                  <div className="text-sm text-blue-600 space-y-1">
                    <p>• Selected week: <strong>{weekWarningData.weekStart} - {weekWarningData.weekEnd}</strong></p>
                    {weekWarningData.currentWeekStart && weekWarningData.currentWeekEnd && (
                      <p>• Current week: <strong>{weekWarningData.currentWeekStart} - {weekWarningData.currentWeekEnd}</strong></p>
                    )}
                    <p>• Week difference: <strong>{Math.abs(weekWarningData.daysDifference || 0)} days ahead</strong></p>
                  </div>
                </div>
                
                <div className="bg-blue-50 p-4 rounded-lg mb-4">
                  <Text strong className="text-blue-700 mb-2 block">
                    Future Week Notice:
                  </Text>
                  <div className="text-sm text-blue-600 space-y-1">
                    <p>• You are {pendingActionType === 'edit' ? 'editing' : 'adding'} data to a future week</p>
                    <p>• This is typically used for planning and forecasting budgets</p>
                    <p>• Make sure you have the correct week selected</p>
                    <p>• You can enter budget values for future weeks to plan ahead</p>
                  </div>
                </div>
                
                <div className="text-sm text-gray-600">
                  <p className="mb-2">
                    <strong>Proceed:</strong> Continue {pendingActionType === 'edit' ? 'editing' : 'adding'} data to this future week
                  </p>
                  <p>
                    <strong>Cancel:</strong> Close this dialog and select a different week
                  </p>
                </div>
              </>
            ) : (
              <>
                <Title level={4} className="mb-4">
                  {`${pendingActionType === 'edit' ? 'Editing' : 'Adding'} Data to Past Week`}
                </Title>
                
                <div className="bg-red-50 border border-red-200 p-4 rounded-lg mb-4">
                  <Text strong className="text-red-700 mb-2 block">
                    Week Information:
                  </Text>
                  <div className="text-sm text-red-600 space-y-1">
                    <p>• Selected week: <strong>{weekWarningData.weekStart} - {weekWarningData.weekEnd}</strong></p>
                    {weekWarningData.currentWeekStart && weekWarningData.currentWeekEnd && (
                      <p>• Current week: <strong>{weekWarningData.currentWeekStart} - {weekWarningData.currentWeekEnd}</strong></p>
                    )}
                    <p>• Week difference: <strong>{Math.abs(weekWarningData.daysDifference || 0)} days ago</strong></p>
                  </div>
                </div>
                
                <div className="bg-blue-50 p-4 rounded-lg mb-4">
                  <Text strong className="text-blue-700 mb-2 block">
                    Past Week Warning:
                  </Text>
                  <div className="text-sm text-blue-600 space-y-1">
                    <p>• You are {pendingActionType === 'edit' ? 'editing' : 'adding'} sales data to a week that has already passed</p>
                    <p>• This may affect historical reporting and analysis</p>
                    <p>• Make sure you have the correct week selected</p>
                    <p>• Consider if this data should be {pendingActionType === 'edit' ? 'edited' : 'added'} to the current week instead</p>
                  </div>
                </div>
                
                <div className="text-sm text-gray-600">
                  <p className="mb-2">
                    <strong>Proceed:</strong> Continue {pendingActionType === 'edit' ? 'editing' : 'adding'} data to this week
                  </p>
                  <p>
                    <strong>Cancel:</strong> Close this dialog and select a different week
                  </p>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default SalesTable;
