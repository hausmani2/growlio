import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { Modal, Button, Input, Table, Card, Row, Col, Typography, Space, Divider, message, Spin, Empty, notification } from 'antd';
import { PlusOutlined, EditOutlined, CalculatorOutlined, SaveOutlined, DollarOutlined, ArrowRightOutlined, ExclamationCircleOutlined, UserOutlined, QuestionCircleOutlined, CalendarOutlined, WarningOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import useStore from '../../../store/store';
import { apiGet } from '../../../utils/axiosInterceptors';
import ToggleSwitch from '../../buttons/ToggleSwitch';
import { CalendarHelpers } from '../../../utils/CalendarHelpers';
import {
  CANNOT_CLOSE_DAY_WITH_DATA_MESSAGE,
  dayHasExistingOperatingData,
  isDayCurrentlyOpen,
  showCannotCloseDayWithDataModal,
} from '../../../utils/dayCloseGuard';
import { sanitizeDecimalInput } from '../../../utils/formatUtils';
import { salesBasisNote } from '../../../utils/salesBasis';

const getSummaryEntries = (summary) => {
  if (Array.isArray(summary?.data)) return summary.data;
  if (Array.isArray(summary?.daily_entries)) return summary.daily_entries;
  if (Array.isArray(summary)) return summary;
  return [];
};

const { Title, Text } = Typography;
const NEW_USER_GUIDE_VIDEO_EMBED_URL = 'https://www.youtube.com/embed/aXUSZtOxN-k';

const SalesDataModal = ({
  visible,
  onCancel,
  selectedWeekData,
  onDataSaved,
  autoOpenFromSummary = false,
  isManuallyTriggered = false,
  onWeekConfirmationProceed,
  onLetLioCreateBudget
}) => {
  // Navigation hook
  const navigate = useNavigate();

  // Store integration
  const {
    saveDashboardData,
    loading: storeLoading,
    completeOnboardingData,
    restaurantGoals,
    getRestaurentGoal,
    dashboardSummaryData,
    fetchDashboardSummary,
    hasAverageHourlyRateForWeek,
    dashboardData,
    weeklyAverageLoading,
  } = useStore();

  // Get providers from onboarding data
  const getProviders = () => {
    if (!completeOnboardingData || !completeOnboardingData['Food Cost Details'] || !completeOnboardingData['Food Cost Details'].data) {
      return [];
    }
    return completeOnboardingData['Food Cost Details'].data.providers || [];
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    weeklyTotals: {
      salesBudget: 0,
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      dailyTickets: 0,
      averageDailyTicket: 0,
      average_hourly_rate: 0
    },
    dailyData: []
  });

  // Add state for the budget validation modal
  const [showBudgetValidationModal, setShowBudgetValidationModal] = useState(false);
  const [openDaysWithoutBudget, setOpenDaysWithoutBudget] = useState([]);

  // Add state for the labor rate confirmation modal
  const [showLaborRateConfirmationModal, setShowLaborRateConfirmationModal] = useState(false);
  const [laborRateConfirmed, setLaborRateConfirmed] = useState(false);
  const [showPopupDelay, setShowPopupDelay] = useState(false);
  const [showLaborRateInput, setShowLaborRateInput] = useState(false);
  const [previousWeekLaborRate, setPreviousWeekLaborRate] = useState(null);
  const [previousWeekHasBudget, setPreviousWeekHasBudget] = useState(false);
  const [defaultAvgHourlyRate, setDefaultAvgHourlyRate] = useState(null);
  const [laborRateDataReady, setLaborRateDataReady] = useState(false);
  const [showEditWeeklyRateWarningModal, setShowEditWeeklyRateWarningModal] = useState(false);
  const [selectedLaborRateChoice, setSelectedLaborRateChoice] = useState(null); // 'current' or 'previous'
  const [newLaborRateValue, setNewLaborRateValue] = useState('');

  // Add state for the week confirmation modal
  const [showWeekConfirmationModal, setShowWeekConfirmationModal] = useState(false);
  const [weekStatus, setWeekStatus] = useState(null);
  const [weekConfirmed, setWeekConfirmed] = useState(false);
  const [isGuideVideoModalVisible, setIsGuideVideoModalVisible] = useState(false);

  // Add refs for debouncing budgeted sales changes
  const budgetedSalesTimeoutRef = useRef({});
  const lastBudgetedSalesValueRef = useRef({});

  // Add ref to track if average hourly rate is being fetched
  const avgHourlyRateFetchingRef = useRef(false);
  const avgHourlyRateFetchedRef = useRef(false);

  // Add ref to track if week has been initially confirmed (to prevent showing modal again during save)
  const weekInitiallyConfirmedRef = useRef(false);
  
  // Track the last week start date to detect week changes
  const lastWeekStartDateRef = useRef(null);

  // Once the form is built for a week, do not rebuild it when goals/summary
  // async fetches finish — that was wiping Budgeted Sales while typing.
  const formInitializedWeekRef = useRef(null);

  // Function to check if a day is OPEN based on restaurant goals
  // IMPORTANT: restaurant_days from API contains OPEN days (not closed days)
  // If restaurant_days is empty [], it means ALL days are CLOSED
  // If restaurant_days has days like ["Sunday", "Monday"], those are OPEN days
  const isDayOpen = (dayName) => {
    // Get the latest restaurant goals from the store to ensure we have the most up-to-date data
    const currentState = useStore.getState();
    const currentRestaurantGoals = currentState.restaurantGoals || restaurantGoals;
    
    if (!currentRestaurantGoals || !currentRestaurantGoals.restaurant_days) {
      // If no goals data or restaurant_days is missing, default to all days CLOSED
      // Empty array means all days are closed
      return false;
    }

    // Check if restaurant_days is an array
    if (!Array.isArray(currentRestaurantGoals.restaurant_days)) {
      console.warn('⚠️ restaurant_days is not an array:', currentRestaurantGoals.restaurant_days);
      return false;
    }

    // If restaurant_days is empty array [], all days are CLOSED
    if (currentRestaurantGoals.restaurant_days.length === 0) {
      return false;
    }

    // Normalize day names for case-insensitive comparison
    // dayjs format('dddd') returns full day names like "Sunday", "Monday"
    // restaurant_days array contains capitalized day names like "Sunday", "Monday"
    // Make comparison case-insensitive to handle any format differences
    const normalizedDayName = dayName ? dayName.trim() : '';
    const normalizedRestaurantDays = currentRestaurantGoals.restaurant_days.map(day => 
      day ? day.trim() : ''
    );

    // Check if this day is IN the restaurant_days array (case-insensitive)
    // If it's in the array, it means the restaurant is OPEN on that day
    // If it's NOT in the array, it means the restaurant is CLOSED on that day
    const isOpen = normalizedRestaurantDays.some(openDay => 
      openDay.toLowerCase() === normalizedDayName.toLowerCase()
    );
        
    return isOpen;
  };

  // Function to check if a day should be closed (for backward compatibility)
  const shouldDayBeClosed = (dayName) => {
    // A day is closed if it's NOT open
    return !isDayOpen(dayName);
  };

  // Function to fetch restaurant goals if not already available
  const hasFetchedGoalsRef = useRef(false);
  const fetchRestaurantGoals = async () => {
    const currentGoals = useStore.getState().restaurantGoals || restaurantGoals;
    const hasRestaurantDays = Array.isArray(currentGoals?.restaurant_days);

    if (hasFetchedGoalsRef.current && hasRestaurantDays) {
      return currentGoals;
    }

    try {
      hasFetchedGoalsRef.current = true;
      const goalsData = await getRestaurentGoal();
      
      if (goalsData) {
        if (goalsData.restaurant_days && Array.isArray(goalsData.restaurant_days)) {
        } else {
          console.warn('⚠️ restaurant_days is missing or not an array:', goalsData.restaurant_days);
        }
      } else {
        console.warn('⚠️ Restaurant goals API returned null or undefined');
      }
      return goalsData;
    } catch (error) {
      console.error('❌ Error fetching restaurant goals:', error);
      return null;
    }
  };

  // Fetch restaurant goals and average hourly rate on component mount
  useEffect(() => {
    fetchRestaurantGoals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchPreviousWeekBudgetInfo = async (weekStart) => {
    try {
      const storeState = useStore.getState();
      let restaurantId = null;
      if (typeof storeState.fetchRestaurantId === 'function') {
        restaurantId = await storeState.fetchRestaurantId();
      }
      if (!restaurantId) return { hasBudget: false, avgHourlyRate: 0 };

      const locationId = typeof storeState.getSelectedLocationId === 'function'
        ? storeState.getSelectedLocationId()
        : storeState.selectedLocationId;

      const prevStart = dayjs(weekStart).subtract(7, 'day').format('YYYY-MM-DD');
      const prevEnd = dayjs(weekStart).subtract(1, 'day').format('YYYY-MM-DD');

      const params = {
        restaurant_id: restaurantId,
        group_by: 'daily',
        start_date: prevStart,
        end_date: prevEnd,
      };
      if (locationId) {
        params.location_id = locationId;
      }

      const response = await apiGet(`/restaurant/dashboard-summary/?${new URLSearchParams(params)}`);
      const entries = getSummaryEntries(response.data);

      const hasBudget = entries.some((entry) => {
        const salesBudget = parseFloat(entry.sales_budget ?? entry.salesBudget ?? 0) || 0;
        return salesBudget > 0;
      });

      const avgHourlyRate = entries.reduce((foundValue, entry) => {
        if (foundValue > 0) return foundValue;
        const rate = parseFloat(
          entry.average_hourly_rate ?? entry.avg_hourly_rate ?? entry.averageHourlyRate ?? 0
        ) || 0;
        return rate > 0 ? rate : foundValue;
      }, 0);

      return { hasBudget, avgHourlyRate };
    } catch (error) {
      console.error('Error checking previous week budget:', error);
      return { hasBudget: false, avgHourlyRate: 0 };
    }
  };

  // Refs for labor rate auto-apply (avoids stale state between async fetches)
  const prevWeekInfoRef = useRef(null);
  const summaryDataForRateRef = useRef(null);

  const getDefaultAvgHourlyRate = (summaryData) => {
    const goals = useStore.getState().restaurantGoals;
    const fromGoals = parseFloat(goals?.avg_hourly_rate) || 0;
    const fromApi = parseFloat(summaryData?.average_hourly_rate) || 0;
    return fromGoals > 0 ? fromGoals : (fromApi > 0 ? fromApi : 0);
  };

  const autoApplyLaborRateForNewBudget = () => {
    if (!visible || !selectedWeekData) return;

    const goals = useStore.getState().restaurantGoals;
    const hasExistingData = selectedWeekData.dailyData && selectedWeekData.dailyData.length > 0;

    setShowLaborRateConfirmationModal(false);
    setShowPopupDelay(false);

    if (hasExistingData || goals?.forward_previous_week_rate === true) {
      setLaborRateConfirmed(true);
      setShowLaborRateInput(false);
      return;
    }

    // New budget entry: apply rate automatically — no confirmation popup
    const prevWeekInfo = prevWeekInfoRef.current;
    const summaryData = summaryDataForRateRef.current;
    const { hasBudget, avgHourlyRate } = prevWeekInfo || {};
    const defaultRate = getDefaultAvgHourlyRate(summaryData);
    const rateToUse = (hasBudget && avgHourlyRate > 0) ? avgHourlyRate : defaultRate;

    if (rateToUse > 0) {
      setFormData((prev) => ({
        ...prev,
        weeklyTotals: {
          ...prev.weeklyTotals,
          average_hourly_rate: rateToUse,
        },
      }));
    }

    setLaborRateConfirmed(true);
    setShowLaborRateInput(false);
  };

  const applyPreviousWeekLaborRate = (summaryData, prevWeekInfo) => {
    const { hasBudget, avgHourlyRate } = prevWeekInfo;
    const hasValidRate = hasBudget && avgHourlyRate > 0;

    prevWeekInfoRef.current = prevWeekInfo;
    summaryDataForRateRef.current = summaryData;

    setPreviousWeekHasBudget(hasValidRate);
    setPreviousWeekLaborRate(hasValidRate ? avgHourlyRate : null);
    setDefaultAvgHourlyRate(getDefaultAvgHourlyRate(summaryData));
    setLaborRateDataReady(true);
  };

  // Function to fetch average hourly rate from API
  const fetchAverageHourlyRate = async () => {
    try {
      if (visible && selectedWeekData?.startDate && !avgHourlyRateFetchingRef.current && !avgHourlyRateFetchedRef.current) {
        const weekStart = dayjs(selectedWeekData.startDate).format('YYYY-MM-DD');

        // Check if we already have the average hourly rate for this week
        if (hasAverageHourlyRateForWeek(weekStart)) {
          const summaryData = useStore.getState().dashboardSummaryData;
          const prevWeekInfo = await fetchPreviousWeekBudgetInfo(weekStart);
          applyPreviousWeekLaborRate(summaryData, prevWeekInfo);
          avgHourlyRateFetchedRef.current = true;
          return;
        }

        avgHourlyRateFetchingRef.current = true;

        const startDate = weekStart;
        const endDate = dayjs(selectedWeekData.startDate).add(6, 'day').format('YYYY-MM-DD');

        // Fetch dashboard summary which will automatically include average hourly rate
        await fetchDashboardSummary(startDate, endDate, 'daily');

        const summaryData = useStore.getState().dashboardSummaryData;
        const prevWeekInfo = await fetchPreviousWeekBudgetInfo(weekStart);
        applyPreviousWeekLaborRate(summaryData, prevWeekInfo);

        avgHourlyRateFetchedRef.current = true;
        avgHourlyRateFetchingRef.current = false;
      }
    } catch (error) {
      console.error('Error fetching average hourly rate:', error);
      avgHourlyRateFetchingRef.current = false;
      setPreviousWeekHasBudget(false);
      setPreviousWeekLaborRate(null);
      setDefaultAvgHourlyRate(null);
      setLaborRateDataReady(false);
    }
  };

  // Initialize form data when modal opens or week data changes
  useEffect(() => {
    if (visible && selectedWeekData) {
      console.log('[SalesDataModal] Modal visible, selectedWeekData', { weekNumber: selectedWeekData.weekNumber, startDate: selectedWeekData.startDate });

      // Check week status first
      const weekStartDate = selectedWeekData.startDate;
      const weekKey = dayjs(weekStartDate).format('YYYY-MM-DD');
      const status = CalendarHelpers.getWeekStatus(weekStartDate);
      setWeekStatus(status);

      // Reset week confirmation when the week changes (for editing different weeks)
      // This ensures the warning modal shows for future/past weeks even when editing
      if (lastWeekStartDateRef.current !== weekStartDate) {
        weekInitiallyConfirmedRef.current = false;
        formInitializedWeekRef.current = null;
        avgHourlyRateFetchedRef.current = false;
        setWeekConfirmed(false);
        lastWeekStartDateRef.current = weekStartDate;
      }

      // Already built this week's form — do not wipe typed Budgeted Sales.
      if (formInitializedWeekRef.current === weekKey) {
        return;
      }

      // If it's not the current week and week hasn't been initially confirmed, show confirmation modal
      // Don't show if week was already confirmed (prevents showing during save operations)
      if (!status.isCurrentWeek && !weekInitiallyConfirmedRef.current) {
        console.log('[SalesDataModal] Week confirmation required, deferring init', { isCurrentWeek: status.isCurrentWeek });
        setShowWeekConfirmationModal(true);
        setWeekConfirmed(false);
        return; // Don't proceed with initialization until confirmed
      }

      // Current week skips the confirmation dialog. Only offer Auto/LIO when
      // this week has no Budget Sales yet (empty week create flow).
      if (status.isCurrentWeek && !weekInitiallyConfirmedRef.current) {
        weekInitiallyConfirmedRef.current = true;
        setWeekConfirmed(true);
        const weekAlreadyHasBudget = (selectedWeekData.dailyData || []).some(
          (day) => parseFloat(day?.budgetedSales) > 0
        );
        if (
          !weekAlreadyHasBudget &&
          typeof onWeekConfirmationProceed === 'function' &&
          selectedWeekData?.startDate &&
          selectedWeekData?.endDate
        ) {
          onWeekConfirmationProceed({
            startDate: selectedWeekData.startDate,
            endDate: selectedWeekData.endDate,
            isPastWeek: false,
          }).catch((error) => {
            console.warn('[SalesDataModal] onWeekConfirmationProceed failed:', error);
          });
        }
      }

      // Proceed with initialization if week is confirmed or it's current week
      // (This prevents re-initialization during save operations)
      if (weekInitiallyConfirmedRef.current || status.isCurrentWeek) {
        console.log('[SalesDataModal] Starting initializeModal (fetch goals + hourly rate + form)');
        let cancelled = false;
        // Fetch restaurant goals first (if not already loaded), then average hourly rate, then initialize form data
        const initializeModal = async () => {
          // Always fetch restaurant goals to ensure we have the latest restaurant_days
          // This is important so restaurant_days can be used to set open/closed status for all days
          await fetchRestaurantGoals();
          
          // Wait a bit for Zustand state to update if needed
          // The store updates asynchronously, so we need to wait for it
          let attempts = 0;
          const maxAttempts = 30; // 3 seconds max wait (increased from 2 seconds)
          while (attempts < maxAttempts) {
            if (cancelled) return;
            // Use useStore.getState() to get current state
            const currentState = useStore.getState();
            if (currentState.restaurantGoals && currentState.restaurantGoals.restaurant_days && Array.isArray(currentState.restaurantGoals.restaurant_days)) {
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
          }
          
          if (attempts >= maxAttempts) {
            console.warn('⚠️ Timeout waiting for restaurant goals state update. Current state:', useStore.getState().restaurantGoals);
            // Even if timeout, try to proceed with whatever state we have
          }

          if (cancelled) return;
          await fetchAverageHourlyRate();
          if (cancelled) return;
          // Skip if another path already initialized this week while we were fetching.
          if (formInitializedWeekRef.current === weekKey) return;
          console.log('[SalesDataModal] Calling initializeFormData after fetch');
          initializeFormData();
          autoApplyLaborRateForNewBudget();
        };

        initializeModal();
        return () => {
          cancelled = true;
        };
      }
    }
    // Intentionally omit dashboardSummaryData / restaurantGoals — those used to
    // re-run this effect and reset Budgeted Sales mid-typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, selectedWeekData]);

  // When goals/summary arrive later, only patch labor rate — never rebuild daily rows.
  useEffect(() => {
    if (!visible || !selectedWeekData || !restaurantGoals) return;

    const hasExistingData = selectedWeekData.dailyData && selectedWeekData.dailyData.length > 0;

    if (restaurantGoals.forward_previous_week_rate === true) {
      setLaborRateConfirmed(true);
      setShowLaborRateInput(false);
      setShowLaborRateConfirmationModal(false);
      setShowPopupDelay(false);
    } else if (hasExistingData) {
      setLaborRateConfirmed(true);
      setShowLaborRateInput(false);
      setShowLaborRateConfirmationModal(false);
      setShowPopupDelay(false);
    }

    const rateFromApi = parseFloat(dashboardSummaryData?.average_hourly_rate) || 0;
    const rateFromGoals = parseFloat(restaurantGoals?.avg_hourly_rate) || 0;
    const rateToUse = rateFromApi > 0 ? rateFromApi : rateFromGoals;
    if (rateToUse > 0) {
      setFormData((prev) => {
        if (parseFloat(prev.weeklyTotals?.average_hourly_rate) > 0) return prev;
        return {
          ...prev,
          weeklyTotals: {
            ...prev.weeklyTotals,
            average_hourly_rate: rateToUse,
          },
        };
      });
    }
  }, [restaurantGoals, visible, selectedWeekData, dashboardSummaryData]);

  // Cleanup timeouts and reset refs when component unmounts or modal closes
  useEffect(() => {
    return () => {
      // Clear all timeouts when component unmounts
      Object.values(budgetedSalesTimeoutRef.current).forEach(timeoutId => {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      });
    };
  }, []);

  // Reset refs and states when modal closes
  useEffect(() => {
    if (!visible) {
      avgHourlyRateFetchingRef.current = false;
      avgHourlyRateFetchedRef.current = false;
      formInitializedWeekRef.current = null;
      setShowEditWeeklyRateWarningModal(false);
      setSelectedLaborRateChoice(null);
      setPreviousWeekHasBudget(false);
      setPreviousWeekLaborRate(null);
      setDefaultAvgHourlyRate(null);
      setLaborRateDataReady(false);
      setLaborRateConfirmed(false);
      weekInitiallyConfirmedRef.current = false; // Reset week confirmation so it can show again for new week
      lastWeekStartDateRef.current = null; // Reset last week start date when modal closes
    }
  }, [visible]);

  // Initialize form data based on selected week
  const initializeFormData = () => {
    console.log('[SalesDataModal] initializeFormData called', {
      hasSelectedWeek: !!selectedWeekData,
      startDate: selectedWeekData?.startDate,
      dailyDataLength: selectedWeekData?.dailyData?.length
    });
    // Ensure we always have a valid start date from selectedWeekData
    if (!selectedWeekData?.startDate) {
      console.error('[SalesDataModal] selectedWeekData.startDate is missing:', selectedWeekData);
      message.error('Week data is missing. Please try again.');
      return;
    }

    const weekKey = dayjs(selectedWeekData.startDate).format('YYYY-MM-DD');
    if (formInitializedWeekRef.current === weekKey) {
      console.log('[SalesDataModal] Skipping initializeFormData; form already initialized for', weekKey);
      return;
    }

    const startDate = dayjs(selectedWeekData.startDate);
    const currentProviders = getProviders();

    // Check if we have existing daily data to use
    // IMPORTANT: Show ALL 7 days, with all days set to OPEN by default when adding new data
    let dailyData;
    if (selectedWeekData.dailyData && selectedWeekData.dailyData.length > 0) {
      console.log('[SalesDataModal] Merging existing daily data', { count: selectedWeekData.dailyData.length });
      // Generate all 7 days (both open and closed)
      const generatedDays = generateDailyData(startDate, currentProviders);
      
      // Merge existing data with generated days
      // This ensures we have all 7 days, with restaurant_open set from goals API
      dailyData = generatedDays.map(generatedDay => {
        const existingDay = selectedWeekData.dailyData.find(d => {
          const existingDate = d.date ? (dayjs.isDayjs(d.date) ? d.date : dayjs(d.date)) : null;
          return existingDate && existingDate.format('YYYY-MM-DD') === generatedDay.date.format('YYYY-MM-DD');
        });
        
        if (existingDay) {
          // Use existing data but ensure date is a dayjs object
          // Preserve the restaurant_open value from existing data if it exists
          let restaurantOpenValue = 1; // Default to open
          
          if (existingDay.restaurant_open !== undefined && existingDay.restaurant_open !== null) {
            const existingValue = existingDay.restaurant_open;
            if (typeof existingValue === 'boolean') {
              restaurantOpenValue = existingValue ? 1 : 0;
            } else if (typeof existingValue === 'string') {
              restaurantOpenValue = (existingValue.toLowerCase() === 'true' || existingValue === '1') ? 1 : 0;
            } else if (typeof existingValue === 'number') {
              restaurantOpenValue = existingValue !== 0 ? 1 : 0;
            } else {
              restaurantOpenValue = existingValue ? 1 : 0;
            }
          }
          
          const mergedDay = {
            ...existingDay,
            date: dayjs.isDayjs(existingDay.date) ? existingDay.date : dayjs(existingDay.date),
            restaurant_open: restaurantOpenValue
          };
          // When day is closed, show all zeros (do not keep old saved values)
          if (restaurantOpenValue === 0) {
            console.log('[SalesDataModal] Closed day zeroed on load', { key: mergedDay.key, date: mergedDay.date?.format?.('YYYY-MM-DD') });
            return zeroDayValues(mergedDay, currentProviders);
          }
          return mergedDay;
        }
        
        // If no existing data for this day, use generated day (which defaults to open)
        return generatedDay;
      });
    } else {
      // Generate new data - this will include ALL 7 days with all days set to OPEN by default
      dailyData = generateDailyData(startDate, currentProviders);
    }

    // If parent only passed week dates (no dailyData), prefill Budget Sales from
    // the dashboard summary already shown on Plan Your Week.
    const summaryEntries = (() => {
      const summary =
        dashboardSummaryData || useStore.getState().dashboardSummaryData;
      if (Array.isArray(summary?.data)) return summary.data;
      if (Array.isArray(summary?.daily_entries)) return summary.daily_entries;
      if (Array.isArray(summary)) return summary;
      return [];
    })();
    if (summaryEntries.length) {
      const byDate = new Map();
      summaryEntries.forEach((entry) => {
        const key = String(
          entry?.month_start || entry?.date || entry?.day || ''
        ).slice(0, 10);
        if (key) byDate.set(key, entry);
      });
      dailyData = dailyData.map((day) => {
        const dateKey = dayjs.isDayjs(day.date)
          ? day.date.format('YYYY-MM-DD')
          : dayjs(day.date).format('YYYY-MM-DD');
        const entry = byDate.get(dateKey);
        if (!entry) return day;
        const budgetFromSummary = parseFloat(
          entry.sales_budget ?? entry.salesBudget ?? 0
        );
        const currentBudget = parseFloat(day.budgetedSales) || 0;
        const isClosed = Number(day.restaurant_open) === 0;
        if (isClosed || !(budgetFromSummary > 0) || currentBudget > 0) return day;
        return {
          ...day,
          budgetedSales: budgetFromSummary,
          actualSalesInStore:
            day.actualSalesInStore ||
            parseFloat(entry.actual_sales_in_store) ||
            0,
          actualSalesAppOnline:
            day.actualSalesAppOnline ||
            parseFloat(entry.actual_sales_app_online) ||
            0,
          dailyTickets:
            day.dailyTickets || parseFloat(entry.daily_tickets) || 0,
        };
      });
    }

    // Get avg_hourly_rate from API response first, then fallback to restaurant goals
    let avgHourlyRateFromAPI = 0;
    if (dashboardSummaryData?.average_hourly_rate) {
      avgHourlyRateFromAPI = parseFloat(dashboardSummaryData.average_hourly_rate);
    }

    // Previous week labor rate is set in fetchAverageHourlyRate after verifying last week's budget exists

    // Fallback to restaurant goals if API didn't return a value
    const avgHourlyRateFromGoals = restaurantGoals?.avg_hourly_rate && restaurantGoals.avg_hourly_rate > 0
      ? parseFloat(restaurantGoals.avg_hourly_rate)
      : 0;

    // Use API value if available, otherwise use goals value
    const finalAvgHourlyRate = avgHourlyRateFromAPI > 0 ? avgHourlyRateFromAPI : avgHourlyRateFromGoals;

    const initialWeeklyTotals = {
      salesBudget: 0,
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      dailyTickets: 0,
      averageDailyTicket: 0,
      average_hourly_rate: finalAvgHourlyRate,
      ...currentProviders.reduce((acc, provider) => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        acc[providerKey] = 0;
        return acc;
      }, {})
    };

    console.log('[SalesDataModal] initializeFormData done', {
      dailyDataLength: dailyData.length,
      perDay: dailyData.map(d => ({
        key: d.key,
        restaurant_open: d.restaurant_open,
        budgetedSales: d.budgetedSales,
        actualSalesInStore: d.actualSalesInStore
      }))
    });
    formInitializedWeekRef.current = weekKey;
    setFormData({
      weeklyTotals: initialWeeklyTotals,
      dailyData: dailyData
    });
  };

  // Generate ALL 7 days of data starting from a given date.
  // Days listed in restaurant_days are OPEN; missing days are CLOSED.
  const generateDailyData = (startDate, currentProviders) => {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const currentDate = dayjs(startDate).add(i, 'day');
      const dayName = currentDate.format('dddd');
      const isOpen = isDayOpen(dayName);

      // Include all 7 days, using API operating days to set open/closed status.
      const dayData = {
        key: `day-${currentDate.format('YYYY-MM-DD')}`,
        date: currentDate,
        dayName: dayName,
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        dailyTickets: 0,
        averageDailyTicket: 0,
        restaurant_open: isOpen ? 1 : 0
      };

      // Add dynamic provider fields
      currentProviders.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        dayData[providerKey] = 0;
      });

      days.push(dayData);
    }
    return days;
  };

  // Return a day object with all value fields set to 0 (for closed days).
  const zeroDayValues = (day, providers) => {
    const zeroed = {
      ...day,
      restaurant_open: 0,
      budgetedSales: 0,
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      dailyTickets: 0,
      averageDailyTicket: 0
    };
    (providers || getProviders()).forEach(provider => {
      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
      zeroed[providerKey] = 0;
    });
    console.log('[SalesDataModal] zeroDayValues', { key: day.key, hadBudgetedSales: day.budgetedSales });
    return zeroed;
  };

  // Show top popup notification
  // const showTopPopupNotification = (selectedDay) => {
  //   notification.info({
  //     message: (
  //       <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#1890ff' }}>
  //         🎉 Budgeted Sales Added Successfully!
  //       </div>
  //     ),
  //     description: (
  //       <div style={{ marginTop: '8px' }}>
  //         <p style={{ marginBottom: '8px' }}>
  //           <strong>${selectedDay.budgetedSales}</strong> has been added for <strong>{selectedDay.dayName}</strong> ({selectedDay.date.format('MMM DD, YYYY')}).
  //         </p>
  //         <p style={{ marginBottom: '12px', color: '#666' }}>
  //           Would you like to add net actual sales for this date?
  //         </p>
  //         <Button 
  //           type="primary" 
  //           size="small" 
  //           icon={<DollarOutlined />}
  //           onClick={() => handleNavigateToDashboardSales(selectedDay)}
  //           style={{ 
  //             marginTop: '8px',
  //             backgroundColor: '#52c41a',
  //             borderColor: '#52c41a'
  //           }}
  //         >
  //           Add Sales Performance
  //           <ArrowRightOutlined />
  //         </Button>
  //       </div>
  //     ),
  //     duration: 0, // Don't auto-close
  //     placement: 'top',
  //     style: {
  //       width: 450,
  //       zIndex: 99999,
  //       boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
  //       borderRadius: '8px',
  //       marginTop: '20px',
  //     },
  //     onClose: () => {
  //       console.log('Top popup notification closed');
  //     }
  //   });
  // };

  // Handle navigation to dashboard sales modal
  // const handleNavigateToDashboardSales = (selectedDay) => {
  //   // Close current modal
  //   onCancel();

  //   // Close the notification
  //   notification.destroy();

  //   // Navigate to dashboard with selected date
  //   // You can implement navigation logic here
  //   console.log('Navigating to dashboard sales with date:', selectedDay.date.format('YYYY-MM-DD'));

  //   // Show success message
  //   message.success(`Opening sales performance for ${selectedDay.dayName} (${selectedDay.date.format('MMM DD, YYYY')})`);

  //   // You can emit an event or use a callback to navigate to the dashboard
  //   // For now, we'll just show a message
  //   setTimeout(() => {
  //     message.info('Please navigate to Dashboard > Sales Performance to add/edit sales data');
  //   }, 2000);
  // };

  // Handle daily data changes without immediate popups
  const handleDailyDataChange = (dayIndex, field, value) => {
    setFormData((prev) => {
      const newDailyData = [...(prev.dailyData || [])];
      const currentDay = newDailyData[dayIndex];
      if (!currentDay) return prev;

      if (field === 'restaurant_open' && (value === 0 || value === false) && isDayCurrentlyOpen(currentDay)) {
        if (dayHasExistingOperatingData(currentDay, dashboardData)) {
          showCannotCloseDayWithDataModal();
          return prev;
        }
      }

      // When toggling day to closed, set all that day's input values to zero
      if (field === 'restaurant_open' && (value === 0 || value === false)) {
        console.log('[SalesDataModal] Toggle day to CLOSED, zeroing row', { dayIndex, key: currentDay?.key });
        newDailyData[dayIndex] = zeroDayValues({ ...currentDay, restaurant_open: 0 });
        if (currentDay?.key && lastBudgetedSalesValueRef.current) {
          lastBudgetedSalesValueRef.current[currentDay.key] = 0;
        }
      } else {
        newDailyData[dayIndex] = { ...currentDay, [field]: value };
      }

      if (field === 'budgetedSales') {
        const dayKey = newDailyData[dayIndex]?.key;
        if (dayKey) {
          lastBudgetedSalesValueRef.current[dayKey] = value;
        }
      }

      return {
        ...prev,
        dailyData: newDailyData,
      };
    });
  };

  // Handle input blur for budgeted sales - show success message only when done editing
  const handleBudgetedSalesBlur = (dayIndex, value, record) => {
    // Show success message for all dates (including future dates for budget planning)
    if (value > 0 && !isDayClosed(record)) {
      const isFuture = isFutureDate(record.date);
      const dateLabel = isFuture ? ` (Future Budget)` : '';
      message.success(`Budgeted sales of $${value} added for ${record.dayName}${dateLabel}`);
    }
  };

  // Handle weekly totals changes
  const handleWeeklyTotalsChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      weeklyTotals: {
        ...prev.weeklyTotals,
        [field]: value
      }
    }));
  };

  // Handle labor rate change
  const handleLaborRateChange = (value) => {
    setFormData(prev => ({
      ...prev,
      weeklyTotals: {
        ...prev.weeklyTotals,
        average_hourly_rate: parseFloat(value) || 0
      }
    }));
  };

  // Calculate weekly totals from daily data
  const calculateWeeklyTotals = () => {
    if (!formData.dailyData || formData.dailyData.length === 0) {
      const currentProviders = getProviders();
      return {
        budgetedSales: 0,
        actualSalesInStore: 0,
        actualSalesAppOnline: 0,
        dailyTickets: 0,
        netSalesActual: 0,
        ...currentProviders.reduce((acc, provider) => {
          const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
          acc[providerKey] = 0;
          return acc;
        }, {})
      };
    }

    const currentProviders = getProviders();
    const totals = formData.dailyData.reduce((acc, day) => {
      acc.budgetedSales += parseFloat(day.budgetedSales) || 0;
      acc.actualSalesInStore += parseFloat(day.actualSalesInStore) || 0;
      acc.actualSalesAppOnline += parseFloat(day.actualSalesAppOnline) || 0;
      acc.dailyTickets += parseFloat(day.dailyTickets) || 0;

      // Add dynamic provider totals
      currentProviders.forEach(provider => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        if (!acc[providerKey]) acc[providerKey] = 0;
        acc[providerKey] += parseFloat(day[providerKey]) || 0;
      });

      return acc;
    }, {
      budgetedSales: 0,
      actualSalesInStore: 0,
      actualSalesAppOnline: 0,
      dailyTickets: 0,
      ...currentProviders.reduce((acc, provider) => {
        const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
        acc[providerKey] = 0;
        return acc;
      }, {})
    });

    // Calculate net sales actual
    const allSalesFields = ['actualSalesInStore', 'actualSalesAppOnline'];
    currentProviders.forEach(provider => {
      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
      allSalesFields.push(providerKey);
    });

    totals.netSalesActual = allSalesFields.reduce((sum, field) => sum + (totals[field] || 0), 0);

    return totals;
  };

  // Handle form submission
  const handleSubmit = async () => {
    console.log('[SalesDataModal] handleSubmit called', { dailyDataLength: formData.dailyData?.length });
    try {
      // Check for open days without budgeted sales
      const openDaysWithoutBudget = checkOpenDaysWithoutBudget();

      if (openDaysWithoutBudget.length > 0) {
        setOpenDaysWithoutBudget(openDaysWithoutBudget);
        setShowBudgetValidationModal(true);
        return;
      }

      // Proceed with saving if all open days have budgets
      await saveSalesData();
    } catch (error) {
      console.error('Error in handleSubmit:', error);
      message.error(`Failed to process request: ${error.message}`);
    }
  };

  // Actual save function
  const saveSalesData = async () => {
    console.log('[SalesDataModal] saveSalesData called', { dailyDataLength: formData.dailyData?.length });
    try {
      setIsSubmitting(true);

      if (!formData.dailyData || formData.dailyData.length === 0) {
        console.warn('[SalesDataModal] Save aborted: no dailyData');
        message.warning('Please add sales data before saving.');
        return;
      }

      // Check if budgeted sales are entered
      if (!hasBudgetedSales()) {
        message.warning('Please add budgeted sales data before saving.');
        return;
      }

      const weeklyTotals = calculateWeeklyTotals();

      // Ensure we always have a valid start date from selectedWeekData
      if (!selectedWeekData?.startDate) {
        console.error('selectedWeekData.startDate is missing in handleSubmit:', selectedWeekData);
        message.error('Week data is missing. Please try again.');
        return;
      }

      const startDate = dayjs(selectedWeekData.startDate);
      
      // Calculate week_start as Sunday of the week (API requires Sunday)
      const weekStartSunday = startDate.startOf('week').format('YYYY-MM-DD'); // startOf('week') returns Sunday

      const currentProviders = getProviders();
      
      // Sort daily data by date and ensure it starts from Sunday
      const sortedDailyData = [...formData.dailyData]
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
          return dayDate.diff(weekStart) >= 0 && dayDate.diff(weekEnd) <= 0;
        });
      
      // Ensure we have all OPEN days for the week (not all 7 days, only open days)
      // When saving, we need to include all 7 days, but mark closed days as closed
      const weekStartDateObj = dayjs(weekStartSunday);
      const completeDailyData = [];
      for (let i = 0; i < 7; i++) {
        const targetDate = weekStartDateObj.add(i, 'day');
        const dayName = targetDate.format('dddd');
        const isOpen = isDayOpen(dayName);
        
        const existingDay = sortedDailyData.find(d => {
          const dayDate = dayjs.isDayjs(d.date) ? d.date : dayjs(d.date);
          return dayDate.format('YYYY-MM-DD') === targetDate.format('YYYY-MM-DD');
        });
        
        if (existingDay) {
          // Use existing data
          completeDailyData.push(existingDay);
        } else if (isOpen) {
          // Only create entries for open days (closed days won't be in the modal)
          completeDailyData.push({
            date: targetDate,
            dayName: dayName,
            budgetedSales: 0,
            actualSalesInStore: 0,
            actualSalesAppOnline: 0,
            dailyTickets: 0,
            averageDailyTicket: 0,
            restaurant_open: 1 // All days in modal are open
          });
        } else {
          // For closed days, create entry with restaurant_open = 0
          // This ensures we save all 7 days to API, but closed days are marked as closed
          completeDailyData.push({
            date: targetDate,
            dayName: dayName,
            budgetedSales: 0,
            actualSalesInStore: 0,
            actualSalesAppOnline: 0,
            dailyTickets: 0,
            averageDailyTicket: 0,
            restaurant_open: 0 // Closed days
          });
        }
      }

      const toRestaurantOpen = (value) => {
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
      };

      // Budget page (Edit Budget) must not send actual sales/tickets/third-party as 0,
      // or Close Out Your Days data for that week gets overwritten.
      const weeklyPayload = autoOpenFromSummary
        ? {
            sales_budget: (weeklyTotals.budgetedSales || 0).toFixed(2),
            average_hourly_rate: (formData.weeklyTotals.average_hourly_rate || 0).toFixed(2),
          }
        : {
            sales_budget: (weeklyTotals.budgetedSales || 0).toFixed(2),
            actual_sales_in_store: (weeklyTotals.actualSalesInStore || 0).toFixed(2),
            actual_sales_app_online: (weeklyTotals.actualSalesAppOnline || 0).toFixed(2),
            net_sales_actual: (weeklyTotals.netSalesActual || 0).toFixed(2),
            daily_tickets: weeklyTotals.dailyTickets || 0,
            average_daily_ticket: weeklyTotals.dailyTickets > 0 ? ((weeklyTotals.netSalesActual || 0) / weeklyTotals.dailyTickets).toFixed(2) : '0.00',
            average_hourly_rate: (formData.weeklyTotals.average_hourly_rate || 0).toFixed(2),
            ...currentProviders.reduce((acc, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = (weeklyTotals[providerKey] || 0).toFixed(2);
              return acc;
            }, {})
          };

      const transformedData = {
        week_start: weekStartSunday,
        section: "Sales Performance",
        section_data: {
          weekly: weeklyPayload,
          daily: completeDailyData.map(day => {
            if (autoOpenFromSummary) {
              return {
                date: day.date.format('YYYY-MM-DD'),
                day: day.dayName.charAt(0).toUpperCase() + day.dayName.slice(1),
                sales_budget: (parseFloat(day.budgetedSales) || 0).toFixed(2),
                restaurant_open: toRestaurantOpen(day.restaurant_open),
              };
            }

            const dailyData = {
              date: day.date.format('YYYY-MM-DD'),
              day: day.dayName.charAt(0).toUpperCase() + day.dayName.slice(1),
              sales_budget: (parseFloat(day.budgetedSales) || 0).toFixed(2),
              actual_sales_in_store: (parseFloat(day.actualSalesInStore) || 0).toFixed(2),
              actual_sales_app_online: (parseFloat(day.actualSalesAppOnline) || 0).toFixed(2),
              daily_tickets: parseFloat(day.dailyTickets) || 0,
              restaurant_open: toRestaurantOpen(day.restaurant_open),
              ...currentProviders.reduce((acc, provider) => {
                const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                acc[`actual_sales_${provider.provider_name.toLowerCase().replace(/\s+/g, '_')}`] = (parseFloat(day[providerKey]) || 0).toFixed(2);
                return acc;
              }, {})
            };

            const baseSales = (parseFloat(day.actualSalesInStore) || 0) + (parseFloat(day.actualSalesAppOnline) || 0);
            const providerSales = currentProviders.reduce((sum, provider) => {
              const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
              return sum + (parseFloat(day[providerKey]) || 0);
            }, 0);
            dailyData.net_sales_actual = (baseSales + providerSales).toFixed(2);

            return dailyData;
          })
        }
      };

      await saveDashboardData(transformedData);
      message.success('Sales data saved successfully! 🎉');

      // Call the callback to refresh data
      if (onDataSaved) {
        onDataSaved();
      }

      onCancel();
    } catch (error) {
      console.error('Error saving sales data:', error);
      message.error(`Failed to save sales data: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle user choice in budget validation modal
  const handleBudgetValidationChoice = async (addBudgets) => {
    setShowBudgetValidationModal(false);

    if (addBudgets) {
      // User wants to add budgets - focus on first day without budget
      const firstDayWithoutBudget = openDaysWithoutBudget[0];
      const dayIndex = formData.dailyData.findIndex(day => day.key === firstDayWithoutBudget.key);

      if (dayIndex !== -1) {
        // Focus on the budgeted sales input for that day
        message.info(`Please add budgeted sales for ${firstDayWithoutBudget.dayName}. The input field is now highlighted.`);

        // You can add additional logic here to highlight or focus the input field
        // For now, we'll just show a message
      }
    } else {
      // User wants to proceed with $0 budgets - save the data
      await saveSalesData();
    }
  };

  // Handle user choice in labor rate confirmation modal
  const handleLaborRateConfirmationChoice = (choice) => {
    setShowPopupDelay(false); // Reset delay indicator

    if (choice === 'yes') {
      // User wants to use last week's budget avg hourly rate
      setShowLaborRateConfirmationModal(false);
      setSelectedLaborRateChoice('previous');
      if (previousWeekLaborRate) {
        setFormData(prev => ({
          ...prev,
          weeklyTotals: {
            ...prev.weeklyTotals,
            average_hourly_rate: previousWeekLaborRate
          }
        }));
        message.success(`Using last week's average hourly rate of $${previousWeekLaborRate.toFixed(2)}`);
        setShowLaborRateInput(false);
        setLaborRateConfirmed(true);
      }
    } else if (choice === 'useDefault') {
      // User confirms the setup avg hourly rate (Budget assumptions rate)
      setShowLaborRateConfirmationModal(false);
      setSelectedLaborRateChoice('default');
      const rate = defaultAvgHourlyRate || formData.weeklyTotals.average_hourly_rate || 0;
      setFormData(prev => ({
        ...prev,
        weeklyTotals: {
          ...prev.weeklyTotals,
          average_hourly_rate: rate
        }
      }));
      message.success(`Using avg hourly rate of $${rate.toFixed(2)}`);
      setShowLaborRateInput(false);
      setLaborRateConfirmed(true);
    } else if (choice === 'setNew') {
      // User wants to set a new labor rate - show input field
      setShowLaborRateConfirmationModal(false);
      setSelectedLaborRateChoice('new');
      setShowLaborRateInput(true);
      setLaborRateConfirmed(true);
      setNewLaborRateValue('');
    } else {
      // Default fallback
      setShowLaborRateConfirmationModal(false);
      setSelectedLaborRateChoice(null);
      setShowLaborRateInput(true);
      setLaborRateConfirmed(true);
    }
  };

  // Handle user choice in week confirmation modal
  const handleWeekConfirmationChoice = async (proceed) => {
    // Force the confirmation modal to close/unmount before opening any other modal
    flushSync(() => {
      setShowWeekConfirmationModal(false);
    });

    if (proceed) {
      // Allow DOM to paint after flushSync (prevents stacked/backdrop artifacts)
      await new Promise(resolve => setTimeout(resolve, 0));

      // Auto/LIO only for empty weeks — skip when Edit Plan already has Budget Sales.
      const weekAlreadyHasBudget = (selectedWeekData?.dailyData || []).some(
        (day) => parseFloat(day?.budgetedSales) > 0
      );
      if (
        !weekAlreadyHasBudget &&
        typeof onWeekConfirmationProceed === 'function' &&
        selectedWeekData?.startDate &&
        selectedWeekData?.endDate
      ) {
        try {
          await onWeekConfirmationProceed({
            startDate: selectedWeekData.startDate,
            endDate: selectedWeekData.endDate,
            isPastWeek: !!weekStatus?.isPastWeek
          });
        } catch (e) {
          // Non-blocking: do not prevent user from proceeding if parent callback fails
          console.warn('[SalesDataModal] onWeekConfirmationProceed failed:', e);
        }
      }

      // User confirmed they want to proceed with this week
      setWeekConfirmed(true);
      weekInitiallyConfirmedRef.current = true; // Mark week as initially confirmed

      // Now proceed with the normal initialization
      const initializeModal = async () => {
        await fetchAverageHourlyRate();
        initializeFormData();
        autoApplyLaborRateForNewBudget();
      };

      await initializeModal();
    } else {
      // User cancelled - close the modal
      onCancel();
    }
  };

  // Calculate actual sales budget ratio
  const calculateActualSalesBudget = (budgetedSales, netSales) => {
    if (budgetedSales === 0) return 0;
    return ((netSales - budgetedSales) / budgetedSales) * 100;
  };

  // Calculate average daily ticket
  const calculateAverageDailyTicket = (netSales, dailyTickets) => {
    if (dailyTickets === 0) return 0;
    return Math.round(netSales / dailyTickets);
  };

  // Check if a day is closed (restaurant not open)
  const isDayClosed = (record) => {
    // Handle both boolean and integer values
    if (typeof record.restaurant_open === 'boolean') {
      return !record.restaurant_open;
    }
    return record.restaurant_open === 0;
  };

  const cannotCloseDay = (record) => (
    isDayCurrentlyOpen(record) &&
    dayHasExistingOperatingData(record, dashboardData)
  );

  // Check if a date is in the future (after today)
  // Returns true for tomorrow and beyond, false for today and past dates
  const isFutureDate = (date) => {
    if (!date) return false;
    try {
      const recordDate = dayjs.isDayjs(date) ? date : dayjs(date);
      if (!recordDate.isValid()) return false;
      
      const today = dayjs().startOf('day');
      const recordDateStart = recordDate.startOf('day');
      
      // Return true if date is after today (tomorrow or later)
      // Allow today (isSame) and past dates (isBefore)
      return recordDateStart.isAfter(today);
    } catch (error) {
      console.error('Error checking future date:', error, date);
      return false;
    }
  };

  // Handle input change - allow budget data for future dates, but block actual sales for future dates
  const handleInputChange = (dayIndex, field, value, record) => {
    const isFuture = isFutureDate(record.date);
    const isClosed = isDayClosed(record);
    console.log('[SalesDataModal] handleInputChange', { dayIndex, field, value: value ?? record[field], isFuture, isClosed, restaurant_open: record.restaurant_open });
    
    // Allow budgetedSales for future dates (budget planning)
    // Block actual sales fields for future dates (only allow past/current dates for actual sales)
    if (isFuture && field !== 'restaurant_open' && field !== 'budgetedSales') {
      message.warning(`Cannot add actual sales data for ${record.dayName} - This date is in the future. Only budget data can be entered for future dates.`);
      return;
    }

    // Block all value inputs for closed days (allow only open/close toggle)
    if (isClosed && field !== 'restaurant_open') {
      console.log('[SalesDataModal] Input blocked: day is closed', { dayName: record.dayName, field });
      message.warning(`Cannot add data for ${record.dayName} - Restaurant is closed on this day.`);
      return;
    }
    
    // Allow data entry
    handleDailyDataChange(dayIndex, field, value);
  };

  // Check if all days are closed
  const areAllDaysClosed = () => {
    return formData.dailyData.every(day => day.restaurant_open === 0);
  };

  // Check if any budgeted sales are entered
  const hasBudgetedSales = () => {
    return formData.dailyData.some((day) => parseFloat(day.budgetedSales) > 0);
  };

  // Check for open days without budgeted sales
  const checkOpenDaysWithoutBudget = () => {
    const openDaysWithoutBudget = formData.dailyData.filter(
      (day) => day.restaurant_open === 1 && !(parseFloat(day.budgetedSales) > 0)
    );
    return openDaysWithoutBudget;
  };

  const budgetInputValue = (value) => {
    if (value === 0 || value === '0' || value == null || value === '') return '';
    return value;
  };

  // Check if save button should be disabled
  const isSaveButtonDisabled = () => {
    return !hasBudgetedSales();
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <CalculatorOutlined className="text-blue-500" />
          <span>Add Projected  Sales Data for Week {selectedWeekData?.weekNumber || ''}</span>
        </div>
      }
      open={visible}
      onCancel={onCancel}
      footer={[
        // Auto-create is only for empty weeks. If Budget Sales already exist, hide it.
        ...(typeof onLetLioCreateBudget === 'function' && !hasBudgetedSales()
          ? [
              <Button
                key="let-lio"
                icon={<DollarOutlined />}
                onClick={onLetLioCreateBudget}
                loading={weeklyAverageLoading}
                className="border-orange-500 text-orange-600 hover:border-orange-600 hover:text-orange-700"
              >
                Let LIO Create Your Budget
              </Button>,
            ]
          : []),
        <Button key="cancel" onClick={onCancel}>
          Cancel
        </Button>,
        <Button
          key="submit"
          type="primary"
          icon={<SaveOutlined />}
          onClick={handleSubmit}
          loading={isSubmitting || storeLoading}
          disabled={isSaveButtonDisabled()}
        >
          Save Sales Data
        </Button>
      ]}
      width="90vw"
      style={{ maxWidth: '1200px' }}
      destroyOnHidden
      maskClosable={false}
    >
      {(isSubmitting || storeLoading) && (
        <div className="absolute inset-0 bg-white bg-opacity-75 z-50 flex items-center justify-center rounded-lg">
          <div className="text-center">
            <Spin size="large" />
            <p className="mt-4 text-gray-600">Saving sales data...</p>
          </div>
        </div>
      )}



      <Space direction="vertical" style={{ width: '100%' }} size="large">
        {/* Weekly Totals Section - Only show when not auto-opened from summary */}
        {!autoOpenFromSummary && (
          <Card
            title="Weekly Totals"
            size="small"
            extra={
              <div className="text-xs text-gray-500">
                {formData.dailyData.filter(day => day.restaurant_open === 1).length} of 7 days open
                {areAllDaysClosed() && (
                  <span className="text-red-500 ml-2">⚠️ All days are closed</span>
                )}
              </div>
            }
          >
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} md={8} lg={6}>
                <div>
                  <Text strong className="text-sm">Sales Budget:</Text>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={formData.weeklyTotals.salesBudget}
                    onChange={(e) => handleWeeklyTotalsChange('salesBudget', sanitizeDecimalInput(e.target.value))}
                    prefix="$"
                    placeholder="0.00"
                    className="mt-1"
                  />
                </div>
              </Col>
              <Col xs={24} sm={12} md={8} lg={6}>
                <div>
                  <Text strong className="text-sm">Actual Sales - In Store:</Text>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={formData.weeklyTotals.actualSalesInStore}
                    onChange={(e) => handleWeeklyTotalsChange('actualSalesInStore', sanitizeDecimalInput(e.target.value))}
                    prefix="$"
                    placeholder="0.00"
                    className="mt-1"
                  />
                </div>
              </Col>
              <Col xs={24} sm={12} md={8} lg={6}>
                <div>
                  <Text strong className="text-sm">Actual Sales - App:</Text>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={formData.weeklyTotals.actualSalesAppOnline}
                    onChange={(e) => handleWeeklyTotalsChange('actualSalesAppOnline', sanitizeDecimalInput(e.target.value))}
                    prefix="$"
                    placeholder="0.00"
                    className="mt-1"
                  />
                </div>
              </Col>
              <Col xs={24} sm={12} md={8} lg={6}>
                <div>
                  <Text strong className="text-sm">Daily Tickets:</Text>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={formData.weeklyTotals.dailyTickets}
                    onChange={(e) => handleWeeklyTotalsChange('dailyTickets', sanitizeDecimalInput(e.target.value, 0))}
                    placeholder="0"
                    className="mt-1"
                  />
                </div>
              </Col>
            </Row>


            {/* Dynamic Provider Fields */}
            {getProviders().length > 0 && (
              <>
                <Divider orientation="left">Third Party Sales</Divider>
                <Row gutter={[16, 16]}>
                  {getProviders().map((provider) => (
                    <Col xs={24} sm={12} md={8} lg={6} key={provider.provider_name}>
                      <div>
                        <Text strong className="text-sm">Actual Sales - {provider.provider_name}:</Text>
                        <Input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={formData.weeklyTotals[`actualSales${provider.provider_name.replace(/\s+/g, '')}`] || 0}
                          onChange={(e) => {
                            const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                            handleWeeklyTotalsChange(providerKey, sanitizeDecimalInput(e.target.value));
                          }}
                          prefix="$"
                          placeholder="0.00"
                          className="mt-1"
                        />
                      </div>
                    </Col>
                  ))}
                </Row>
              </>
            )}
          </Card>
        )}

        {/* Labor Rate Input - Show when user clicks "Set New Labor Rate" */}
        {showLaborRateInput && (
          <Card
            title={
              <div className="flex items-center justify-between w-full">
                <span>Set New Labor Rate</span>
                <Button
                  type="text"
                  size="small"
                  onClick={() => {
                    setShowLaborRateInput(false);
                    setNewLaborRateValue('');
                  }}
                  className="text-gray-500 hover:text-gray-700"
                >
                  ✕ Close
                </Button>
              </div>
            }
            size="small"
            style={{ borderColor: '#84cc16', borderWidth: '2px', marginTop: '16px' }}
          >
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} md={8} lg={6}>
                <div>
                  <Text strong className="text-sm">Average Hourly Rate:</Text>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={newLaborRateValue || formData.weeklyTotals.average_hourly_rate}
                    onChange={(e) => {
                      const value = e.target.value;
                      setNewLaborRateValue(value);
                      handleLaborRateChange(value);
                    }}
                    prefix="$"
                    placeholder="0.00"
                    className="mt-1"
                    style={{ borderColor: '#84cc16' }}
                  />
                  <Text type="secondary" className="text-xs mt-1 block">
                    Enter your new average hourly labor rate
                  </Text>
                  <Button
                    type="primary"
                    onClick={() => {
                      if (newLaborRateValue && parseFloat(newLaborRateValue) > 0) {
                        message.success(`New labor rate of $${parseFloat(newLaborRateValue).toFixed(2)} has been set`);
                        setShowLaborRateInput(false);
                        setNewLaborRateValue('');
                      } else {
                        message.warning('Please enter a valid labor rate');
                      }
                    }}
                    className="mt-2"
                    style={{ backgroundColor: '#84cc16', borderColor: '#84cc16' }}
                  >
                    Set Rate
                  </Button>
                </div>
              </Col>
            </Row>
          </Card>
        )}

        {/* Edit Weekly Rate Button - Show only when "Use Current Rate" was selected */}
        {laborRateConfirmed && selectedLaborRateChoice === 'current' && !showLaborRateInput && (
          <Card
            size="small"
            style={{ borderColor: '#faad14', borderWidth: '2px', backgroundColor: '#fffbe6' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <Text strong className="text-sm block mb-1">
                  Current Labor Rate: ${formData.weeklyTotals.average_hourly_rate || 0}
                </Text>
                <Text type="secondary" className="text-xs">
                  Using current labor rate. Click below to edit if needed.
                </Text>
              </div>
              <Button
                onClick={() => setShowEditWeeklyRateWarningModal(true)}
                icon={<EditOutlined />}
                style={{ backgroundColor: '#faad14', borderColor: '#faad14', color: 'white' }}
              >
                Edit Weekly Rate
              </Button>
            </div>
          </Card>
        )}

        {/* Daily Data Table */}
        <Card
          title={
            <div className="flex items-center gap-2 flex-wrap">
              <span>Daily Sales Data</span>
              <span className={`text-xs font-semibold ${salesBasisNote(formData.dailyData).tone}`}>
                {salesBasisNote(formData.dailyData).text}
              </span>
            </div>
          }
          size="small"
          extra={
            <div className="text-xs text-gray-500 flex items-center gap-2">
              <span>💡 Toggle switches control restaurant open/closed status for each day</span>
              {!hasBudgetedSales() && (
                <span className="text-red-500 ml-2">⚠️ Budgeted sales required to save</span>
              )}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <Table
              dataSource={formData.dailyData}
              pagination={false}
              size="small"
              rowKey={(record) => record.key}
              scroll={{ x: 'max-content' }}
              rowClassName={(record) => isDayClosed(record) ? 'opacity-50 bg-gray-50' : ''}
              summary={(pageData) => {
                const currentProviders = getProviders();
                const totals = pageData.reduce((acc, record) => {
                  acc.budgetedSales += parseFloat(record.budgetedSales) || 0;
                  acc.actualSalesInStore += parseFloat(record.actualSalesInStore) || 0;
                  acc.actualSalesAppOnline += parseFloat(record.actualSalesAppOnline) || 0;
                  acc.dailyTickets += parseFloat(record.dailyTickets) || 0;

                  currentProviders.forEach(provider => {
                    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                    if (!acc[providerKey]) acc[providerKey] = 0;
                    acc[providerKey] += parseFloat(record[providerKey]) || 0;
                  });

                  return acc;
                }, {
                  budgetedSales: 0,
                  actualSalesInStore: 0,
                  actualSalesAppOnline: 0,
                  dailyTickets: 0,
                  ...currentProviders.reduce((acc, provider) => {
                    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                    acc[providerKey] = 0;
                    return acc;
                  }, {})
                });

                const netSalesActualTotal = totals.actualSalesInStore + totals.actualSalesAppOnline +
                  currentProviders.reduce((sum, provider) => {
                    const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                    return sum + totals[providerKey];
                  }, 0);

                if (autoOpenFromSummary) {
                  // Only show budgeted sales total when auto-opened from summary
                  return (
                    <Table.Summary.Row style={{ backgroundColor: '#fafafa', fontWeight: 'bold' }}>
                      <Table.Summary.Cell index={0}>
                        <Text strong style={{ color: '#1890ff' }}>TOTAL</Text>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={1}>
                        <Text strong style={{ color: '#1890ff' }}>-</Text>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={2}>
                        <Text strong style={{ color: '#1890ff' }}>${totals.budgetedSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                      </Table.Summary.Cell>
                    </Table.Summary.Row>
                  );
                }

                // Show all totals when not auto-opened from summary
                const netUnderBudget =
                  totals.budgetedSales > 0 &&
                  netSalesActualTotal + 0.009 < totals.budgetedSales;
                const netTotalColor =
                  totals.budgetedSales > 0
                    ? netUnderBudget
                      ? '#d32f2f'
                      : '#2e7d32'
                    : '#1890ff';
                return (
                  <Table.Summary.Row style={{ backgroundColor: '#fafafa', fontWeight: 'bold' }}>
                    <Table.Summary.Cell index={0}>
                      <Text strong style={{ color: '#1890ff' }}>TOTAL</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={1}>
                      <Text strong style={{ color: '#1890ff' }}>-</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2}>
                      <Text strong style={{ color: '#1890ff' }}>${totals.budgetedSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3}>
                      <Text strong style={{ color: netTotalColor }}>${netSalesActualTotal.toFixed(2)}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4}>
                      <Text strong style={{ color: '#1890ff' }}>${totals.actualSalesInStore.toFixed(2)}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5}>
                      <Text strong style={{ color: '#1890ff' }}>${totals.actualSalesAppOnline.toFixed(2)}</Text>
                    </Table.Summary.Cell>
                    {currentProviders.map((provider, index) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return (
                        <Table.Summary.Cell key={providerKey} index={6 + index}>
                          <Text strong style={{ color: '#1890ff' }}>${totals[providerKey]?.toFixed(2) || '0.00'}</Text>
                        </Table.Summary.Cell>
                      );
                    })}
                    <Table.Summary.Cell index={6 + currentProviders.length}>
                      <Text strong style={{ color: '#1890ff' }}>{totals.dailyTickets.toFixed(0)}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={7 + currentProviders.length}>
                      <Text strong style={{ color: '#1890ff' }}>
                        {totals.budgetedSales > 0 && netSalesActualTotal > 0
                          ? calculateActualSalesBudget(totals.budgetedSales, netSalesActualTotal).toFixed(1)
                          : '0.0'}%
                      </Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={8 + currentProviders.length}>
                      <Text strong style={{ color: '#1890ff' }}>
                        {totals.dailyTickets > 0
                          ? calculateAverageDailyTicket(netSalesActualTotal, totals.dailyTickets)
                          : 0}
                      </Text>
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                );
              }}
              columns={autoOpenFromSummary ? [
                // Only show Day, Days Open, and Budgeted Sales when auto-opened from summary
                {
                  title: 'Day',
                  dataIndex: 'dayName',
                  key: 'dayName',
                  width: 160,
                  fixed: 'left',
                  render: (text, record) => {
                    const isAutoClosed = shouldDayBeClosed(record.dayName);
                    const needsBudget = record.restaurant_open === 1 && !(parseFloat(record.budgetedSales) > 0);
                    return (
                      <div className="min-w-[160px]">
                        <div className="font-medium flex items-center gap-2">
                          {text}
                          {isDayClosed(record) && (
                            <span className={`text-xs px-2 py-1 rounded whitespace-nowrap ${isAutoClosed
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
                  title: 'Days Open',
                  dataIndex: 'restaurant_open',
                  key: 'restaurant_open',
                  width: 140,
                  render: (isOpen, record, index) => {
                    const closeBlocked = cannotCloseDay(record);
                    return (
                      <div className="flex items-center gap-3 min-w-[140px]">
                        <ToggleSwitch
                          isOn={typeof isOpen === 'boolean' ? isOpen : isOpen === 1}
                          setIsOn={(checked) => {
                            if (!checked && closeBlocked) {
                              showCannotCloseDayWithDataModal();
                              return;
                            }
                            handleDailyDataChange(index, 'restaurant_open', checked ? 1 : 0);
                          }}
                          size="large"
                          locked={closeBlocked}
                          tooltip={closeBlocked ? CANNOT_CLOSE_DAY_WITH_DATA_MESSAGE : undefined}
                        />
                        <span className={`text-xs font-medium ${(typeof isOpen === 'boolean' ? isOpen : isOpen === 1) ? 'text-green-600' : 'text-red-600'}`}>
                          {(typeof isOpen === 'boolean' ? isOpen : isOpen === 1) ? 'Open' : 'Closed'}
                        </span>
                      </div>
                    );
                  }
                },
                {
                  title: 'Budgeted Sales',
                  dataIndex: 'budgetedSales',
                  key: 'budgetedSales',
                  width: 140,
                  render: (value, record, index) => {
                    const isClosed = isDayClosed(record);
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={budgetInputValue(value)}
                        onChange={(e) => handleInputChange(index, 'budgetedSales', sanitizeDecimalInput(e.target.value), record)}
                        onBlur={(e) => handleBudgetedSalesBlur(index, parseFloat(e.target.value) || 0, record)}
                        placeholder="0.00"
                        className="w-full"
                        prefix="$"
                        disabled={isClosed}
                        tabIndex={isClosed ? -1 : 0}
                        style={{
                          opacity: isClosed ? 0.5 : 1,
                          cursor: isClosed ? 'not-allowed' : 'text',
                          backgroundColor: isClosed ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                }
              ] : [
                // Show all columns when not auto-opened from summary
                {
                  title: 'Day',
                  dataIndex: 'dayName',
                  key: 'dayName',
                  width: 160,
                  fixed: 'left',
                  render: (text, record) => {
                    const isAutoClosed = shouldDayBeClosed(record.dayName);
                    const needsBudget = record.restaurant_open === 1 && !(parseFloat(record.budgetedSales) > 0);
                    return (
                      <div className="min-w-[160px]">
                        <div className="font-medium flex items-center gap-2">
                          {text}
                          {isDayClosed(record) && (
                            <span className={`text-xs px-2 py-1 rounded whitespace-nowrap ${isAutoClosed
                                ? 'bg-orange-100 text-orange-600'
                                : 'bg-red-100 text-red-600'
                              }`}>
                              {isAutoClosed ? 'AUTO-CLOSED' : 'CLOSED'}
                            </span>
                          )}
                          {needsBudget && (
                            <span className="text-xs px-2 py-1 rounded whitespace-nowrap bg-orange-100 text-orange-600 flex items-center gap-1">
                              <ExclamationCircleOutlined />
                              NEEDS BUDGET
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
                  title: 'Days Open',
                  dataIndex: 'restaurant_open',
                  key: 'restaurant_open',
                  width: 140,
                  render: (isOpen, record, index) => {
                    const closeBlocked = cannotCloseDay(record);
                    return (
                      <div className="flex items-center gap-3 min-w-[140px]">
                        <ToggleSwitch
                          isOn={typeof isOpen === 'boolean' ? isOpen : isOpen === 1}
                          setIsOn={(checked) => {
                            if (!checked && closeBlocked) {
                              showCannotCloseDayWithDataModal();
                              return;
                            }
                            handleDailyDataChange(index, 'restaurant_open', checked ? 1 : 0);
                          }}
                          size="large"
                          locked={closeBlocked}
                          tooltip={closeBlocked ? CANNOT_CLOSE_DAY_WITH_DATA_MESSAGE : undefined}
                        />
                        <span className={`text-xs font-medium ${(typeof isOpen === 'boolean' ? isOpen : isOpen === 1) ? 'text-green-600' : 'text-red-600'}`}>
                          {(typeof isOpen === 'boolean' ? isOpen : isOpen === 1) ? 'Open' : 'Closed'}
                        </span>
                      </div>
                    );
                  }
                },
                {
                  title: 'Budgeted Sales',
                  dataIndex: 'budgetedSales',
                  key: 'budgetedSales',
                  width: 140,
                  render: (value, record, index) => {
                    const isClosed = isDayClosed(record);
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={budgetInputValue(value)}
                        onChange={(e) => handleInputChange(index, 'budgetedSales', sanitizeDecimalInput(e.target.value), record)}
                        onBlur={(e) => handleBudgetedSalesBlur(index, parseFloat(e.target.value) || 0, record)}
                        placeholder="0.00"
                        className="w-full"
                        prefix="$"
                        disabled={isClosed}
                        tabIndex={isClosed ? -1 : 0}
                        style={{
                          opacity: isClosed ? 0.5 : 1,
                          cursor: isClosed ? 'not-allowed' : 'text',
                          backgroundColor: isClosed ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                },
                {
                  title: 'Net Sales - Actual',
                  dataIndex: 'netSalesActual',
                  key: 'netSalesActual',
                  width: 150,
                  render: (value, record) => {
                    const currentProviders = getProviders();
                    const actualSalesInStore = parseFloat(record.actualSalesInStore) || 0;
                    const actualSalesAppOnline = parseFloat(record.actualSalesAppOnline) || 0;
                    const providerSales = currentProviders.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);
                    const calculatedNetSales = actualSalesInStore + actualSalesAppOnline + providerSales;
                    const budget = parseFloat(record.budgetedSales) || 0;
                    const isUnderBudget = budget > 0 && calculatedNetSales + 0.009 < budget;
                    const color = budget > 0 ? (isUnderBudget ? '#d32f2f' : '#2e7d32') : '#1890ff';
                    const backgroundColor = budget > 0 ? (isUnderBudget ? '#ffebee' : '#e8f5e8') : '#f0f8ff';
                    return (
                      <Text style={{ backgroundColor, color, padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>
                        ${calculatedNetSales.toFixed(2)}
                      </Text>
                    );
                  }
                },
                {
                  title: 'Actual Sales - In Store',
                  dataIndex: 'actualSalesInStore',
                  key: 'actualSalesInStore',
                  width: 150,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isClosed = isDayClosed(record);
                    const isDisabled = isFuture || isClosed;
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={value}
                        onChange={(e) => handleInputChange(index, 'actualSalesInStore', sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        tabIndex={isDisabled ? -1 : 0}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isDisabled ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                },
                {
                  title: 'Actual Sales - App',
                  dataIndex: 'actualSalesAppOnline',
                  key: 'actualSalesAppOnline',
                  width: 150,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isClosed = isDayClosed(record);
                    const isDisabled = isFuture || isClosed;
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={value}
                        onChange={(e) => handleInputChange(index, 'actualSalesAppOnline', sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        tabIndex={isDisabled ? -1 : 0}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isDisabled ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                },
                // Dynamic Provider Columns
                ...getProviders().map(provider => ({
                  title: `Actual Sales - ${provider.provider_name}`,
                  dataIndex: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                  key: `actualSales${provider.provider_name.replace(/\s+/g, '')}`,
                  width: 150,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isClosed = isDayClosed(record);
                    const isDisabled = isFuture || isClosed;
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={value}
                        onChange={(e) => handleInputChange(index, `actualSales${provider.provider_name.replace(/\s+/g, '')}`, sanitizeDecimalInput(e.target.value), record)}
                        placeholder="0.00"
                        className="w-full"
                        disabled={isDisabled}
                        tabIndex={isDisabled ? -1 : 0}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isDisabled ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                })),
                {
                  title: '# Daily Tickets',
                  dataIndex: 'dailyTickets',
                  key: 'dailyTickets',
                  width: 150,
                  render: (value, record, index) => {
                    const isFuture = isFutureDate(record.date);
                    const isClosed = isDayClosed(record);
                    const isDisabled = isFuture || isClosed;
                    return (
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={value}
                        onChange={(e) => handleInputChange(index, 'dailyTickets', sanitizeDecimalInput(e.target.value, 0), record)}
                        placeholder="0"
                        className="w-full"
                        disabled={isDisabled}
                        tabIndex={isDisabled ? -1 : 0}
                        readOnly={isFuture}
                        style={{
                          opacity: isDisabled ? 0.5 : 1,
                          cursor: isDisabled ? 'not-allowed' : 'text',
                          backgroundColor: isDisabled ? '#f5f5f5' : 'white'
                        }}
                      />
                    );
                  }
                },
                {
                  title: 'Actual Sales Budget (%)',
                  dataIndex: 'actualSalesBudget',
                  key: 'actualSalesBudget',
                  width: 150,
                  render: (value, record) => {
                    const currentProviders = getProviders();
                    const budgetedSales = parseFloat(record.budgetedSales) || 0;
                    const actualSalesInStore = parseFloat(record.actualSalesInStore) || 0;
                    const actualSalesAppOnline = parseFloat(record.actualSalesAppOnline) || 0;
                    const providerSales = currentProviders.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);
                    const netSales = actualSalesInStore + actualSalesAppOnline + providerSales;
                    const actualSalesBudget = calculateActualSalesBudget(budgetedSales, netSales);
                    return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>{actualSalesBudget.toFixed(1)}%</Text>;
                  }
                },
                {
                  title: 'Average Daily Ticket',
                  dataIndex: 'averageDailyTicket',
                  key: 'averageDailyTicket',
                  width: 150,
                  render: (value, record) => {
                    const currentProviders = getProviders();
                    const actualSalesInStore = parseFloat(record.actualSalesInStore) || 0;
                    const actualSalesAppOnline = parseFloat(record.actualSalesAppOnline) || 0;
                    const providerSales = currentProviders.reduce((sum, provider) => {
                      const providerKey = `actualSales${provider.provider_name.replace(/\s+/g, '')}`;
                      return sum + (parseFloat(record[providerKey]) || 0);
                    }, 0);
                    const netSales = actualSalesInStore + actualSalesAppOnline + providerSales;
                    const dailyTickets = parseFloat(record.dailyTickets) || 0;
                    const avgDailyTicket = calculateAverageDailyTicket(netSales, dailyTickets);
                    return <Text style={{ backgroundColor: '#f0f8ff', padding: '2px 6px', borderRadius: '3px' }}>{avgDailyTicket}</Text>;
                  }
                }
              ]}
            />
          </div>
        </Card>
      </Space>


      <Modal
        title={
          <div className="flex items-center gap-2">
            <UserOutlined className="text-blue-500" />
            <span>Labor Rate Confirmation</span>
          </div>
        }
        open={showLaborRateConfirmationModal}
        onCancel={() => setShowLaborRateConfirmationModal(false)}
        footer={null}
        width={500}
        destroyOnClose
        closable={true}
        maskClosable={false}
        zIndex={1001}
      >
        <div>
          <Title level={3} className="mb-6 text-center" style={{ fontWeight: 700 }}>
            Confirm your avg hourly rate for this week
          </Title>

          <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-center">
            <Text className="text-sm text-gray-600">
              This rate is used to calculate your labor budget for each day.
            </Text>
          </div>

          <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-center">
            <Text className="block mb-2">
              New here? Watch this quick guide before continuing.
            </Text>
            <Button
              type="primary"
              icon={<QuestionCircleOutlined />}
              onClick={() => setIsGuideVideoModalVisible(true)}
              style={{ backgroundColor: '#1677ff', borderColor: '#1677ff' }}
            >
              Watch Guide Video
            </Button>
          </div>

          <div className="flex flex-col items-center gap-3">
            {previousWeekHasBudget && previousWeekLaborRate ? (
              <Button
                onClick={() => handleLaborRateConfirmationChoice('yes')}
                className="w-2/3 h-10 rounded-lg !text-white font-normal text-base"
                style={{ backgroundColor: '#84cc16', borderColor: '#84cc16' }}
              >
                {`Use last week's average hourly rate: $${previousWeekLaborRate.toFixed(2)}`}
              </Button>
            ) : defaultAvgHourlyRate > 0 ? (
              <Button
                onClick={() => handleLaborRateConfirmationChoice('useDefault')}
                className="w-2/3 h-10 rounded-lg !text-white font-normal text-base"
                style={{ backgroundColor: '#84cc16', borderColor: '#84cc16' }}
              >
                {`Use avg hourly rate: $${defaultAvgHourlyRate.toFixed(2)}`}
              </Button>
            ) : null}

            <Button
              onClick={() => handleLaborRateConfirmationChoice('setNew')}
              className="w-2/3 h-10 rounded-lg !text-white font-normal text-base"
              style={{ backgroundColor: '#84cc16', borderColor: '#84cc16' }}
            >
              Enter new labor rate
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        title="New User Guide Video"
        open={isGuideVideoModalVisible}
        onCancel={() => setIsGuideVideoModalVisible(false)}
        footer={null}
        width={900}
        centered
        destroyOnClose
      >
        <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', maxWidth: '100%' }}>
          <iframe
            src={NEW_USER_GUIDE_VIDEO_EMBED_URL}
            title="New User Guide Video"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              border: 0
            }}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      </Modal>

      {/* Edit Weekly Rate Warning Modal */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <WarningOutlined className="text-orange-500" />
            <span>Warning: Edit Weekly Rate</span>
          </div>
        }
        open={showEditWeeklyRateWarningModal}
        onCancel={() => {
          setShowEditWeeklyRateWarningModal(false);
        }}
        footer={[
          <Button
            key="cancel"
            onClick={() => {
              setShowEditWeeklyRateWarningModal(false);
            }}
          >
            Cancel
          </Button>,
          <Button
            key="proceed"
            type="primary"
            onClick={() => {
              setShowEditWeeklyRateWarningModal(false);
              setShowLaborRateInput(true);
              message.info('You can now edit the weekly labor rate in the input field below.');
            }}
            icon={<EditOutlined />}
            style={{ backgroundColor: '#faad14', borderColor: '#faad14', color: 'white' }}
          >
            Proceed to Edit
          </Button>
        ]}
        width={500}
        destroyOnClose
        closable={true}
        maskClosable={false}
        zIndex={1001}
      >
        <div className="text-center">
          <WarningOutlined
            className="text-6xl text-orange-500 mb-4"
            style={{ fontSize: '64px' }}
          />
          <Title level={4} className="mb-4">
            Warning: Editing Weekly Labor Rate
          </Title>

          <div className="bg-orange-50 p-4 rounded-lg mb-4">
            <Text strong className="text-orange-700 mb-2 block">
              Important Information:
            </Text>
            <div className="text-sm text-orange-600 space-y-1">
              <p>• Last week's rate: <strong>${previousWeekLaborRate?.toFixed(2) || 'N/A'}</strong></p>
              <p>• Current rate: <strong>${formData.weeklyTotals.average_hourly_rate || 0}</strong></p>
              <p>• Changing the labor rate will affect profit/loss calculations</p>
              <p>• Make sure the new rate is accurate for this week</p>
            </div>
          </div>

          <div className="text-sm text-gray-600">
            <p className="mb-2">
              <strong>Proceed to Edit:</strong> Open the labor rate input field to edit the rate
            </p>
            <p>
              <strong>Cancel:</strong> Return to the sales data form without editing the rate
            </p>
          </div>
        </div>
      </Modal>

      {/* Budget Validation Modal */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <ExclamationCircleOutlined className="text-orange-500" />
            <span>Missing Sales Budgets</span>
          </div>
        }
        open={showBudgetValidationModal}
        onCancel={() => setShowBudgetValidationModal(false)}
        footer={[
          <Button key="cancel" onClick={() => setShowBudgetValidationModal(false)}>
            Cancel
          </Button>,
          <Button
            key="no"
            onClick={() => handleBudgetValidationChoice(false)}
            style={{ backgroundColor: '#ff4d4f', borderColor: '#ff4d4f', color: 'white' }}
          >
            No, Save with $0
          </Button>,
          <Button
            key="yes"
            type="primary"
            onClick={() => handleBudgetValidationChoice(true)}
            icon={<DollarOutlined />}
          >
            Yes, Add Budgets
          </Button>
        ]}
        width={500}
        destroyOnClose
      >
        <div className="text-center">
          <ExclamationCircleOutlined
            className="text-6xl text-orange-500 mb-4"
            style={{ fontSize: '64px' }}
          />
          <Title level={4} className="mb-4">
            Some open days don't have sales budgets. Add them now?
          </Title>

          <div className="bg-gray-50 p-4 rounded-lg mb-4">
            <Text strong className="text-gray-700 mb-2 block">
              The following days are open but have $0 budgeted sales:
            </Text>
            <div className="space-y-2">
              {openDaysWithoutBudget.map((day, index) => (
                <div key={day.key} className="flex items-center justify-between bg-white p-2 rounded border">
                  <span className="font-medium">{day.dayName}</span>
                  <span className="text-red-500 font-bold">${day.budgetedSales || 0}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-sm text-gray-600">
            <p className="mb-2">
              <strong>Yes:</strong> Add budgeted sales for these days before saving
            </p>
            <p>
              <strong>No:</strong> Save the data with $0 budgeted sales for these days
            </p>
          </div>
        </div>
      </Modal>

      {/* Week Confirmation Modal */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <CalendarOutlined className="text-blue-500" />
            <span>Week Selection Confirmation</span>
          </div>
        }
        open={showWeekConfirmationModal}
        onCancel={() => handleWeekConfirmationChoice(false)}
        footer={[
          <Button key="cancel" onClick={() => handleWeekConfirmationChoice(false)}>
            Cancel
          </Button>,
          <Button
            key="proceed"
            type="primary"
            onClick={() => handleWeekConfirmationChoice(true)}
            icon={<CalendarOutlined />}
            style={{ backgroundColor: '#1890ff', borderColor: '#1890ff' }}
          >
            Yes, Proceed
          </Button>
        ]}
        width={600}
        destroyOnClose
        maskClosable={false}
        zIndex={1002}
      >
        <div className="text-center">
          <WarningOutlined
            className="text-6xl mb-4"
            style={{ fontSize: '64px', color: weekStatus?.isPastWeek ? '#ff4d4f' : '#ff4d4f' }}
          />
          <Title level={4} className="mb-4">
            {weekStatus?.isPastWeek ? 'Adding Data to Past Week' : 'Adding Data to Future Week'}
          </Title>

          <div className={`p-4 rounded-lg mb-4 ${weekStatus?.isPastWeek ? 'bg-red-50 border border-red-200' : 'bg-red-50 border border-red-200'
            }`}>
            <Text strong className={`mb-2 block ${weekStatus?.isPastWeek ? 'text-red-700' : 'text-red-700'
              }`}>
              Week Information:
            </Text>
            <div className={`text-sm space-y-1 ${weekStatus?.isPastWeek ? 'text-red-600' : 'text-red-600'
              }`}>
              <p>• Selected week: <strong>{weekStatus?.weekStart} - {weekStatus?.weekEnd}</strong></p>
              <p>• Current week: <strong>{weekStatus?.currentWeekStart} - {weekStatus?.currentWeekEnd}</strong></p>
              <p>• Week difference: <strong>{Math.abs(weekStatus?.daysDifference || 0)} days {weekStatus?.isPastWeek ? 'ago' : 'ahead'}</strong></p>
            </div>
          </div>

          <div className="bg-blue-50 p-4 rounded-lg mb-4">
            <Text strong className="text-blue-700 mb-2 block">
              {weekStatus?.isPastWeek ? 'Past Week Warning:' : 'Future Week Warning:'}
            </Text>
            <div className="text-sm text-blue-600 space-y-1">
              {weekStatus?.isPastWeek ? (
                <>
                  <p>• You are adding sales data to a week that has already passed</p>
                  <p>• This may affect historical reporting and analysis</p>
                  <p>• Make sure you have the correct week selected</p>
                  <p>• Consider if this data should be added to the current week instead</p>
                </>
              ) : (
                <>
                  <p>• You are adding sales data to a future week</p>
                  <p>• This is typically used for planning and forecasting budgets</p>
                  <p>• You can enter budget values for future weeks to plan ahead</p>
                  <p>• Make sure you have the correct week selected</p>
                </>
              )}
            </div>
          </div>

          <div className="text-sm text-gray-600">
            <p className="mb-2">
              <strong>Proceed:</strong> Continue adding data to this week
            </p>
            <p>
              <strong>Cancel:</strong> Close this dialog and select a different week
            </p>
          </div>
        </div>
      </Modal>
    </Modal>
  );
};

export default SalesDataModal;
