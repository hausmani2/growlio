import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { ReportCard, DailyPerformanceCard, IncompleteSetupGuideCard } from "./index";
import GrowlioIQPanel from "../growlioIQ/GrowlioIQPanel";
import KeyFindingsActionPlan from "./KeyFindingsActionPlan";
import useStore from "../../store/store";
import LoadingSpinner from "../layout/LoadingSpinner";
import { Button, Modal, message } from "antd";
import {
  getOnboardingProgress,
  getNextIncompleteSetupRoute,
  ONBOARDING_ROUTES,
  clearAutoZeroProfitabilityFromSimulation,
  hasOneMonthSalesInfo,
} from "../../utils/onboardingUtils";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";

const REPORT_CARD_TUTORIAL = {
  title: 'Report Card Tutorial',
  embedUrl: 'https://www.youtube.com/embed/XexAdO4ocK0?rel=0',
  watchUrl: 'https://www.youtube.com/watch?v=XexAdO4ocK0',
};

const currentWeekRange = () => [dayjs().startOf('week'), dayjs().endOf('week')];
const lastMonthRange = () => [
  dayjs().subtract(1, 'month').startOf('month'),
  dayjs().subtract(1, 'month').endOf('month'),
];

const isSameDayRange = (range, compare) => {
  const [start, end] = range || [];
  const [cmpStart, cmpEnd] = compare || [];
  return Boolean(
    start &&
      end &&
      cmpStart &&
      cmpEnd &&
      start.isSame(cmpStart, 'day') &&
      end.isSame(cmpEnd, 'day')
  );
};

const ReportCardPage = () => {
  const navigate = useNavigate();
  const [activeRestaurantId, setActiveRestaurantId] = useState(() => localStorage.getItem('restaurant_id'));
  // Free Profitability Score seeds last month into DailyDashboardData. Prefer that
  // range when setup is still incomplete so new signups see a score immediately.
  const [dateRange, setDateRange] = useState(() => {
    try {
      const cached = useStore.getState()?.restaurantOnboardingData;
      const progress = cached ? getOnboardingProgress(cached) : null;
      const complete = progress?.restaurant?.onboarding_complete === true;
      if (progress?.restaurant && !complete) return lastMonthRange();
    } catch (_) {
      // fall through to current week
    }
    return currentWeekRange();
  });
  const [quickSelectLabel, setQuickSelectLabel] = useState(() => {
    try {
      const cached = useStore.getState()?.restaurantOnboardingData;
      const progress = cached ? getOnboardingProgress(cached) : null;
      const complete = progress?.restaurant?.onboarding_complete === true;
      if (progress?.restaurant && !complete) return 'Last Month';
    } catch (_) {
      // fall through
    }
    return 'Current Week';
  });
  const didFallbackToLastMonthRef = useRef(false);
  const [isTutorialModalVisible, setIsTutorialModalVisible] = useState(false);
  
  const { 
    getSalesInformationSummary, 
    salesInformationSummary, 
    salesInformationSummaryLastGood,
    salesInformationSummaryLoading,
    salesInformationSummaryError,
    activeReportCardRange,
    getRestaurantOnboarding,
    restaurantOnboardingData,
    restaurantOnboardingDataTimestamp
  } = useStore();
  const selectedLocationId = useStore((s) => s.selectedLocationId);
  const clearUnseenFindings = useStore((s) => s.clearUnseenFindings);
  const hasFetchedRef = useRef(false); // Prevent multiple API calls
  const hasFetchedOnboardingRef = useRef(false); // Prevent multiple onboarding API calls
  
  const visibleRangeStart = dateRange?.[0]?.format?.("YYYY-MM-DD");
  const visibleRangeEnd = dateRange?.[1]?.format?.("YYYY-MM-DD");
  const summaryMatchesVisibleRange =
    Boolean(visibleRangeStart && visibleRangeEnd) &&
    activeReportCardRange?.start === visibleRangeStart &&
    activeReportCardRange?.end === visibleRangeEnd;

  // While a new range is loading, keep showing the last good card for that same
  // range instead of flashing zeros from a prior "Insufficient Data" response.
  // A persisted summary from another date range must not be shown as this period.
  const summaryData = !summaryMatchesVisibleRange
    ? null
    : salesInformationSummaryLoading &&
        salesInformationSummaryLastGood &&
        (salesInformationSummary?.message === 'Insufficient Data' ||
          salesInformationSummary?.error === 'Insufficient Data' ||
          salesInformationSummaryError === 'Insufficient Data')
      ? salesInformationSummaryLastGood
      : salesInformationSummary;

  useEffect(() => {
    clearUnseenFindings();
  }, [clearUnseenFindings]);

  // Calculate onboarding progress from cached store data
  // This prevents showing null state on re-renders by always using the latest cached data
  const cachedOnboardingProgress = useMemo(() => {
    if (restaurantOnboardingData) {
      try {
        const progress = getOnboardingProgress(restaurantOnboardingData);
        return progress;
      } catch (error) {
        console.error("❌ [ReportCardPage] Error calculating progress from cache:", error);
        return null;
      }
    }
    return null;
  }, [restaurantOnboardingData]);

  // State to hold progress from API calls (will be merged with cached progress)
  const [fetchedOnboardingProgress, setFetchedOnboardingProgress] = useState(null);

  // Use cached progress if available, otherwise use fetched progress
  const onboardingProgress = cachedOnboardingProgress || fetchedOnboardingProgress;

  // Keep restaurant id in sync during login/impersonation context switches.
  useEffect(() => {
    const syncRestaurantId = () => {
      setActiveRestaurantId(localStorage.getItem('restaurant_id'));
    };

    syncRestaurantId();
    window.addEventListener('storage', syncRestaurantId);
    window.addEventListener('auth-storage-change', syncRestaurantId);

    return () => {
      window.removeEventListener('storage', syncRestaurantId);
      window.removeEventListener('auth-storage-change', syncRestaurantId);
    };
  }, []);

  // Fetch sales information summary when date range changes
  // CRITICAL: Only call this API when restaurant exists
  const fetchSummaryData = async (startDate, endDate) => {
    try {
      // Check if restaurant exists before making API call
      const restaurants = restaurantOnboardingData?.restaurants || [];
      const hasRestaurant = Array.isArray(restaurants) && restaurants.length > 0;
      
      if (!hasRestaurant || !activeRestaurantId) {
        console.warn('⚠️ [ReportCardPage] Cannot fetch sales summary: No restaurant found');
        return;
      }
      
      await getSalesInformationSummary(startDate, endDate);
    } catch (error) {
      console.error("Error fetching sales summary:", error);
      message.error("Failed to load report card data");
    }
  };

  // Fetch sales information summary and onboarding data on mount
  useEffect(() => {
    const fetchData = async () => {
      // Fetch onboarding progress data - only if we don't have cached data or need refresh
      // Check if cached data is still fresh (less than 5 seconds old)
      const now = Date.now();
      const cacheAge = restaurantOnboardingDataTimestamp ? now - restaurantOnboardingDataTimestamp : Infinity;
      const CACHE_DURATION = 5000; // 5 seconds
      const hasFreshCache = restaurantOnboardingData && cacheAge < CACHE_DURATION;

      if (!hasFetchedOnboardingRef.current && !hasFreshCache) {
        hasFetchedOnboardingRef.current = true;
        try {
          // Force refresh to get latest data
          const result = await getRestaurantOnboarding(
            true,
            selectedLocationId || undefined
          );
              
          if (result.success && result.data) {
            const progress = getOnboardingProgress(result.data);
            setFetchedOnboardingProgress(progress);
          } else {
            console.warn("⚠️ [ReportCardPage] API call failed or no data:", result);
            // Only set default if we don't have cached data
            if (!cachedOnboardingProgress) {
              setFetchedOnboardingProgress({
                completionPercentage: 0,
                completedItems: [],
                currentStep: 1,
                items: [],
              });
            }
          }
        } catch (error) {
          console.error("❌ [ReportCardPage] Error fetching onboarding progress:", error);
          // Only set default if we don't have cached data
          if (!cachedOnboardingProgress) {
            setFetchedOnboardingProgress({
              completionPercentage: 0,
              completedItems: [],
              currentStep: 1,
              items: [],
            });
          }
        }
      }

      // CRITICAL: Only fetch sales information summary if restaurant exists
      const restaurants = restaurantOnboardingData?.restaurants || [];
      const hasRestaurant = Array.isArray(restaurants) && restaurants.length > 0;
      
      if (!hasRestaurant || !activeRestaurantId) {
        // Context is not ready yet; allow a later refetch when it becomes available.
        hasFetchedRef.current = false;
        return;
      }
      
      // Always load the visible range. A persisted card from another period
      // must not block the refresh.
      if (!hasFetchedRef.current) {
        hasFetchedRef.current = true;
        await fetchSummaryData(dateRange[0], dateRange[1]);
      }
    };

    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRestaurantId, restaurantOnboardingData, restaurantOnboardingDataTimestamp]); // Refetch when context becomes ready

  // Fetch data when date range changes
  useEffect(() => {
    if (dateRange && dateRange[0] && dateRange[1]) {
      fetchSummaryData(dateRange[0], dateRange[1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange, restaurantOnboardingData, activeRestaurantId, selectedLocationId]);

  // If the selected range has no daily sales yet (common right after signup when
  // the UI was on Current Week), fall back once to Last Month where free-score
  // data is seeded from Sales Information.
  useEffect(() => {
    const isInsufficient =
      salesInformationSummaryError === 'Insufficient Data' ||
      salesInformationSummary?.message === 'Insufficient Data' ||
      salesInformationSummary?.error === 'Insufficient Data';
    if (!isInsufficient || salesInformationSummaryLoading) return;
    if (didFallbackToLastMonthRef.current) return;
    if (isSameDayRange(dateRange, lastMonthRange())) return;

    didFallbackToLastMonthRef.current = true;
    setQuickSelectLabel('Last Month');
    setDateRange(lastMonthRange());
  }, [
    salesInformationSummary,
    salesInformationSummaryError,
    salesInformationSummaryLoading,
    dateRange,
  ]);

  const skipInitialLocationRefetch = useRef(true);
  useEffect(() => {
    if (skipInitialLocationRefetch.current) {
      skipInitialLocationRefetch.current = false;
      return;
    }
    if (!selectedLocationId || !dateRange?.[0] || !dateRange?.[1]) return;
    hasFetchedRef.current = false;
    hasFetchedOnboardingRef.current = false;

    const refreshForLocation = async () => {
      try {
        const result = await getRestaurantOnboarding(true, selectedLocationId);
        if (result.success && result.data) {
          setFetchedOnboardingProgress(getOnboardingProgress(result.data));
        }
      } catch (error) {
        console.error('[ReportCardPage] Error refreshing onboarding for location:', error);
      }
      await fetchSummaryData(dateRange[0], dateRange[1]);
    };

    refreshForLocation();
  }, [selectedLocationId]);

  // Extract and map data from API response
  // API response structure: { restaurant_id, start_date, end_date, summary: { sales, expenses, labour, cogs, profit, overall_score, grade } }
  const apiSummary = summaryData?.summary || summaryData;
  
  // Check if API returned an error message like "Insufficient Data"
  const hasError = salesInformationSummaryError === "Insufficient Data" ||
                   summaryData?.message === "Insufficient Data" || 
                   summaryData?.error === "Insufficient Data" ||
                   apiSummary?.message === "Insufficient Data" ||
                   apiSummary?.error === "Insufficient Data" ||
                   !apiSummary || 
                   !summaryData;
  
  // Map API response to component props
  // Clamp score to 0-100 range (API might return 1000, which should be 100)
  // If there's an error or insufficient data, set score to 0
  const rawScore = hasError ? 0 : (apiSummary?.overall_score || summaryData?.overall_score || summaryData?.score || summaryData?.profitability_score || 0);
  const score = Math.min(100, Math.max(0, rawScore)); // Clamp between 0 and 100

  // Extract grade details from API response
  const gradeDetails = apiSummary?.grade_details || summaryData?.grade_details || null;
  
  // Map goals from API response - use sales_information_goal if available
  const salesInfoGoal = summaryData?.sales_information_goal || apiSummary?.sales_information_goal;
  const goals = {
    labor: salesInfoGoal?.labour || salesInfoGoal?.labor || apiSummary?.labour?.goal || apiSummary?.labor?.goal || 18,
    cogs: salesInfoGoal?.cogs || apiSummary?.cogs?.goal || 16,
    rent: salesInfoGoal?.rent || apiSummary?.rent?.goal || 10,
    operatingExpenses: salesInfoGoal?.expenses || apiSummary?.expenses?.goal || 15,
  };
  
  // Map metrics from API response - ensure all values are properly extracted
  // Note: percentage prop in MiniGauge is actually the score, deltaPct prop is the percentage
  const rentSummary = apiSummary?.rent;
  const opexSummary = apiSummary?.expenses;
  const optionalNumber = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const metricAmount = (...values) => {
    for (const value of values) {
      const number = optionalNumber(value);
      if (number !== null) return number;
    }
    return hasError ? null : 0;
  };
  const metrics = {
    labor: {
      value: metricAmount(apiSummary?.labour?.value, apiSummary?.labor?.value),
      percentage: metricAmount(apiSummary?.labour?.score, apiSummary?.labor?.score), // score goes to percentage prop
      amount: metricAmount(apiSummary?.labour?.value, apiSummary?.labor?.value),
      deltaPct: hasError ? null : optionalNumber(apiSummary?.labour?.percentage ?? apiSummary?.labor?.percentage), // percentage goes to deltaPct prop
    },
    cogs: {
      value: metricAmount(apiSummary?.cogs?.value),
      percentage: metricAmount(apiSummary?.cogs?.score), // score goes to percentage prop
      amount: metricAmount(apiSummary?.cogs?.value),
      deltaPct: hasError ? null : optionalNumber(apiSummary?.cogs?.percentage), // percentage goes to deltaPct prop
    },
    rent: {
      value: metricAmount(rentSummary?.value),
      percentage: metricAmount(rentSummary?.score),
      amount: metricAmount(rentSummary?.value),
      deltaPct: hasError ? null : optionalNumber(rentSummary?.percentage),
    },
    operatingExpenses: {
      value: metricAmount(opexSummary?.value),
      percentage: metricAmount(opexSummary?.score),
      amount: metricAmount(opexSummary?.value),
      deltaPct: hasError ? null : optionalNumber(opexSummary?.percentage),
    },
  };
  
  // Map summary from API response - ensure sales and profit are properly extracted
  const summary = {
    sales: Number(apiSummary?.sales) || Number(summaryData?.sales) || 0,
    profit: Number(apiSummary?.profit) || Number(summaryData?.profit) || 0,
  };

  // Get dynamic onboarding progress data
  const completionPercentage = onboardingProgress?.completionPercentage ?? 0;
  const restaurant = onboardingProgress?.restaurant;
  const isOnboardingComplete = restaurant?.onboarding_complete === true;

  // Only clear after backend confirms one-month sales — clearing earlier lets
  // ProtectedRoutes bounce to /onboarding/score and flash that page.
  useEffect(() => {
    if (isOnboardingComplete || hasOneMonthSalesInfo(restaurantOnboardingData)) {
      clearAutoZeroProfitabilityFromSimulation();
    }
  }, [isOnboardingComplete, restaurantOnboardingData]);

  const handleContinueSetup = useCallback(() => {
    const nextRoute = getNextIncompleteSetupRoute(restaurantOnboardingData);
    if (nextRoute === ONBOARDING_ROUTES.SCORE) {
      useStore.setState({
        salesInformationData: null,
        salesInformationLoading: false,
        salesInformationError: null,
      });
    }
    navigate(nextRoute || ONBOARDING_ROUTES.ONBOARDING);
  }, [navigate, restaurantOnboardingData]);

  const playTutorialInCorner = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent('growlio:youtubePlayer', {
        detail: {
          action: 'open',
          title: REPORT_CARD_TUTORIAL.title,
          embedUrl: REPORT_CARD_TUTORIAL.embedUrl,
        },
      })
    );
    setIsTutorialModalVisible(false);
  }, []);

  const openTutorialInNewTab = useCallback(() => {
    window.open(REPORT_CARD_TUTORIAL.watchUrl, '_blank', 'noopener,noreferrer');
  }, []);

  const showInitialLoading =
    !summaryMatchesVisibleRange &&
    !salesInformationSummaryError;

  // Keep hooks execution order stable across renders.
  if (showInitialLoading) {
    return (
      <div className="w-full min-h-[40vh] flex items-center justify-center">
        <LoadingSpinner message="Loading report card..." />
      </div>
    );
  }

  return (
    <div className="w-full mx-auto">
      <div className="w-full flex flex-col gap-3">
       

        {(Number(apiSummary?.sales_review_days) > 0 || Number(apiSummary?.estimated_legacy_days) > 0) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {Number(apiSummary?.sales_review_days) > 0 && (
              <p className="m-0">
                {apiSummary.sales_review_days} day(s) need review. Those days are left out of the sales total and percentages.
              </p>
            )}
            {Number(apiSummary?.estimated_legacy_days) > 0 && (
              <p className="m-0">
                {apiSummary.estimated_legacy_days} day(s) are estimated from a monthly total split across open days. They are not verified daily sales.
              </p>
            )}
          </div>
        )}

        <div data-guidance="meet_lio_report_card">
          <ReportCard
            score={score}
            goals={goals}
            metrics={metrics}
            summary={summary}
            dateRange={dateRange}
            quickSelectLabel={quickSelectLabel}
            onDateRangeChange={setDateRange}
            onQuickSelectLabelChange={setQuickSelectLabel}
            loading={salesInformationSummaryLoading}
            gradeDetails={gradeDetails}
            showNextSteps={false}
            freeScoreMode={restaurant != null && !isOnboardingComplete}
            restaurantOnboardingData={restaurantOnboardingData}
            showSetupCompletePopup={isOnboardingComplete}
          />
        </div>

        {restaurant == null ? null : isOnboardingComplete ? (
          <>
            <KeyFindingsActionPlan
              startDate={dateRange?.[0]}
              endDate={dateRange?.[1]}
              autoRun
            />
            <GrowlioIQPanel initialDateRange={dateRange} hideDateControls />
            <DailyPerformanceCard dateRange={dateRange} goals={goals} />
          </>
        ) : (
          <IncompleteSetupGuideCard
            items={onboardingProgress?.items || []}
            setupPercent={completionPercentage}
            onContinue={handleContinueSetup}
            onWatchSetupVideo={() => setIsTutorialModalVisible(true)}
          />
        )}
        {restaurant != null && !isOnboardingComplete ? null : (
        <div className="p-3 bg-white rounded-xl shadow-lg border border-gray-100">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium text-base text-orange-600">
              Watch a tutorial on the{' '}
              <button
                type="button"
                onClick={() => setIsTutorialModalVisible(true)}
                className="text-purple-600 hover:text-purple-700 underline decoration-transparent hover:decoration-current transition-colors"
                title="Watch Report Card Tutorial"
              >
                Report Card
              </button>
            </p>
            <Button
              type="default"
              className="text-blue-600 hover:!text-blue-800 transition-colors font-medium text-base border border-blue-600"
              onClick={() => setIsTutorialModalVisible(true)}
            >
              Watch Video
            </Button>
          </div>
        </div>
        )}
      </div>

      <Modal
        title={REPORT_CARD_TUTORIAL.title}
        open={isTutorialModalVisible}
        onCancel={() => setIsTutorialModalVisible(false)}
        footer={[
          <Button key="corner" onClick={playTutorialInCorner}>
            Play in corner
          </Button>,
          <Button key="open" type="default" onClick={openTutorialInNewTab}>
            Open in new tab
          </Button>,
          <Button key="close" type="primary" onClick={() => setIsTutorialModalVisible(false)}>
            Close
          </Button>,
        ]}
        width={900}
        centered
        destroyOnClose={true}
        maskClosable={true}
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
            src={REPORT_CARD_TUTORIAL.embedUrl}
            title={REPORT_CARD_TUTORIAL.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </Modal>
    </div>
  );
};

export default ReportCardPage;
