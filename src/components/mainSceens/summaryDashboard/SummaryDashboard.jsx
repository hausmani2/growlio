import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dayjs from 'dayjs';
import weekOfYear from 'dayjs/plugin/weekOfYear';
dayjs.extend(weekOfYear);
import { Card, Typography, Space, Spin, Empty, Button, message, App, DatePicker, Modal } from 'antd';
import { PlusOutlined, DollarOutlined, ArrowRightOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import useStore from '../../../store/store';
import useRestaurantGoals from '../../../hooks/useRestaurantGoals';
import WeeklySummaryTable from './WeeklySummaryTable';
import PlanYourWeekSummary from './PlanYourWeekSummary';
import DailySpendingPlanTable from './DailySpendingPlanTable';
import SalesDataModal from './SalesDataModal';
import BudgetPlanLioCard from '../../growlioIQ/BudgetPlanLioCard';
import { printUtils } from '../../../utils/printUtils';
// CalendarUtils replaced with Week Picker
import useSalesDataPopup from '../../../utils/useSalesDataPopup';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import {
  clearFirstBudgetCongratsPending,
  getFirstBudgetCongratsPending,
  getNextIncompleteSetupRoute,
  markFirstBudgetCongratsPending,
} from '../../../utils/onboardingUtils';
import FirstBudgetCreatedModal from '../../onBoarding/FirstBudgetCreatedModal';
import { weekRangeForKnownStart } from '../../../utils/weekStart';
import {
  buildDailyPlanRows,
  buildWeekDataForSalesModal,
  extractGoalPercents,
  planHourlyRateFromRows,
} from '../../../utils/budgetPlanUtils';



const { Title } = Typography;

const BUDGET_TUTORIAL_VIDEOS = {
  createBudget: {
    title: 'How to Create a Budget Dashboard',
    modalTitle: 'How to Create a Budget Dashboard',
    embedUrl: 'https://www.youtube.com/embed/2-9RvD6wQq8?rel=0',
  },
  useBudget: {
    title: 'How to Use My Budget',
    modalTitle: 'How to Use My Budget',
    embedUrl: 'https://www.youtube.com/embed/KYXWhQk_kGA?rel=0',
  },
};

const SummaryDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { canCreateBudget, isOwner, loading: roleLoading } = useRestaurantRole();

  // Use local state for calendar to prevent infinite loops
  const [calendarDateRange, setCalendarDateRange] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState(null);
  const [weekPickerValue, setWeekPickerValue] = useState(null);
  const [isVideoModalVisible, setIsVideoModalVisible] = useState(false);
  const [activeBudgetVideoKey, setActiveBudgetVideoKey] = useState('createBudget');
  const restaurantName = useStore((state) => {
    try {
      return typeof state.restaurantName === 'function'
        ? state.restaurantName()
        : state.restaurantName || '';
    } catch {
      return '';
    }
  });
  const [showFirstBudgetCongrats, setShowFirstBudgetCongrats] = useState(
    () =>
      Boolean(location.state?.showFirstBudgetCongrats) ||
      getFirstBudgetCongratsPending()
  );

  useEffect(() => {
    const fromNav = Boolean(location.state?.showFirstBudgetCongrats);
    const fromStorage = getFirstBudgetCongratsPending();
    if (!fromNav && !fromStorage) return;

    setShowFirstBudgetCongrats(true);
    markFirstBudgetCongratsPending();

    // Clear nav state so refresh does not keep re-triggering via history.
    if (fromNav) {
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);

  const handleCloseFirstBudgetCongrats = useCallback(() => {
    clearFirstBudgetCongratsPending();
    setShowFirstBudgetCongrats(false);
  }, []);
  const openVideoInNewTab = useCallback(() => {
    const embedUrl = BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.embedUrl || BUDGET_TUTORIAL_VIDEOS.createBudget.embedUrl;
    // Convert embed -> watch URL for a better "follow along" experience
    const match = String(embedUrl).match(/youtube\.com\/embed\/([^?]+)/i);
    const id = match?.[1] || null;
    const watchUrl = id ? `https://www.youtube.com/watch?v=${id}` : embedUrl;
    window.open(watchUrl, '_blank', 'noopener,noreferrer');
  }, [activeBudgetVideoKey]);

  const restaurantGoals = useStore((state) => state.restaurantGoals);



  // Calendar functions
  const handleCalendarDateChange = useCallback((dates) => {
    setCalendarDateRange(dates);
    setCalendarError(null);
  }, []);

  const selectThisWeek = useCallback(() => {
    const startOfWeek = dayjs().startOf('week');
    const endOfWeek = dayjs().endOf('week');
    const newRange = [startOfWeek, endOfWeek];
    setCalendarDateRange(newRange);
    setCalendarError(null);
    return newRange;
  }, []);

  // Store integration for date selection persistence
  const {
    setSelectedYear,
    setSelectedMonth,
    setSelectedWeek
  } = useStore();
  const selectedLocationId = useStore((s) => s.selectedLocationId);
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

  // Local state for group by selection
  const [groupBy, setGroupBy] = useState('daily');

  // Plan Your Week: week total selected by default; day click drives LIO scope
  const [selectedPlanScope, setSelectedPlanScope] = useState({ type: 'week' });

  useEffect(() => {
    setSelectedPlanScope({ type: 'week' });
  }, [calendarDateRange?.[0]?.format?.('YYYY-MM-DD'), calendarDateRange?.[1]?.format?.('YYYY-MM-DD'), selectedLocationId]);

  useEffect(() => {
    const onViewWeek = () => setSelectedPlanScope({ type: 'week' });
    window.addEventListener('budget-plan-view-week', onViewWeek);
    return () => window.removeEventListener('budget-plan-view-week', onViewWeek);
  }, []);

  // Modal states
  const [isSalesModalVisible, setIsSalesModalVisible] = useState(false);
  const [hasManuallyClosedModal, setHasManuallyClosedModal] = useState(false);
  const [isManuallyTriggered, setIsManuallyTriggered] = useState(false);

  // Weekly average data popup states
  const [isWeeklyAverageDataPopupVisible, setIsWeeklyAverageDataPopupVisible] = useState(false);
  const [weeklyAveragePopupData, setWeeklyAveragePopupData] = useState(null);

  // Sales data popup hook
  const { shouldShowPopup, isLoading: popupLoading, markPopupAsShown } = useSalesDataPopup();

  // Dashboard summary functionality
  const {
    fetchDashboardSummary,
    fetchBudgetAllocationSummary,
    dashboardSummaryData,
    loading: summaryLoading,
    error: summaryError,
    // Weekly average functionality
    checkWeeklyAverageData,
    submitWeeklyAverageData,
    weeklyAverageData,
    weeklyAverageLoading,
    weeklyAverageError,
    getWeeklyAverageLoading,
    getWeeklyAverageError,
    getWeeklyAverageData
  } = useStore();

  // Restaurant goals functionality - using custom hook for professional handling
  const { fetchGoals, refreshGoals } = useRestaurantGoals({
    autoFetch: true,
    refreshOnMount: false,
    componentName: 'SummaryDashboard'
  });

  const getSummaryEntries = useCallback((summary) => {
    if (Array.isArray(summary?.data)) return summary.data;
    if (Array.isArray(summary?.daily_entries)) return summary.daily_entries;
    if (Array.isArray(summary)) return summary;
    return [];
  }, []);

  const planHourlyRate = useMemo(() => {
    const rows = buildDailyPlanRows(dashboardSummaryData, restaurantGoals);
    const goals = extractGoalPercents(restaurantGoals);
    return planHourlyRateFromRows(rows, goals.hourlyRate);
  }, [dashboardSummaryData, restaurantGoals]);

  // Enhanced data validation function with better logging
  const hasValidData = useCallback(() => {
    const isValid = getSummaryEntries(dashboardSummaryData).length > 0;
    

    
    return isValid;
  }, [dashboardSummaryData, getSummaryEntries]);

  // Check if budget exists for the selected week
  const hasBudgetForWeek = useCallback(() => {
    const entries = getSummaryEntries(dashboardSummaryData);
    if (!entries.length) {
      return false;
    }
    
    // Check if any entry has sales_budget > 0
    return entries.some(entry => {
      const salesBudget = parseFloat(entry.sales_budget ?? entry.salesBudget ?? 0) || 0;
      return salesBudget > 0;
    });
  }, [dashboardSummaryData, getSummaryEntries]);

  // Prefill Edit Plan modal Budget Sales from the same daily summary the table shows.
  const selectedWeekDataForEdit = useMemo(() => {
    if (calendarDateRange && calendarDateRange.length === 2) {
      return (
        buildWeekDataForSalesModal(
          calendarDateRange[0],
          calendarDateRange[1],
          dashboardSummaryData
        ) || {
          startDate: calendarDateRange[0].format('YYYY-MM-DD'),
          endDate: calendarDateRange[1].format('YYYY-MM-DD'),
          weekNumber: calendarDateRange[0].week(),
          dailyData: [],
        }
      );
    }
    const currentWeekStart = dayjs().startOf('week');
    const currentWeekEnd = dayjs().endOf('week');
    return (
      buildWeekDataForSalesModal(
        currentWeekStart,
        currentWeekEnd,
        dashboardSummaryData
      ) || {
        startDate: currentWeekStart.format('YYYY-MM-DD'),
        endDate: currentWeekEnd.format('YYYY-MM-DD'),
        weekNumber: currentWeekStart.week(),
        dailyData: [],
      }
    );
  }, [calendarDateRange, dashboardSummaryData]);

  // Use refs to prevent infinite loops and duplicate modals
  const [isInitialized, setIsInitialized] = useState(false);
  const lastDateRange = useRef(null);
  const appliedWeekStartRef = useRef(null);
  const calendarDateRangeRef = useRef(calendarDateRange);
  calendarDateRangeRef.current = calendarDateRange;

  const weekStartDay = restaurantGoals?.week_start_day;
  const weekStartKnown =
    weekStartDay !== undefined && weekStartDay !== null && weekStartDay !== '';

  // Do not snapshot Sunday before Operating Information week_start_day is applied.
  // Rebuild when that day arrives so the table and the week picker stay on the same week.
  useEffect(() => {
    if (!weekStartKnown && !isInitialized) return;
    const day = weekStartKnown ? weekStartDay : 0;
    const anchor = calendarDateRangeRef.current[0] || dayjs();
    const range = weekRangeForKnownStart(day, anchor);
    if (!range) return;
    if (
      appliedWeekStartRef.current === range.weekStartDay &&
      calendarDateRangeRef.current.length === 2
    ) {
      return;
    }
    appliedWeekStartRef.current = range.weekStartDay;
    lastDateRange.current = null;
    setCalendarDateRange([dayjs(range.start), dayjs(range.end)]);
    setWeekPickerValue(dayjs(range.start));
  }, [weekStartKnown, weekStartDay, isInitialized]);
  const hasHandledFailResponse = useRef(false);
  const weeklyAverageModalShown = useRef(null);
  const isProcessingWeek = useRef(false);
  const pendingWeeklyAverageRef = useRef(null); // { dateRangeKey, weeklyData }
  const onboardingGateModalOpenRef = useRef(false);

  const hasThreeWeeksOfData = (weeklyData) =>
    !!(
      weeklyData &&
      weeklyData.status === true &&
      (weeklyData.message === 'Found 3 previous week(s) of data.' ||
        weeklyData.has_three_weeks_data === true ||
        weeklyData.message?.toLowerCase().includes('found 3 previous week'))
    );
  const readableBudgetFallbackRef = useRef(false);

  const showOnboardingRequiredModal = useCallback(() => {
    if (onboardingGateModalOpenRef.current) return;
    onboardingGateModalOpenRef.current = true;

    Modal.confirm({
      title: 'Complete onboarding to continue',
      content:
        'To enter budgeted sales, please complete onboarding first so we can set up your restaurant details correctly.',
      okText: 'Complete onboarding',
      cancelText: 'Close',
      centered: true,
      maskClosable: true,
      onOk: () => {
        navigate(nextSetupRoute);
      },
      onCancel: () => {},
      afterClose: () => {
        onboardingGateModalOpenRef.current = false;
      },
    });
  }, [navigate, nextSetupRoute]);

  // Fetch dashboard summary data for selected date range
  const fetchSummaryData = useCallback(async (startDate, endDate, groupBy = 'daily') => {
    if (!startDate || !endDate) return;
    if (!isSetupComplete) return null;

    try {
      return await fetchDashboardSummary(startDate, endDate, groupBy);
    } catch (error) {
      console.error('Error in fetchDashboardSummary:', error);
      return null;
    }
  }, [fetchDashboardSummary, isSetupComplete]);

  useEffect(() => {
    const loadLatestReadableBudget = async () => {
      if (!isSetupComplete || isOwner || roleLoading || summaryLoading || !isInitialized || appliedWeekStartRef.current === null || hasValidData() || readableBudgetFallbackRef.current) {
        return;
      }

      readableBudgetFallbackRef.current = true;

      try {
        const searchStart = dayjs().subtract(12, 'week').startOf('week').format('YYYY-MM-DD');
        const searchEnd = dayjs().add(4, 'week').endOf('week').format('YYYY-MM-DD');
        const response = await fetchDashboardSummary(searchStart, searchEnd, 'daily');
        const entries = getSummaryEntries(response);

        const budgetEntry = [...entries]
          .reverse()
          .find((entry) => Number(entry?.sales_budget || entry?.salesBudget || 0) > 0) || entries[entries.length - 1];

        const budgetDate = budgetEntry?.date || budgetEntry?.day;
        if (!budgetDate) return;

        const budgetWeekStart = dayjs(budgetDate).startOf('week');
        const budgetWeekEnd = dayjs(budgetDate).endOf('week');

        lastDateRange.current = null;
        setWeekPickerValue(budgetWeekStart);
        setCalendarDateRange([budgetWeekStart, budgetWeekEnd]);
        await fetchSummaryData(budgetWeekStart.format('YYYY-MM-DD'), budgetWeekEnd.format('YYYY-MM-DD'), groupBy);
      } catch (error) {
        console.error('Error loading latest readable budget:', error);
      }
    };

    loadLatestReadableBudget();
  }, [isSetupComplete, isOwner, roleLoading, summaryLoading, isInitialized, hasValidData, fetchDashboardSummary, fetchSummaryData, groupBy, getSummaryEntries]);

  // Auto-fetch data when calendar dates are set and component is initialized
  useEffect(() => {
    try {
      
      if (isInitialized && calendarDateRange.length === 2) {
        const startDate = calendarDateRange[0].format('YYYY-MM-DD');
        const endDate = calendarDateRange[1].format('YYYY-MM-DD');
        
        
        // Only fetch if we haven't already fetched for this date range
        const currentRangeKey = `${startDate}-${endDate}`;
        if (currentRangeKey !== lastDateRange.current) {
          lastDateRange.current = currentRangeKey;
          fetchSummaryData(startDate, endDate, groupBy);
        } 
      }
    } catch (error) {
      console.error('Error in auto-fetch useEffect:', error);
    }
  }, [isInitialized, calendarDateRange, fetchSummaryData, groupBy]);

  const skipInitialLocationRefetch = useRef(true);

  // Refetch budget page data when the header location changes (same date range).
  useEffect(() => {
    if (skipInitialLocationRefetch.current) {
      skipInitialLocationRefetch.current = false;
      return;
    }
    if (!isSetupComplete || !selectedLocationId || !isInitialized || calendarDateRange.length !== 2) {
      return;
    }
    lastDateRange.current = null;
    const startDate = calendarDateRange[0].format('YYYY-MM-DD');
    const endDate = calendarDateRange[1].format('YYYY-MM-DD');
    fetchSummaryData(startDate, endDate, groupBy);
    fetchBudgetAllocationSummary?.(startDate, endDate).catch(() => {});
  }, [selectedLocationId, isSetupComplete, isInitialized, calendarDateRange, fetchSummaryData, fetchBudgetAllocationSummary, groupBy]);

  // Handle date change from calendar
  const handleDateChange = useCallback((dates) => {
    if (dates && dates.length === 2) {
      const startDate = dates[0].format('YYYY-MM-DD');
      const endDate = dates[1].format('YYYY-MM-DD');
      
      // Update calendar state first
      handleCalendarDateChange(dates);
      
      // Reset modal states for new date selection
      setHasManuallyClosedModal(false);
      setIsManuallyTriggered(false);
      hasHandledFailResponse.current = false;
      
      // Reset weekly average popup state
      setIsWeeklyAverageDataPopupVisible(false);
      setWeeklyAveragePopupData(null);
      
      // Fetch the data directly
      fetchSummaryData(startDate, endDate, groupBy);
    }
  }, [fetchSummaryData, groupBy, handleCalendarDateChange]);

  // Process week selection - Check for data first, then weekly average
  const processWeekSelection = useCallback(async (start, end) => {
    const startDate = start.format('YYYY-MM-DD');
    const endDate = end.format('YYYY-MM-DD');
    const dateRangeKey = `${startDate}-${endDate}`;

    if (!isSetupComplete) {
      return;
    }
    
    // Prevent duplicate processing
    if (isProcessingWeek.current === dateRangeKey) {
      return;
    }
    
    // Mark as processing
    isProcessingWeek.current = dateRangeKey;
    
    // Reset modal states for new date range
    const currentRangeKey = `${startDate}-${endDate}`;
    if (currentRangeKey !== lastDateRange.current) {
      lastDateRange.current = currentRangeKey;
      weeklyAverageModalShown.current = null;
      hasHandledFailResponse.current = false;
      
      // Reset modal states
      setHasManuallyClosedModal(false);
      setIsManuallyTriggered(false);
      setIsWeeklyAverageDataPopupVisible(false);
      setWeeklyAveragePopupData(null);
    }
    
    try {
      // Step 1: Fetch dashboard summary and check if selected week has data
      const summaryResponse = await fetchDashboardSummary(startDate, endDate, groupBy);
      
      // Week already has budgeted sales — show table, never offer Auto/LIO.
      const hasBudgetData = getSummaryEntries(summaryResponse).some((entry) => {
        const salesBudget = parseFloat(entry?.sales_budget ?? entry?.salesBudget ?? 0) || 0;
        return salesBudget > 0;
      });
      if (hasBudgetData) {
        isProcessingWeek.current = null;
        return;
      }
      
      // Step 2: If no data, check for weekly average data
      // Only check if we haven't shown the modal for this date range
      if (weeklyAverageModalShown.current !== dateRangeKey) {
        try {
          const weeklyData = await checkWeeklyAverageData(null, startDate, endDate);
          
          // Check if API response indicates 3 weeks data is available
          const hasThreeWeeks = hasThreeWeeksOfData(weeklyData);
          
          // Do NOT open the Weekly Average modal here.
          // We only show it AFTER user clicks "Yes, Proceed" in the existing Week Selection Confirmation modal.
          if (hasThreeWeeks && weeklyAverageModalShown.current !== dateRangeKey) {
            pendingWeeklyAverageRef.current = { dateRangeKey, weeklyData };
          }
        } catch (weeklyError) {
          // Silently fail - don't block user flow if weekly average check fails
          console.error('Weekly average check failed:', weeklyError);
        }
      }
    } catch (error) {
      console.error('Error in week selection:', error);
      // Fallback: fetch summary data normally
      await fetchSummaryData(startDate, endDate, groupBy);
    } finally {
      // Reset processing flag after a delay to allow modal to show
      setTimeout(() => {
        isProcessingWeek.current = null;
      }, 1000);
    }
  }, [checkWeeklyAverageData, fetchDashboardSummary, fetchSummaryData, groupBy, getSummaryEntries, isSetupComplete]);

  // New: Week Picker change handler (single week selection like Enter Weekly Data)
  const handleWeekPickerChange = useCallback(async (date) => {
    if (!date) return;
    const knownRange = weekStartKnown
      ? weekRangeForKnownStart(weekStartDay, date)
      : null;
    const start = knownRange ? dayjs(knownRange.start) : dayjs(date).startOf('week');
    const end = knownRange ? dayjs(knownRange.end) : dayjs(date).endOf('week');

    
    setWeekPickerValue(date);
    setCalendarDateRange([start, end]);
    
    // Process week selection (checks for data first, then weekly average)
    await processWeekSelection(start, end);
  }, [processWeekSelection, weekStartDay, weekStartKnown]);

  // Handle group by selection
  const handleGroupByChange = useCallback((groupByValue) => {
    setGroupBy(groupByValue);
    // Refetch data with new group by if we have a date range
    if (calendarDateRange && calendarDateRange.length === 2) {
      if (!isSetupComplete) return;
      const startDate = calendarDateRange[0].format('YYYY-MM-DD');
      const endDate = calendarDateRange[1].format('YYYY-MM-DD');
      fetchSummaryData(startDate, endDate, groupByValue);
    }
  }, [calendarDateRange, fetchSummaryData, isSetupComplete]);

  // Handle sales modal visibility
  const handleShowSalesModal = () => {
    if (!canCreateBudget) {
      message.warning('Your role can view budgets and close days, but cannot create or edit budgets.');
      return;
    }
    if (!isSetupComplete) {
      showOnboardingRequiredModal();
      return;
    }
    // Ensure we have a valid date range before opening the modal
    if (!calendarDateRange || calendarDateRange.length !== 2) {
      // If no date range is selected, use the current week
      const currentWeekRange = selectThisWeek();
    }
    
    setIsSalesModalVisible(true);
    setIsManuallyTriggered(true); // Mark as manually triggered (for future use)
  };

  const handleCloseSalesModal = () => {
    setIsSalesModalVisible(false);
    setHasManuallyClosedModal(true);
    setIsManuallyTriggered(false); // Reset manual trigger state
    // Reset the fail response handler when modal is manually closed
    hasHandledFailResponse.current = false;
  };

  // Handle data saved callback - close modal, refresh data, then go to budget screen
  const handleDataSaved = async () => {
    setHasManuallyClosedModal(false);
    setIsManuallyTriggered(false);
    setIsSalesModalVisible(false);

    if (calendarDateRange && calendarDateRange.length === 2) {
      const startDate = calendarDateRange[0].format('YYYY-MM-DD');
      const endDate = calendarDateRange[1].format('YYYY-MM-DD');
      await fetchSummaryData(startDate, endDate, groupBy);
    }

    message.success('Sales data added successfully! 🎉');
    markPopupAsShown();
    if (location.pathname !== '/dashboard/budget') {
      navigate('/dashboard/budget');
    }
  };

  const handleFlashMessageButtonClick = () => {
    markPopupAsShown();
    navigate('/dashboard/budget');
  };

  // Handle weekly average data popup actions
  const handleAutoAverage = async () => {
    try {
      if (calendarDateRange && calendarDateRange.length === 2) {
        const startDate = calendarDateRange[0].format('YYYY-MM-DD');
        const endDate = calendarDateRange[1].format('YYYY-MM-DD');
        const dateRangeKey = `${startDate}-${endDate}`;
        
        
        // Close modal immediately to prevent duplicate clicks
        setIsWeeklyAverageDataPopupVisible(false);
        
        // Submit the previous 3 weeks data via POST API (same endpoint)
        await submitWeeklyAverageData(null, startDate, endDate, {
          use_previous_data: true
        });
        
        // Mark as shown so it doesn't show again
        weeklyAverageModalShown.current = dateRangeKey;
        
        message.success('Previous 3 weeks data applied successfully! 🎉');
        
        // Return to dashboard - refresh the dashboard data
        await fetchSummaryData(startDate, endDate, groupBy);
      }
    } catch (error) {
      console.error('Error using auto average:', error);
      message.error('Failed to apply previous data. Please try again.');
      // Re-open modal on error so user can try again
      setIsWeeklyAverageDataPopupVisible(true);
    }
  };

  const handleLetLioCreateBudget = async () => {
    if (!canCreateBudget) {
      message.warning('Your role can view budgets and close days, but cannot create or edit budgets.');
      return;
    }
    if (!isSetupComplete) {
      showOnboardingRequiredModal();
      return;
    }
    if (!calendarDateRange || calendarDateRange.length !== 2) {
      message.warning('Select a week first.');
      return;
    }

    const startDate = calendarDateRange[0].format('YYYY-MM-DD');
    const endDate = calendarDateRange[1].format('YYYY-MM-DD');

    try {
      const weeklyData = await checkWeeklyAverageData(null, startDate, endDate);
      if (!hasThreeWeeksOfData(weeklyData)) {
        message.info(
          'LIO needs 3 weeks of sales and labor data before it can build this budget. Enter those weeks first, or create this budget manually.'
        );
        return;
      }
      setWeeklyAveragePopupData(weeklyData);
      setIsWeeklyAverageDataPopupVisible(true);
    } catch (error) {
      console.error('Error opening LIO budget window:', error);
      message.error('Could not open the LIO budget window. Please try again.');
    }
  };

  const handleManualEntry = () => {
    setIsWeeklyAverageDataPopupVisible(false);
    
    // Directly open sales modal - SalesDataModal will handle week confirmation internally
    handleShowSalesModal();
  };

  const handleCloseWeeklyAverageDataPopup = () => {
    setIsWeeklyAverageDataPopupVisible(false);
    // Return to week selection state without making changes
    setWeeklyAveragePopupData(null);
  };

  // Print handler - directly print report only
  const handlePrint = useCallback(() => {
    printUtils.handleSummaryPrint(dashboardSummaryData);
  }, [dashboardSummaryData]);

  // Sync calendar state with store state (for backward compatibility)
  useEffect(() => {
    if (calendarDateRange && calendarDateRange.length === 2) {
      const startDate = calendarDateRange[0];
      setSelectedYear(startDate.year());
      setSelectedMonth(startDate.month() + 1);
      setSelectedWeek(`${startDate.year()}_${startDate.week()}`);
    }
  }, [calendarDateRange, setSelectedYear, setSelectedMonth, setSelectedWeek]);

  // Initialize restaurant ID and fetch initial data (only once)
  useEffect(() => {
    
    if (isInitialized) return;
    
    const initializeDashboard = async () => {
      try {
        // Fetch goals using the custom hook
        await fetchGoals();
        setIsInitialized(true);
      } catch (error) {
        console.error('❌ Error initializing dashboard:', error);
        setIsInitialized(true); // Still set initialized to allow UI to render
      }
    };

    initializeDashboard();
  }, [isInitialized, fetchGoals]);

  // Fetch restaurant goals when navigating to budget page
  useEffect(() => {
    if (location.pathname !== '/dashboard/budget') return;
    fetchGoals(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Fetch data when date range changes (but not on initial load)
  useEffect(() => {
    if (!isInitialized) return;
    
    const currentDateRange = calendarDateRange && calendarDateRange.length === 2 
      ? `${calendarDateRange[0].format('YYYY-MM-DD')}-${calendarDateRange[1].format('YYYY-MM-DD')}`
      : null;
    
    if (currentDateRange && currentDateRange !== lastDateRange.current) {
      lastDateRange.current = currentDateRange;
      // Reset the fail response handler for new date range
      hasHandledFailResponse.current = false;
      // Reset modal states for new date range
      setHasManuallyClosedModal(false);
      const startDate = calendarDateRange[0].format('YYYY-MM-DD');
      const endDate = calendarDateRange[1].format('YYYY-MM-DD');
      fetchSummaryData(startDate, endDate, groupBy);
    }
  }, [calendarDateRange, fetchSummaryData, groupBy]);

  // Handle API response changes to show modal or flash message
  useEffect(() => {
    // Only run when we have a valid API response and we're not loading
    if (!summaryLoading && dashboardSummaryData !== null && dashboardSummaryData !== undefined) {

      
      const hasNoData = !hasValidData();
      
      // Get current date range key
      const currentDateRange = calendarDateRange && calendarDateRange.length === 2 
        ? `${calendarDateRange[0].format('YYYY-MM-DD')}-${calendarDateRange[1].format('YYYY-MM-DD')}`
        : null;
      
      // Only show sales modal if:
      // 1. We have no data
      // 2. We're not showing any other modals
      // 3. Weekly average modal hasn't been shown for this date range
      // 4. We haven't already handled this response
      if (hasNoData && 
          isSetupComplete &&
          groupBy === 'daily' && 
          !hasManuallyClosedModal && 
          !isSalesModalVisible && 
          !isWeeklyAverageDataPopupVisible && // Don't show if weekly average popup is visible
          weeklyAverageModalShown.current !== currentDateRange && // Don't show if weekly average was shown
          !hasHandledFailResponse.current) {
        hasHandledFailResponse.current = true;
        setIsSalesModalVisible(true);
        setIsManuallyTriggered(false); // Mark as automatically triggered (for future use)
      }
      // Flash message is now controlled by the hook - no need to manually manage it
      // Auto-opened empty-week modal can close once data lands — never force-close Edit Plan.
      if (hasValidData() && isSalesModalVisible && !isManuallyTriggered) {
        setIsSalesModalVisible(false);
      }
    }
  }, [dashboardSummaryData, summaryLoading, hasValidData, groupBy, isWeeklyAverageDataPopupVisible, calendarDateRange, isSalesModalVisible, isManuallyTriggered]);



  return (
    <App>
      {/* Weekly Average Data Popup - Show at top when 3 weeks data available - HIGHEST PRIORITY */}
      <Modal
        title="Weekly Average Data Available"
        open={isWeeklyAverageDataPopupVisible && !showFirstBudgetCongrats}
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
            loading={weeklyAverageLoading}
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
                  <li><span className="font-medium">Manual:</span> Enter all data yourself. A quick warning will appear if it’s a future week.</li>
                  <li><span className="font-medium">Close:</span> Return to the week selection screen without making changes.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <div className="w-full mx-auto">
        {/* Enhanced Header Section */}
        <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-6 mb-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-3 border-b border-gray-200">
            {/* Left Side - Title and Description */}
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h1 className="text-3xl font-bold text-orange-600">
                  Plan Your Week
                </h1>
                <button
                  onClick={() => {
                    // Show the right tutorial based on whether a budget exists.
                    setActiveBudgetVideoKey(hasBudgetForWeek() ? 'useBudget' : 'createBudget');
                    setIsVideoModalVisible(true);
                  }}
                  className="text-orange-600 hover:text-orange-700 transition-colors"
                  title="Watch tutorial video"
                  aria-label="Info about Plan Your Week"
                >
                  <InfoCircleOutlined className="text-lg" />
                </button>
              </div>
              <p className="text-gray-600 text-lg">
                Start with sales. Plan what you can spend. See what you could keep.
              </p>
            </div>
            
            {/* Right Side - Week Picker. Hidden until the saved week start is applied. */}
            <div className="flex flex-col sm:flex-row items-center gap-4">
              {calendarDateRange.length === 2 ? (
                <DatePicker
                  picker="week"
                  value={weekPickerValue}
                  onChange={handleWeekPickerChange}
                  style={{ width: 220 }}
                  allowClear={false}
                  data-guidance="week_selector"
                  format={(value) => {
                    if (!value) return 'Select week';
                    const start = dayjs(value).startOf('week');
                    const end = dayjs(value).endOf('week');
                    return `${start.format('MMM D')} – ${end.format('MMM D, YYYY')}`;
                  }}
                />
              ) : (
                <Spin size="small" />
              )}
            </div>
          </div>
          
        </div>

      {/* Enhanced Flash Message for Sales Budget */}
      {/* COMMENTED OUT: Update My Day popup disabled */}
      {/* {shouldShowPopup && (
        <Modal
          title="Update My Day"
          open={shouldShowPopup}
          onCancel={markPopupAsShown}
          footer={[
            <Button
              key="update"
              size="middle"
              type="primary"
              icon={<DollarOutlined />}
              onClick={handleFlashMessageButtonClick}
              className="bg-gradient-to-r from-green-500 to-emerald-500 border-0 shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200"
            >
              Update My Day
              <ArrowRightOutlined />
            </Button>,
            <Button
              key="dismiss"
              size="middle"
              onClick={markPopupAsShown}
              className="border-gray-300 hover:border-gray-400 shadow-md hover:shadow-lg transition-all duration-200"
            >
              Dismiss
            </Button>
          ]}
        
        >
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl shadow-md p-4 mb-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-lg font-bold text-green-800">
                  Keep Your Sales Data Updated
                </h3>
              </div>
              <p className="text-green-700 text-base leading-relaxed">
                Enter your sales data daily to ensure your dashboard reflects accurate and up-to-date results. Use the button below to go to the Sales Data page.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
             
            </div>
          </div>
          </div>
        </Modal>
      )} */}
      {/* Show tutorial section only when no budget exists for the selected week */}
      {isSetupComplete && !hasBudgetForWeek() && !summaryLoading && (
        <div className="p-3 bg-white rounded-xl shadow-lg border border-gray-100 mb-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-base text-orange-600">
              Watch a tutorial on how to create a{' '}
              <button
                type="button"
                onClick={() => {
                  setActiveBudgetVideoKey('createBudget');
                  setIsVideoModalVisible(true);
                }}
                className="text-purple-600 hover:text-purple-700 underline decoration-transparent hover:decoration-current transition-colors"
                title="Watch: How to Create a Budget Dashboard"
              >
                Budget Dashboard
              </button>
            </p>
            <button
              onClick={() => {
                setActiveBudgetVideoKey('createBudget');
                setIsVideoModalVisible(true);
              }}
              className="text-blue-600 hover:text-blue-800 transition-colors font-medium text-base border border-blue-600 rounded-md px-4 py-2"
              title="Watch: How to Create a Budget Dashboard"
              aria-label="Watch: How to Create a Budget Dashboard"
              type="button"
            >
              Watch Video
            </button>
          </div>
        </div>
      )}

      {/* After a budget exists, show the "How to Use My Budget" tutorial from the Budget screen */}
      {isSetupComplete && hasBudgetForWeek() && !summaryLoading && (
        <div className="p-3 bg-white rounded-xl shadow-lg border border-gray-100 mb-5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-base text-orange-600">
              Watch a tutorial on{' '}
              <button
                type="button"
                className="text-purple-600 hover:text-purple-700 underline decoration-transparent hover:decoration-current transition-colors"
                onClick={() => {
                  setActiveBudgetVideoKey('useBudget');
                  setIsVideoModalVisible(true);
                }}
                title="Watch: How to Use My Budget"
              >
                How to Use My Budget
              </button>
            </p>
            <button
              onClick={() => {
                setActiveBudgetVideoKey('useBudget');
                setIsVideoModalVisible(true);
              }}
              className="text-blue-600 hover:text-blue-800 transition-colors font-medium text-base border border-blue-600 rounded-md px-4 py-2"
              title="Watch: How to Use My Budget"
              aria-label="Watch: How to Use My Budget"
              type="button"
            >
              Watch Video
            </button>
          </div>
        </div>
      )}

      {!isSetupComplete ? (
        <Card>
          <div className="text-center py-8">
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <div>
                  <p className="text-gray-600 mb-4">
                    Complete your restaurant setup before creating or viewing a budget.
                  </p>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={showOnboardingRequiredModal}
                    size="large"
                    disabled={!canCreateBudget}
                    className="bg-orange-500 hover:bg-orange-600 border-0"
                  >
                    {canCreateBudget
                      ? `Enter Your Budgets Sales for The week of ${calendarDateRange?.[0]?.format('MMM D')} - ${calendarDateRange?.[1]?.format('MMM D')}`
                      : 'Budget creation is owner/manager only'}
                  </Button>
                </div>
              }
            />
          </div>
        </Card>
      ) : (
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        {calendarDateRange && calendarDateRange.length === 2 ? (
          <>
            {(summaryLoading || weeklyAverageLoading) ? (
              <Card>
                <div className="text-center py-8">
                  <Spin size="large" />
                  <p className="mt-4 text-gray-600">
                    {summaryLoading ? 'Loading dashboard data...' : 'Checking weekly average data...'}
                  </p>
                </div>
              </Card>
            ) : !hasValidData() ? (
              <Card>
                <div className="text-center py-8">
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      <div>
                        <p className="text-gray-600 mb-4">
                          {dashboardSummaryData?.message || `No ${groupBy} dashboard data found for the selected date range.`}
                        </p>
                        {groupBy === 'daily' && (
                          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                            <Button
                              type="primary"
                              icon={<PlusOutlined />}
                              onClick={handleShowSalesModal}
                              size="large"
                              disabled={!canCreateBudget}
                            >
                              {canCreateBudget
                                ? `Enter Your Budgets Sales for The week of ${calendarDateRange[0]?.format('MMM D')} - ${calendarDateRange[1]?.format('MMM D')}`
                                : 'Budget creation is owner/manager only'}
                            </Button>
                            {canCreateBudget && (
                              <Button
                                icon={<DollarOutlined />}
                                onClick={handleLetLioCreateBudget}
                                size="large"
                                loading={weeklyAverageLoading}
                                className="border-orange-500 text-orange-600 hover:border-orange-600 hover:text-orange-700"
                              >
                                Let LIO Create Your Budget
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    }
                  />
                </div>
                <div>
                 
                </div>
              </Card>
            ) : (
              <>
                <PlanYourWeekSummary
                  dashboardSummaryData={dashboardSummaryData}
                  restaurantGoals={restaurantGoals}
                  canEdit={canCreateBudget}
                  onAdjustSales={handleShowSalesModal}
                />
                {groupBy === 'week' ? (
                  <WeeklySummaryTable
                    dashboardSummaryData={dashboardSummaryData}
                    loading={summaryLoading}
                    error={summaryError}
                  />
                ) : (
                  <DailySpendingPlanTable
                    dashboardSummaryData={dashboardSummaryData}
                    restaurantGoals={restaurantGoals}
                    loading={summaryLoading}
                    error={summaryError}
                    selectedScope={selectedPlanScope}
                    onSelectScope={setSelectedPlanScope}
                    onEditPlan={handleShowSalesModal}
                    onDataRefresh={async () => {
                      if (calendarDateRange && calendarDateRange.length === 2) {
                        const startDate = calendarDateRange[0].format('YYYY-MM-DD');
                        const endDate = calendarDateRange[1].format('YYYY-MM-DD');
                        await fetchSummaryData(startDate, endDate, groupBy);
                      }
                    }}
                    onPrint={handlePrint}
                  />
                )}
                <BudgetPlanLioCard
                  startDate={calendarDateRange?.[0]?.format('YYYY-MM-DD')}
                  endDate={calendarDateRange?.[1]?.format('YYYY-MM-DD')}
                  selectedScope={selectedPlanScope}
                  canEditTargets={canCreateBudget}
                  currentHourlyRate={planHourlyRate}
                  onViewWeek={() => setSelectedPlanScope({ type: 'week' })}
                  onApplied={async () => {
                    if (calendarDateRange && calendarDateRange.length === 2) {
                      const startDate = calendarDateRange[0].format('YYYY-MM-DD');
                      const endDate = calendarDateRange[1].format('YYYY-MM-DD');
                      await fetchSummaryData(startDate, endDate, groupBy);
                    }
                  }}
                />
              </>
            )}
          </>
        ) : (
          <Card>
            <div className="text-center py-8">
              <Spin size="large" />
              <p className="mt-4 text-gray-600">Loading dashboard data...</p>
            </div>
          </Card>
        )}
      </Space>
      )}

      <SalesDataModal
        visible={isSetupComplete && isSalesModalVisible}
        onCancel={handleCloseSalesModal}
        onDataSaved={handleDataSaved}
        onWeekConfirmationProceed={async ({ startDate, endDate }) => {
          try {
            // Auto/LIO is only for empty weeks — never after Edit Plan on a week that already has budget.
            if (!startDate || !endDate || groupBy !== 'daily') return;
            if (hasBudgetForWeek()) return;
            const dateRangeKey = `${startDate}-${endDate}`;
            if (weeklyAverageModalShown.current === dateRangeKey) return;

            const pending = pendingWeeklyAverageRef.current;
            const weeklyData = pending?.dateRangeKey === dateRangeKey
              ? pending.weeklyData
              : await checkWeeklyAverageData(null, startDate, endDate);
            const hasThreeWeeks = hasThreeWeeksOfData(weeklyData);

            if (hasThreeWeeks) {
              weeklyAverageModalShown.current = dateRangeKey;
              pendingWeeklyAverageRef.current = null;
              setWeeklyAveragePopupData(weeklyData);
              // Open on next tick so the week confirmation overlay is fully gone
              setTimeout(() => {
                setIsWeeklyAverageDataPopupVisible(true);
              }, 0);
            }
          } catch (e) {
            console.error('Error checking weekly average after week confirmation:', e);
          }
        }}
        selectedWeekData={selectedWeekDataForEdit}
        autoOpenFromSummary={true}
        isManuallyTriggered={isManuallyTriggered}
        onLetLioCreateBudget={
          canCreateBudget && !hasBudgetForWeek()
            ? handleLetLioCreateBudget
            : undefined
        }
      />

      <FirstBudgetCreatedModal
        open={showFirstBudgetCongrats}
        restaurantName={restaurantName}
        onClose={handleCloseFirstBudgetCongrats}
      />

      {/* YouTube Video Tutorial Modal */}
      <Modal
        title={BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.modalTitle || 'Budget Tutorial'}
        open={isVideoModalVisible}
        onCancel={() => setIsVideoModalVisible(false)}
        footer={[
          <Button
            key="corner"
            onClick={() => {
              const embedUrl =
                BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.embedUrl || BUDGET_TUTORIAL_VIDEOS.createBudget.embedUrl;
              const title =
                BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.modalTitle || BUDGET_TUTORIAL_VIDEOS.createBudget.modalTitle;
              window.dispatchEvent(
                new CustomEvent('growlio:youtubePlayer', {
                  detail: { action: 'open', title, embedUrl },
                })
              );
              setIsVideoModalVisible(false);
            }}
          >
            Play in corner
          </Button>,
          <Button key="open" onClick={openVideoInNewTab}>
            Open in new tab
          </Button>,
          <Button key="close" type="primary" onClick={() => setIsVideoModalVisible(false)} className="bg-orange-500 border-orange-500">
            Close
          </Button>,
        ]}
        width={900}
        centered
        destroyOnClose={true}
        maskClosable={true}
      >
        <div className="flex flex-wrap gap-2 mb-4">
          <Button
            type={activeBudgetVideoKey === 'createBudget' ? 'primary' : 'default'}
            onClick={() => setActiveBudgetVideoKey('createBudget')}
            className={activeBudgetVideoKey === 'createBudget' ? 'bg-orange-500 border-orange-500' : ''}
          >
            How to Create
          </Button>
          <Button
            type={activeBudgetVideoKey === 'useBudget' ? 'primary' : 'default'}
            onClick={() => setActiveBudgetVideoKey('useBudget')}
            className={activeBudgetVideoKey === 'useBudget' ? 'bg-orange-500 border-orange-500' : ''}
          >
            How to Use
          </Button>
        </div>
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
            src={BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.embedUrl || BUDGET_TUTORIAL_VIDEOS.createBudget.embedUrl}
            title={BUDGET_TUTORIAL_VIDEOS[activeBudgetVideoKey]?.title || BUDGET_TUTORIAL_VIDEOS.createBudget.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </Modal>

    </div>
    </App>
  );
};

// PropTypes for better type safety
SummaryDashboard.propTypes = {
  // This component doesn't receive props, but we can document it for future use
};

export default SummaryDashboard;
