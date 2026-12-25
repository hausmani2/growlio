import { apiGet, apiGetWithTimeout, apiPost } from "../../utils/axiosInterceptors";

const DASHBOARD_TIMEOUT_MS = 90000;
import dayjs from 'dayjs';
import { assertLaborOrCogsAllowedBySales } from "../../utils/salesEnteredGate";
import {
    ensureFranchiseRestaurantIdPersisted,
    isFranchiseReadOnlyView,
} from "../../utils/franchiseContext";

const createDashboardSlice = (set, get) => {
    return {
        name: 'dashboard',
        dashboardData: null,
        goalsData: null,
        loading: false,
        error: null,
        restaurantId: null,
        lastFetchedDate: null,
        lastFetchedLocationId: null,
        lastGoalsLocationId: null,
        
        // Date selection state for persistence across tabs
        selectedDate: null,
        selectedYear: null,
        selectedMonth: null,
        selectedWeek: null,
        availableWeeks: [],

        // Actions
        setLoading: (loading) => set({ loading }),
        setError: (error) => set({ error }),
        setDashboardData: (data) => set({ dashboardData: data }),
        setGoalsData: (data) => set({ goalsData: data }),

        // Date selection actions
        setSelectedDate: (date) => set({ selectedDate: date }),
        setSelectedYear: (year) => set({ selectedYear: year }),
        setSelectedMonth: (month) => set({ selectedMonth: month }),
        setSelectedWeek: (week) => set({ selectedWeek: week }),
        setAvailableWeeks: (weeks) => set({ availableWeeks: weeks }),
        
        // Clear date selection
        clearDateSelection: () => set({ 
            selectedDate: null, 
            selectedYear: null, 
            selectedMonth: null, 
            selectedWeek: null, 
            availableWeeks: [] 
        }),

        // Get current date selection
        getDateSelection: () => {
            const { selectedDate, selectedYear, selectedMonth, selectedWeek, availableWeeks } = get();
            
            // Calculate week start date if week is selected
            let weekStartDate = null;
            if (selectedWeek && availableWeeks.length > 0) {
                const selectedWeekData = availableWeeks.find(week => week.key === selectedWeek);
                if (selectedWeekData) {
                    weekStartDate = dayjs(selectedWeekData.startDate);
                }
            } else if (selectedDate) {
                weekStartDate = selectedDate;
            }
            
            return { 
                selectedDate, 
                selectedYear, 
                selectedMonth, 
                selectedWeek, 
                availableWeeks,
                weekStartDate 
            };
        },

        // Fetch dashboard data with caching
        fetchDashboardData: async (weekStart = null) => {
            try {
                set({ loading: true, error: null });
                
                // Get restaurant ID
                const restaurantId = await get().fetchRestaurantId();
                
                
                if (!restaurantId) {
                    // Don't throw error - just set loading to false and return
                    // This is expected for new users who haven't completed onboarding
                    set({ loading: false, error: null });
                    
                    return null;
                }
                
                const locationId = typeof get().getSelectedLocationId === 'function'
                    ? await get().getSelectedLocationId()
                    : get().selectedLocationId;

                let url = '/restaurant/dashboard/';
                let params = { restaurant_id: restaurantId };
                if (locationId) {
                    params.location_id = locationId;
                }
                
                if (weekStart) {
                    // Always send a date that matches the active week_start_day (dayjs weekStart).
                    // After setup changes, callers may still pass a stale mid-week / old-boundary date.
                    try {
                        const { setDayjsWeekStart, formatConfiguredWeekStart } = await import('../../utils/weekStart');
                        const goals = get().restaurantGoals;
                        if (goals?.week_start_day !== undefined && goals?.week_start_day !== null) {
                            setDayjsWeekStart(goals.week_start_day);
                        }
                        params.week_start = formatConfiguredWeekStart(weekStart);
                    } catch (_) {
                        params.week_start = weekStart;
                    }
                }
                
                // Convert params to query string
                const queryString = new URLSearchParams(params).toString();
                if (queryString) {
                    url += `?${queryString}`;
                }
                
                
                const response = await apiGetWithTimeout(url, DASHBOARD_TIMEOUT_MS);
                
                
                const activeLocationId = await get().getSelectedLocationId?.();
                set({ 
                    dashboardData: response.data, 
                    loading: false,
                    lastFetchedDate: weekStart || new Date().toISOString(),
                    lastFetchedLocationId: activeLocationId ?? null,
                });
                
                // Goals are optional for member roles. Do not let a goals 403 block
                // Close Out Your Day when dashboard data was fetched successfully.
                get().fetchGoalsData(restaurantId).catch((goalsError) => {
                    console.warn('Goals data unavailable; continuing with dashboard data:', goalsError?.message || goalsError);
                });
                
                return response.data;
            } catch (error) {
                console.error('❌ Error in fetchDashboardData:', error);
                set({ error: error.message, loading: false });
                throw error;
            }
        },

        // Check if data needs to be refreshed
        shouldRefreshData: (weekStart) => {
            const { lastFetchedDate, dashboardData, lastFetchedLocationId, selectedLocationId } = get();
            
            if (!dashboardData || !lastFetchedDate) {
                return true;
            }

            if (
                selectedLocationId &&
                lastFetchedLocationId !== selectedLocationId
            ) {
                return true;
            }
            
            if (weekStart) {
                // Use a more reliable week comparison that doesn't depend on dayjs week start configuration
                // Compare the actual dates directly instead of using startOf('week')
                const lastFetchedDateObj = dayjs(lastFetchedDate);
                const requestedDateObj = dayjs(weekStart);
                
                // Check if the dates are in the same week by comparing their week numbers and years
                const lastFetchedWeek = lastFetchedDateObj.week();
                const lastFetchedYear = lastFetchedDateObj.year();
                const requestedWeek = requestedDateObj.week();
                const requestedYear = requestedDateObj.year();
                
                const shouldRefresh = lastFetchedWeek !== requestedWeek || lastFetchedYear !== requestedYear;
                
                
                
                return shouldRefresh;
            }
            
            
            return false;
        },

        // Fetch data only if needed
        fetchDashboardDataIfNeeded: async (weekStart = null) => {
            
            
            // Force refresh for current week to ensure we always get the latest data
            const currentDate = dayjs();
            const requestedDate = weekStart ? dayjs(weekStart) : null;
            const isCurrentWeek = requestedDate && 
                                 requestedDate.week() === currentDate.week() && 
                                 requestedDate.year() === currentDate.year();
            
            
            
            // Always fetch fresh data for current week
            if (isCurrentWeek) {
                
                return await get().fetchDashboardData(weekStart);
            }
            
            const shouldRefresh = get().shouldRefreshData(weekStart);

            
            if (shouldRefresh) {
                
                return await get().fetchDashboardData(weekStart);
            }
            
            
            return get().dashboardData;
        },

        // Fetch goals data
        fetchGoalsData: async (restaurantId = null) => {
            const currentState = get();
            
            // Prevent multiple concurrent calls - if already loading, wait for existing request
            if (currentState.loading) {
                return new Promise((resolve) => {
                    const checkInterval = setInterval(() => {
                        const state = get();
                        if (!state.loading) {
                            clearInterval(checkInterval);
                            resolve(state.goalsData);
                        }
                    }, 100);
                    
                    // Timeout after 10 seconds
                    setTimeout(() => {
                        clearInterval(checkInterval);
                        resolve(null);
                    }, 10000);
                });
            }
            
            const activeLocationId = await get().getSelectedLocationId?.();

            if (currentState.goalsData) {
                const sameRestaurant =
                    !restaurantId ||
                    currentState.goalsData.restaurant_id === restaurantId;
                const sameLocation =
                    !activeLocationId ||
                    currentState.lastGoalsLocationId === activeLocationId;
                if (sameRestaurant && sameLocation) {
                    return currentState.goalsData;
                }
            }
            
            try {
                set({ loading: true, error: null });
                
                // Get restaurant ID if not provided
                const targetRestaurantId = restaurantId || await get().fetchRestaurantId();
                if (!targetRestaurantId) {
                    // Don't throw error - just set loading to false and return
                    // This is expected for new users who haven't completed onboarding
                    set({ loading: false, error: null });
                    
                    return null;
                }
                
                const goalsUrl = await get().appendLocationToUrl(
                    `/restaurant/goals/?restaurant_id=${targetRestaurantId}`
                );
                const url = goalsUrl;
                const response = await apiGet(url);
                set({
                    goalsData: response.data,
                    loading: false,
                    lastGoalsLocationId: activeLocationId ?? null,
                });
                return response.data;
            } catch (error) {
                const targetRestaurantId = restaurantId || get().restaurantId || localStorage.getItem('restaurant_id');
                const fallbackGoals = {
                    restaurant_id: targetRestaurantId,
                    restaurant_days: [],
                    __failed: true,
                    __error: error.message
                };

                set({
                    goalsData: fallbackGoals,
                    error: null,
                    loading: false,
                    lastGoalsLocationId: activeLocationId ?? null,
                });
                return fallbackGoals;
            }
        },

        // Get goals data
        getGoalsData: () => {
            const { goalsData } = get();
            return goalsData || null;
        },

        // Get labour goal
        getLabourGoal: () => {
            const { goalsData } = get();
            return goalsData?.labour_goal || null;
        },

        // Get COGS goal
        getCogsGoal: () => {
            const { goalsData } = get();
            return goalsData?.cogs_goal || null;
        },

        // Get delivery days
        getDeliveryDays: () => {
            const { goalsData } = get();
            return goalsData?.delivery_days || [];
        },

        // Get restaurant days (OPEN days)
        // IMPORTANT: restaurant_days contains the days when restaurant is OPEN
        // If restaurant_days is empty [], it means ALL days are CLOSED
        // If restaurant_days has days like ["Sunday", "Monday"], those are OPEN days
        getRestaurantDays: () => {
            const { goalsData } = get();
            return goalsData?.restaurant_days || [];
        },

        // Check if a specific day is OPEN based on restaurant_days
        // Returns true if day is OPEN, false if CLOSED
        isRestaurantDayOpen: (dayName) => {
            const { goalsData } = get();
            if (!goalsData || !goalsData.restaurant_days || !Array.isArray(goalsData.restaurant_days)) {
                // If no data, default to all days closed (empty array means all closed)
                return false;
            }

            // Normalize day names for case-insensitive comparison
            const normalizedDayName = dayName ? dayName.trim() : '';
            const normalizedRestaurantDays = goalsData.restaurant_days.map(day => 
                day ? day.trim() : ''
            );

            // Check if this day is IN the restaurant_days array (case-insensitive)
            // If it's in the array, it means the restaurant is OPEN on that day
            // If it's NOT in the array (or array is empty), it means the restaurant is CLOSED on that day
            return normalizedRestaurantDays.some(openDay => 
                openDay.toLowerCase() === normalizedDayName.toLowerCase()
            );
        },

        // Get sales performance data
        getSalesPerformance: () => {
            const { dashboardData } = get();
            return dashboardData?.["Sales Performance"] || null;
        },

        // Get COGS performance data
        getCogsPerformance: () => {
            const { dashboardData } = get();
            return dashboardData?.["COGS Performance"] || null;
        },

        // Get labor performance data
        getLaborPerformance: () => {
            const { dashboardData } = get();
            return dashboardData?.["Labor Performance"] || null;
        },

        // Get profit after COGS & labor data
        getProfitAfterCogsLabor: () => {
            const { dashboardData } = get();
            return dashboardData?.Profit || null;
        },

        // Get fixed expenses data
        getFixedExpenses: () => {
            const { dashboardData } = get();
            return dashboardData?.["Expenses and Net Profit"] || null;
        },

        // Get net profit data
        getNetProfit: () => {
            const { dashboardData } = get();
            return dashboardData?.["Expenses and Net Profit"] || null;
        },

        // Get daily entries
        getDailyEntries: () => {
            const { dashboardData } = get();
            return dashboardData?.daily_entries || [];
        },

        // Get all dashboard data
        getAllDashboardData: () => {
            const { dashboardData } = get();
            return dashboardData || null;
        },

        // Get specific daily entry by date
        getDailyEntryByDate: (date) => {
            const { dashboardData } = get();
            if (!dashboardData?.daily_entries) return null;
            
            const targetDate = dayjs(date).format('YYYY-MM-DD');
            return dashboardData.daily_entries.find(entry => 
                dayjs(entry.date).format('YYYY-MM-DD') === targetDate
            ) || null;
        },

        // Get sales data for a specific date
        getSalesDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["Sales Performance"] || null;
        },

        // Get COGS data for a specific date
        getCogsDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["COGS Performance"] || null;
        },

        // Get labor data for a specific date
        getLaborDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["Labor Performance"] || null;
        },

        // Get profit data for a specific date
        getProfitDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["Profit After COGS & Labor"] || null;
        },

        // Get fixed expenses data for a specific date
        getFixedExpensesDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["Fixed Expenses"] || null;
        },

        // Get net profit data for a specific date
        getNetProfitDataForDate: (date) => {
            const dailyEntry = get().getDailyEntryByDate(date);
            return dailyEntry?.["Net Profit"] || null;
        },


        // Save dashboard data
        saveDashboardData: async (dashboardData) => {
            try {
                set({ loading: true, error: null });
                
                // Check if this is the new payload format (has section_data)
                const isNewPayloadFormat = dashboardData.section_data && dashboardData.section;
                
                if (isNewPayloadFormat) {
                    // Handle new payload format
                    
                    // Get restaurant ID for new payload format
                    const restaurantId = await get().fetchRestaurantId();
                    
                    if (!restaurantId) {
                        
                        set({ loading: false, error: null });
                        return null;
                    }
                    
                    const locationId = typeof get().getSelectedLocationId === 'function'
                        ? await get().getSelectedLocationId()
                        : get().selectedLocationId;

                    // Frontend Sales-first gate for manual Labor/COGS
                    const salesGate = assertLaborOrCogsAllowedBySales(
                        dashboardData,
                        get().dashboardData,
                        restaurantId,
                        locationId
                    );
                    if (!salesGate.ok) {
                        set({ loading: false, error: salesGate.message });
                        throw new Error(salesGate.message);
                    }

                    // Add restaurant_id to the new payload format
                    const payloadWithRestaurantId = {
                        ...dashboardData,
                        restaurant_id: restaurantId,
                        ...(locationId ? { location_id: locationId } : {}),
                    };
                    
                    const response = await apiPost('/restaurant/dashboard/', payloadWithRestaurantId);
                    
                    // Invalidate cache after successful save to ensure fresh data is fetched
                    set({ 
                        loading: false, 
                        dashboardData: null, 
                        lastFetchedDate: null 
                    });

                    const created = response?.data?.notifications || [];
                    if (created.length > 0) {
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(
                                new CustomEvent('lio-notifications-refresh')
                            );
                        }
                        try {
                            const { message } = await import('antd');
                            const first = created[0];
                            const more =
                                created.length > 1
                                    ? ` (+${created.length - 1} more)`
                                    : '';
                            message.warning({
                                content: `${first.title || 'LIO alert'}${more}`,
                                duration: 6,
                                key: 'lio-closeout-notifications',
                            });
                        } catch {
                            // toast is best-effort
                        }
                    }
                    
                    return response.data;
                }
                
                // Handle old payload format (backward compatibility)
                // Get restaurant ID using the fetchRestaurantId method
                const restaurantId = await get().fetchRestaurantId();

                if (!restaurantId) {

                    set({ loading: false, error: null });
                    return null;
                }

                const locationId = typeof get().getSelectedLocationId === 'function'
                    ? await get().getSelectedLocationId()
                    : get().selectedLocationId;
                const locationQuery = locationId ? `&location_id=${locationId}` : '';

                // First, get existing data to merge with new data
                let existingData = {};
                try {
                    const weekStart = dashboardData.week_start || dashboardData.month;
                    const existingResponse = await apiGet(`/restaurant/dashboard/?restaurant_id=${restaurantId}&week_start=${weekStart}${locationQuery}`);
                    if (existingResponse.data) {
                        existingData = existingResponse.data;
                    }
                } catch (fetchError) {
                    // If no existing data, that's fine - we'll create new
                    
                }

                // Check if this is a sales-only payload (has sales_budget at root level)
                const isSalesOnlyPayload = 'sales_budget' in dashboardData && 
                                          !('Sales Performance' in dashboardData);

                let mergedData;
                
                if (isSalesOnlyPayload) {
                    // For sales-only payload, use the simplified structure
                    mergedData = {
                        ...dashboardData,
                        restaurant_id: restaurantId,
                        ...(locationId ? { location_id: locationId } : {}),
                    };
                } else {
                    // For full dashboard payload, merge with existing data and add default sections
                    mergedData = {
                        ...existingData,
                        ...dashboardData,
                        restaurant_id: restaurantId,
                        ...(locationId ? { location_id: locationId } : {}),
                    };

                    // Ensure all required sections have at least default values
                    const defaultSections = {
                        "Sales Performance": {
                            sales_budget: "0.00",
                            actual_sales_in_store: "0.00",
                            actual_sales_app_online: "0.00",
                            actual_sales_door_dash: "0.00",
                            net_sales_actual: "0.00",
                            daily_tickets: 0,
                            average_daily_ticket: "0.00"
                        },
                        "COGS Performance": {
                            cogs_budget: "0.00",
                            cogs_actual: "0.00",
                            weekly_remaining_cog: "0.00"
                        },
                        "Labor Performance": {
                            labor_hours_budget: "0.00",
                            labor_hours_actual: "0.00",
                            budgeted_labor_dollars: "0.00",
                            actual_labor_dollars: "0.00",
                            daily_labor_rate: "0.00"
                        },
                        "Profit After COGS & Labor": {
                            third_party_fees: "0.00",
                            profit_after_cogs_labor: "0.00",
                            daily_variable_profit_percent: "0.00",
                            weekly_variable_profit_percent: "0.00"
                        },
                        "Fixed Expenses": {
                            fixed_weekly_expenses: "0.00"
                        },
                        "Net Profit": {
                            net_profit: "0.00",
                            net_profit_margin: "0.00"
                        }
                    };

                    // Ensure all sections exist with at least default values
                    Object.keys(defaultSections).forEach(sectionKey => {
                        if (!mergedData[sectionKey]) {
                            mergedData[sectionKey] = defaultSections[sectionKey];
                        } else {
                            // Merge existing section data with defaults
                            mergedData[sectionKey] = {
                                ...defaultSections[sectionKey],
                                ...mergedData[sectionKey]
                            };
                        }
                    });
                }

                // Handle daily entries - merge existing with new
                if (!mergedData.daily_entries) {
                    mergedData.daily_entries = [];
                }

                // If new data has daily entries, merge them
                if (dashboardData.daily_entries && dashboardData.daily_entries.length > 0) {
                    dashboardData.daily_entries.forEach(newEntry => {
                        const existingEntryIndex = mergedData.daily_entries.findIndex(
                            existing => existing.date === newEntry.date
                        );

                        if (isSalesOnlyPayload) {
                            // For sales-only payload, use simplified structure
                            const salesOnlyEntry = {
                                date: newEntry.date,
                                day: newEntry.day,
                                "Sales Performance": newEntry["Sales Performance"] || {
                                    status: true,
                                    data: {
                                        sales_budget: "0.00",
                                        actual_sales_in_store: "0.00",
                                        actual_sales_app_online: "0.00",
                                        actual_sales_door_dash: "0.00",
                                        net_sales_actual: "0.00",
                                        daily_tickets: 0,
                                        average_daily_ticket: "0.00"
                                    }
                                }
                            };

                            if (existingEntryIndex >= 0) {
                                // Update existing entry for sales-only
                                mergedData.daily_entries[existingEntryIndex] = {
                                    ...mergedData.daily_entries[existingEntryIndex],
                                    ...salesOnlyEntry
                                };
                            } else {
                                // Add new entry for sales-only
                                mergedData.daily_entries.push(salesOnlyEntry);
                            }
                        } else {
                            // For full dashboard payload, use complete structure
                            const defaultDailyEntry = {
                                date: newEntry.date,
                                day: newEntry.day,
                                "Sales Performance": {
                                    sales_budget: "0.00",
                                    actual_sales_in_store: "0.00",
                                    actual_sales_app_online: "0.00",
                                    actual_sales_door_dash: "0.00",
                                    net_sales_actual: "0.00",
                                    daily_tickets: 0,
                                    average_daily_ticket: "0.00"
                                },
                               
                            };

                            if (existingEntryIndex >= 0) {
                                // Update existing entry - merge with defaults and new data
                                const existingEntry = mergedData.daily_entries[existingEntryIndex];
                                mergedData.daily_entries[existingEntryIndex] = {
                                    ...defaultDailyEntry,
                                    ...existingEntry,
                                    ...newEntry,
                                    // Ensure all sections are properly merged
                                    "Sales Performance": {
                                        ...defaultDailyEntry["Sales Performance"],
                                        ...existingEntry["Sales Performance"],
                                        ...newEntry["Sales Performance"]
                                    },
                                    "COGS Performance": {
                                        ...defaultDailyEntry["COGS Performance"],
                                        ...existingEntry["COGS Performance"],
                                        ...newEntry["COGS Performance"]
                                    },
                                    "Labor Performance": {
                                        ...defaultDailyEntry["Labor Performance"],
                                        ...existingEntry["Labor Performance"],
                                        ...newEntry["Labor Performance"]
                                    },
                                    "Profit After COGS & Labor": {
                                        ...defaultDailyEntry["Profit After COGS & Labor"],
                                        ...existingEntry["Profit After COGS & Labor"],
                                        ...newEntry["Profit After COGS & Labor"]
                                    },
                                    "Fixed Expenses": {
                                        ...defaultDailyEntry["Fixed Expenses"],
                                        ...existingEntry["Fixed Expenses"],
                                        ...newEntry["Fixed Expenses"]
                                    },
                                    "Net Profit": {
                                        ...defaultDailyEntry["Net Profit"],
                                        ...existingEntry["Net Profit"],
                                        ...newEntry["Net Profit"]
                                    }
                                };
                            } else {
                                // Add new entry - merge with defaults
                                mergedData.daily_entries.push({
                                    ...defaultDailyEntry,
                                    ...newEntry,
                                    // Ensure all sections are properly merged
                                    "Sales Performance": {
                                        ...defaultDailyEntry["Sales Performance"],
                                        ...newEntry["Sales Performance"]
                                    },
                                    "COGS Performance": {
                                        ...defaultDailyEntry["COGS Performance"],
                                        ...newEntry["COGS Performance"]
                                    },
                                    "Labor Performance": {
                                        ...defaultDailyEntry["Labor Performance"],
                                        ...newEntry["Labor Performance"]
                                    },
                                    "Profit After COGS & Labor": {
                                        ...defaultDailyEntry["Profit After COGS & Labor"],
                                        ...newEntry["Profit After COGS & Labor"]
                                    },
                                    "Fixed Expenses": {
                                        ...defaultDailyEntry["Fixed Expenses"],
                                        ...newEntry["Fixed Expenses"]
                                    },
                                    "Net Profit": {
                                        ...defaultDailyEntry["Net Profit"],
                                        ...newEntry["Net Profit"]
                                    }
                                });
                            }
                        }
                    });
                }

                const response = await apiPost('/restaurant/dashboard/', mergedData);
                
                // Invalidate cache after successful save to ensure fresh data is fetched
                set({ 
                    loading: false, 
                    dashboardData: null, 
                    lastFetchedDate: null 
                });
                
                return response.data;
            } catch (error) {
                // Avoid setting Axios's generic "Request failed with status code …" in store.
                const apiMessage =
                    error?.response?.data?.message ||
                    error?.response?.data?.error ||
                    (typeof error?.response?.data?.detail === 'string'
                      ? error.response.data.detail
                      : null) ||
                    (Array.isArray(error?.response?.data?.detail)
                      ? error.response.data.detail.map((d) => d.msg || d).join(', ')
                      : null) ||
                    error?.message ||
                    'Failed to save dashboard data';
                const enrichedError = new Error(apiMessage);
                enrichedError.response = error?.response;
                set({ error: apiMessage, loading: false });
                throw enrichedError;
            }
        },

        // Get restaurant ID
        getRestaurantId: () => {
            const { restaurantId } = get();
            return restaurantId;
        },

        // Fetch restaurant ID from localStorage or store
        fetchRestaurantId: async () => {
            try {
                const state = get();

                // Franchisee view: never replace with HQ onboarding restaurant.
                if (isFranchiseReadOnlyView()) {
                    const franchiseeId = ensureFranchiseRestaurantIdPersisted();
                    if (franchiseeId) {
                        if (String(state.restaurantId || '') !== String(franchiseeId)) {
                            set({ restaurantId: String(franchiseeId) });
                        }
                        return String(franchiseeId);
                    }
                }

                if (typeof state.getRestaurantOnboarding === 'function') {
                    const cached = state.restaurantOnboardingData?.restaurants;
                    const ownedCached = Array.isArray(cached)
                      ? cached.find((r) => r.is_primary_owner === true) || cached[0]
                      : null;
                    if (ownedCached?.restaurant_id && !isFranchiseReadOnlyView()) {
                        const id = String(ownedCached.restaurant_id);
                        if (String(state.restaurantId || '') !== id) {
                            set({ restaurantId: id });
                        }
                        localStorage.setItem('restaurant_id', id);
                        return id;
                    }

                    const result = await state.getRestaurantOnboarding(false);
                    const restaurants = result?.data?.restaurants || [];
                    const owned = restaurants.find((r) => r.is_primary_owner === true) || restaurants[0];
                    if (owned?.restaurant_id && !isFranchiseReadOnlyView()) {
                        const id = String(owned.restaurant_id);
                        set({ restaurantId: id });
                        localStorage.setItem('restaurant_id', id);
                        return id;
                    }
                }

                const localRestaurantId = localStorage.getItem('restaurant_id');
                if (localRestaurantId) {
                    if (String(state.restaurantId || '') !== String(localRestaurantId)) {
                        set({ restaurantId: localRestaurantId });
                    }
                    return localRestaurantId;
                }

                if (state.restaurantId) {
                    return state.restaurantId;
                }
                
                if (state.completeOnboardingData?.restaurant_id) {
                    const onboardingRestaurantId = state.completeOnboardingData.restaurant_id;
                    set({ restaurantId: onboardingRestaurantId });
                    localStorage.setItem('restaurant_id', onboardingRestaurantId.toString());
                    return onboardingRestaurantId;
                }
                
                return null;
            } catch (error) {
                console.error('❌ Error in fetchRestaurantId:', error);
                return null;
            }
        },

        // Set restaurant ID
        setRestaurantId: (id) => set({ restaurantId: id }),
        
        // Manually set restaurant ID and save to localStorage
        setRestaurantIdAndPersist: (id) => {
            if (id) {
                
                set({ restaurantId: id });
                localStorage.setItem('restaurant_id', id.toString());
                
            }
        },
        
        // Debug function to check restaurant ID status
        debugRestaurantId: () => {
            const state = get();
            const storeRestaurantId = state.restaurantId;
            const localRestaurantId = localStorage.getItem('restaurant_id');
            
            
            
            // Check onboarding slice if available
            try {
                if (state.completeOnboardingData?.restaurant_id) {
                    
                }
            } catch (error) {
                
            }
            
            return {
                storeRestaurantId,
                localRestaurantId,
                hasStoreId: !!storeRestaurantId,
                hasLocalId: !!localRestaurantId,
                onboardingRestaurantId: state.completeOnboardingData?.restaurant_id
            };
        },
        
        // Reset dashboard state (for logout)
        resetDashboard: () => {
            set(() => ({
                dashboardData: null,
                goalsData: null,
                loading: false,
                error: null,
                restaurantId: null,
                lastFetchedDate: null,
                selectedDate: null,
                selectedYear: null,
                selectedMonth: null,
                selectedWeek: null,
                availableWeeks: []
            }));
        },
        
        // Clear all dashboard state (for logout)
        clearDashboard: () => {
            set(() => ({
                dashboardData: null,
                goalsData: null,
                loading: false,
                error: null,
                restaurantId: null,
                lastFetchedDate: null,
                selectedDate: null,
                selectedYear: null,
                selectedMonth: null,
                selectedWeek: null,
                availableWeeks: []
            }));
        }
    }
}

export default createDashboardSlice;
