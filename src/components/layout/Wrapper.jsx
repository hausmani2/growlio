import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button, Layout, Modal } from 'antd';
import Sidebar from './Sidebar';
import { ArrowUpOutlined, HomeOutlined, InfoCircleOutlined, QuestionCircleOutlined, SettingOutlined, UserOutlined, FileTextOutlined, BellOutlined, MessageOutlined, ShopOutlined, TruckOutlined, DollarOutlined, StarOutlined, ShoppingOutlined, BookOutlined, BankOutlined } from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import Header from './Header';
import useStore from '../../store/store';
import { FaChartLine, FaPeopleCarry, FaStore, FaDollarSign, FaUsers } from 'react-icons/fa';
import { MdOutlineFoodBank } from 'react-icons/md';
import { SiActualbudget, SiExpensify } from 'react-icons/si';
import ImpersonationBanner from '../superadmin/components/ImpersonationBanner';
import { isImpersonating } from '../../utils/tokenManager';
import GuidanceOverlay from '../guidance/GuidanceOverlay';
import useOnboardingStatus from '../../hooks/useOnboardingStatus';
const { Content } = Layout;
import lioIcon from "../../assets/lio.png";
import { getIncompleteSetupItems, getNextIncompleteSetupRoute, navigateToBudgetOrConnectPos, isOnboardingComplete, getConnectPosRoute, getFirstRestaurant } from '../../utils/onboardingUtils';
import useRestaurantRole from '../../hooks/useRestaurantRole';
import { isFranchiseReadOnlyView } from '../../utils/franchiseContext';
import { canManageOrganization, getActivePlan } from '../../utils/organizationAccess';

/**
 * Wrapper component
 * @param {boolean} showSidebar - Whether to show the sidebar
 * @param {React.ReactNode} children - Main content
 */
const Wrapper = ({ showSidebar = false, children, className }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSimulationMode, setIsSimulationMode] = useState(false);
  const [franchiseReadonly, setFranchiseReadonly] = useState(() => isFranchiseReadOnlyView());
  const { canManageLocations, canAccessSimulator, canAccessReportCard, isOwner } = useRestaurantRole();
  const restaurantId = useStore((state) => state.restaurantId);
  const selectedLocationId = useStore((state) => state.selectedLocationId);
  const unseenFindingsCount = useStore((state) => {
    const rid = restaurantId || localStorage.getItem('restaurant_id') || '';
    const lid = selectedLocationId || localStorage.getItem('selected_location_id') || '';
    const scopeKey = `${rid}:${lid}`;
    if (state.unseenFindingsScopeKey !== scopeKey) return 0;
    return state.unseenFindingsCount || 0;
  });

  const user = useStore((state) => state.user);
  const isAdmin = (user?.role || '').toUpperCase() === 'ADMIN' || user?.is_staff;
  const isSuperAdmin = user?.is_superuser;
  const impersonating = isImpersonating();
    // Get simulation status from store (use cached data)
    const restaurantSimulationData = useStore((state) => state.restaurantSimulationData);
    const simulationOnboardingStatus = useStore((state) => state.simulationOnboardingStatus);
    const restaurantOnboardingData = useStore((state) => state.restaurantOnboardingData);
    const getRestaurantSimulation = useStore((state) => state.getRestaurantSimulation);
    const getSimulationOnboardingStatus = useStore((state) => state.getSimulationOnboardingStatus);

  // Subscription / plan gating (POS integration)
  const subscriptionDetails = useStore((state) => state.subscriptionDetails);
  const subscriptionDetailsLoading = useStore((state) => state.subscriptionDetailsLoading);
  const fetchCurrentSubscriptionDetails = useStore((state) => state.fetchCurrentSubscriptionDetails);
  const currentPackage = useStore((state) => state.currentPackage);
  const hasFetchedSubscriptionRef = useRef(false);
  const lastSubscriptionRestaurantIdRef = useRef(null);
  const restaurantIdForPlan = localStorage.getItem('restaurant_id');
  const refreshCurrentPage = useStore((state) => state.refreshCurrentPage);
  const checkLocationOnboarding = useStore((state) => state.checkLocationOnboarding);
  const lastRefreshLocationIdRef = useRef(null);

  const isOnSimulationRoute =
    location.pathname.startsWith('/simulation') ||
    location.pathname.startsWith('/onboarding/simulation');

  // Keep Settings hidden while viewing a franchisee (read-only network access).
  useEffect(() => {
    const syncFranchiseView = () => setFranchiseReadonly(isFranchiseReadOnlyView());
    syncFranchiseView();
    window.addEventListener('franchise-view-changed', syncFranchiseView);
    return () => window.removeEventListener('franchise-view-changed', syncFranchiseView);
  }, []);

  // Settings is franchisor HQ — bounce away if opened during franchisee view.
  useEffect(() => {
    if (!franchiseReadonly) return;
    if (location.pathname.startsWith('/dashboard/profile')) {
      navigate('/dashboard/report-card', { replace: true });
    }
  }, [franchiseReadonly, location.pathname, navigate]);

  // Refetch the active page when the user switches location (not on every /dashboard mount).
  useEffect(() => {
    if (!showSidebar || isOnSimulationRoute || !selectedLocationId) return;

    const locationChanged =
      lastRefreshLocationIdRef.current !== null &&
      lastRefreshLocationIdRef.current !== selectedLocationId;
    lastRefreshLocationIdRef.current = selectedLocationId;

    // Close Out Your Days loads its own data on mount — avoid a duplicate fetch on first paint.
    if (location.pathname === '/dashboard' && !locationChanged) {
      return;
    }

    const timer = window.setTimeout(() => {
      refreshCurrentPage(location.pathname);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [showSidebar, location.pathname, selectedLocationId, refreshCurrentPage, isOnSimulationRoute]);

  // New location or header switch: run same onboarding flow as new user signup.
  useEffect(() => {
    if (!showSidebar || isOnSimulationRoute) return;
    if (typeof checkLocationOnboarding !== 'function') return;

    const onLocationChanged = async (event) => {
      const locationId = event?.detail?.locationId;
      if (!locationId) return;

      const result = await checkLocationOnboarding(locationId, location.pathname);
      if (result?.isComplete || !result?.shouldRedirect || !result?.nextRoute) return;

      if (!result.shouldShowModal) {
        navigate(result.nextRoute, { replace: true });
        return;
      }

      Modal.info({
        title: 'Finish setup for this location',
        content: 'This location still needs setup before you can use the dashboard.',
        okText: 'Continue setup',
        onOk: () => navigate(result.nextRoute, { replace: true }),
      });
    };

    window.addEventListener('growlio:location-changed', onLocationChanged);
    return () => {
      window.removeEventListener('growlio:location-changed', onLocationChanged);
    };
  }, [
    showSidebar,
    isOnSimulationRoute,
    location.pathname,
    checkLocationOnboarding,
    navigate,
  ]);

  useEffect(() => {
    if (!showSidebar || !restaurantIdForPlan) return;

    // If restaurant changes, re-fetch subscription/current for correct gating.
    if (lastSubscriptionRestaurantIdRef.current !== restaurantIdForPlan) {
      hasFetchedSubscriptionRef.current = false;
      lastSubscriptionRestaurantIdRef.current = restaurantIdForPlan;
    }

    if (hasFetchedSubscriptionRef.current) return;
    hasFetchedSubscriptionRef.current = true;
    fetchCurrentSubscriptionDetails?.(false);
  }, [showSidebar, fetchCurrentSubscriptionDetails, restaurantIdForPlan]);

  const posEnabled = useMemo(() => {
    const getPlanName = (pkg) => String(
      pkg?.key ||
      pkg?.name ||
      pkg?.display_name ||
      pkg?.package_name ||
      ''
    ).trim().toLowerCase();

    const pkg = subscriptionDetails?.package || currentPackage || null;
    const planName = getPlanName(pkg);

    if (planName) return planName !== 'lite';
    if (subscriptionDetailsLoading) return false;

    return true;
  }, [subscriptionDetails, currentPackage, subscriptionDetailsLoading]);

  const checkSquareStatus = useStore((state) => state.checkSquareStatus);
  const squareStatus = useStore((state) => state.squareStatus);
  const squareConnectionData = useStore((state) => state.squareConnectionData);
  const checkToastStatus = useStore((state) => state.checkToastStatus);
  const toastStatus = useStore((state) => state.toastStatus);
  const toastConnectionData = useStore((state) => state.toastConnectionData);
  const checkGeniusStatus = useStore((state) => state.checkGeniusStatus);
  const geniusStatus = useStore((state) => state.geniusStatus);
  const geniusConnectionData = useStore((state) => state.geniusConnectionData);
  const lastPosStatusKeyRef = useRef(null);
  const selectedRestaurantId = restaurantId || localStorage.getItem('restaurant_id');

  useEffect(() => {
    if (!showSidebar || !posEnabled) return;
    if (!selectedRestaurantId) return;

    // Avoid duplicate calls for the same selected restaurant.
    if (lastPosStatusKeyRef.current === selectedRestaurantId) return;
    lastPosStatusKeyRef.current = selectedRestaurantId;

    checkSquareStatus(selectedRestaurantId);
    checkToastStatus?.(selectedRestaurantId);
    checkGeniusStatus?.(selectedRestaurantId);
  }, [
    showSidebar,
    posEnabled,
    selectedRestaurantId,
    checkSquareStatus,
    checkToastStatus,
    checkGeniusStatus,
  ]);

  const isSquareConnected = useMemo(() => {
    if (squareStatus === 'connected') return true;
    return squareConnectionData?.connected === true;
  }, [squareStatus, squareConnectionData]);

  const isToastConnected = useMemo(() => {
    if (toastStatus === 'connected') return true;
    return Boolean(toastConnectionData?.connected);
  }, [toastStatus, toastConnectionData]);

  const isGeniusConnected = useMemo(() => {
    if (geniusStatus === 'connected') return true;
    return Boolean(geniusConnectionData?.connected);
  }, [geniusStatus, geniusConnectionData]);
  
  // Get onboarding status for Training menu gating and user mode determination
  const { 
    canAccessTraining, 
    isRegularUser, 
    isSimulationUser,
    hasRegularRestaurants,
    hasSimulationRestaurants,
    hasCompletedRegularOnboarding
  } = useOnboardingStatus();

  const handleSimulationDashboardClick = async () => {
    // Always refresh first so we don't navigate based on stale cached onboarding data.
    try {
      await refreshOnboardingStatus();
    } catch (_) {
      // Non-blocking: proceed with cached state if refresh fails.
    }

    const latestRestaurantOnboardingData = useStore.getState().restaurantOnboardingData;
    const latestSimulationOnboardingStatus = useStore.getState().simulationOnboardingStatus;
    const latestRestaurantSimulationData = useStore.getState().restaurantSimulationData;
    const latestHasSimulationRestaurants =
      Array.isArray(latestSimulationOnboardingStatus?.restaurants) &&
      latestSimulationOnboardingStatus.restaurants.length > 0;
    const latestHasSimulationAccess =
      latestHasSimulationRestaurants ||
      latestRestaurantSimulationData?.restaurant_simulation === true ||
      !!localStorage.getItem('simulation_restaurant_id');

    // If regular onboarding isn't complete, don't "dead click".
    // Show a professional choice: complete setup OR continue to Simulation onboarding now.
    if (isRegularUser && !hasCompletedRegularOnboarding) {
      const incompleteItems = getIncompleteSetupItems(latestRestaurantOnboardingData);
      const nextRoute =
        incompleteItems.find((i) => !!i?.route)?.route ||
        getNextIncompleteSetupRoute(latestRestaurantOnboardingData);

      Modal.confirm({
        title: 'Complete onboarding to continue',
        content: (
          <div>
            <div className="mb-3">
              Please complete the setup before proceeding with the simulation.
            </div>
            {incompleteItems.length > 0 && (
              <div className="mb-3">
                <div className="font-medium mb-2">Steps remaining:</div>
                <ul className="list-disc list-inside space-y-1">
                  {incompleteItems.slice(0, 6).map((item) => (
                    <li key={item.key || item.label}>
                      {item.route ? (
                        <button
                          type="button"
                          className="text-blue-600 hover:underline"
                          onClick={() => {
                            Modal.destroyAll();
                            navigate(item.route, { replace: false });
                          }}
                        >
                          {item.label}
                        </button>
                      ) : (
                        item.label
                      )}
                    </li>
                  ))}
                  {incompleteItems.length > 6 && (
                    <li>…and {incompleteItems.length - 6} more</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        ),
        okText: 'Continue setup',
        onOk: async () => {
          await Promise.resolve();
          navigate(nextRoute, { replace: false });
        },
     
      });

      return;
    }

    // Regular onboarding is complete (or user is not a regular user) — proceed to simulation.
    // Only go straight to the simulation dashboard when the user has simulation access.
    navigate(latestHasSimulationAccess ? '/simulation/dashboard' : '/onboarding/simulation', { replace: false });
  };
  
    // Check if user is in simulation mode - use onboarding status hook for decision
    // CRITICAL: According to requirements:
    // - If only regular restaurant exists → normal flow
    // - If only simulation restaurant exists → simulation-only UI
    // - If both exist → treat user as regular
    // - If neither exists → keep existing behavior (new user)
    useEffect(() => {
      const checkSimulationMode = async () => {
        try {
          // Superadmin (without impersonation) must always see superadmin navigation.
          if (isSuperAdmin && !impersonating) {
            setIsSimulationMode(false);
            sessionStorage.setItem('isSimulationMode', 'false');
            sessionStorage.setItem('simulationModeLastCheck', Date.now().toString());
            return;
          }

          // CRITICAL: Check current route first
          const isOnSimulationRoute = location.pathname.startsWith('/simulation') || location.pathname.startsWith('/onboarding/simulation');
          const isOnRegularRoute = location.pathname.startsWith('/dashboard') && !isOnSimulationRoute;
          
          // Use the decision logic from useOnboardingStatus hook
          // Requirements:
          // - If only regular restaurant exists → normal flow
          // - If only simulation restaurant exists → simulation-only UI
          // - If both exist → treat user as regular (default to regular UI)
          // - If neither exists → keep existing behavior (new user)
          
          let shouldShowSimulationMode = false;
          
          // CRITICAL: Decision logic per requirements
          // "If both exist → treat user as regular" - This means ALWAYS show regular sidebar when both exist
          // Even if on simulation route, if user has both, show regular sidebar
          
          // If user has BOTH regular and simulation restaurants → ALWAYS show regular mode
          // This is the key requirement: "If both exist → treat user as regular"
          if (hasRegularRestaurants && hasSimulationRestaurants) {
            shouldShowSimulationMode = false;
          }
          // If user is simulation-only (no regular restaurants)
          // Show simulation mode (they don't have regular restaurants to use)
          else if (isSimulationUser && !hasRegularRestaurants) {
            shouldShowSimulationMode = true;
          }
          // If user has only regular restaurants
          // Show regular mode
          else if (isRegularUser && !hasSimulationRestaurants) {
            shouldShowSimulationMode = false;
          }
          // Default: don't show simulation mode (treat as regular)
          else {
            shouldShowSimulationMode = false;
          }
          
          setIsSimulationMode(shouldShowSimulationMode);
          
          // Cache the result in sessionStorage for quick access
          sessionStorage.setItem('isSimulationMode', shouldShowSimulationMode.toString());
          sessionStorage.setItem('simulationModeLastCheck', Date.now().toString());
        } catch (error) {
          console.error('❌ [Wrapper] Error checking simulation mode:', error);
          // On error, default to false (regular user)
          setIsSimulationMode(false);
        }
      };

      checkSimulationMode();
    }, [isRegularUser, isSimulationUser, hasRegularRestaurants, hasSimulationRestaurants, location.pathname, isSuperAdmin, impersonating]);
  
    // Simulation Dashboard menu (only shown when in simulation mode)
    const simulationMenu = [
      {
        key: 'simulation-dashboard',
        icon: <FaChartLine />,
        label: 'Simulation Dashboard',
        onClick: () => navigate('/simulation/dashboard'),
      },
      {
        key: 'simulation-setup',
        icon: <UserOutlined />,
        label: 'Simulation Setup Process',
        children: [
          {
            key: 'simulation-basic-information',
            label: 'Basic Information',
            onClick: () => navigate('/simulation/basic-information'),
          },
          {
            key: 'simulation-sales-channels-operating-days',
            label: 'Sales Channels & Operating Days',
            onClick: () => navigate('/simulation/sales-channels-operating-days'),
          },
          {
            key: 'simulation-labor-information',
            label: 'Labor Information',
            onClick: () => navigate('/simulation/labor-information'),
          },
          {
            key: 'simulation-expenses',
            label: 'Expenses',
            onClick: () => navigate('/simulation/expenses'),
          },
        ],
      },
    ];
  

  const userMenus = [
    ...(canAccessReportCard ? [{
      key:'report-card',
      icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <text x="2" y="18" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="600" fill="#9ca3af">A</text>
      <text x="14" y="13" font-family="Inter, Arial, sans-serif" font-size="10" font-weight="600" fill="#9ca3af">+</text>
    </svg>
    ,
      label: 'Report Card',
      badgeCount: unseenFindingsCount,
      onClick: () => navigate('/dashboard/report-card'),
    }] : []),
    ...(!franchiseReadonly ? [{
      key: 'my-organization',
      icon: <BankOutlined />,
      label: 'My Organization',
      children: [
        {
          key: 'my-organization-overview',
          label: 'Overview',
          onClick: () => navigate('/dashboard/my-organization'),
        },
        ...(canManageOrganization(isOwner, getActivePlan(subscriptionDetails, currentPackage))
          ? [{
              key: 'my-organization-connected',
              label: 'Connected Locations',
              onClick: () => navigate('/dashboard/my-organization/connected-locations'),
            }]
          : []),
        {
          key: 'my-organization-shared',
          label: 'Shared Food Costing',
          onClick: () => navigate('/dashboard/my-organization/shared-food-costing'),
        },
      ],
    }] : []),
    {
      key: 'dashboard-summary',
      icon: <FaChartLine />,
      label: 'Dashboards',
      children: [
        {
          key: 'budget',
          icon: <SiActualbudget />,
          label: 'Budget',
          onClick: () => navigate('/dashboard/budget'),
        },
        {
          key: 'dashboard',
          icon: <HomeOutlined />,
          label: 'Close Out Your Day(s)',
          onClick: () => navigate('/dashboard'),
        },
        {
          key: 'profit-loss',
          icon: <ArrowUpOutlined />,
          label: 'Profit & Loss',
          onClick: () => navigate('/dashboard/profit-loss'),
        },
        {
          key: 'cashflow',
          icon: <FaDollarSign />,
          label: 'Cashflow',
          onClick: () => navigate('/dashboard/cashflow'),
        },
      ],
    },
    {
      key: 'food-costing',
      icon: <MdOutlineFoodBank />,
      label: 'Menu Intelligence',
      onClick: () => navigate('/dashboard/food-costing'),
    },
    {
      key: 'delivery-intelligence',
      icon: <TruckOutlined />,
      label: 'Delivery Intelligence',
      onClick: () => navigate('/dashboard/delivery-intelligence'),
    },
    ...(isRegularUser && canAccessSimulator
      ? [
          {
            key: 'your-simulator',
            icon: <FaChartLine />,
            label: 'Your Simulator',
            children: [
              {
                key: 'simulation-dashboard',
                label: 'Simulation Dashboard',
                onClick: handleSimulationDashboardClick,
              },
              {
                key: 'simulation-setup',
                label: 'Simulation Setup Process',
                children: [
                  {
                    key: 'simulation-basic-information',
                    label: 'Basic Information',
                    onClick: () =>
                      navigate(
                        hasSimulationRestaurants ||
                          restaurantSimulationData?.restaurant_simulation === true
                          ? '/simulation/basic-information'
                          : '/onboarding/simulation'
                      ),
                  },
                  {
                    key: 'simulation-sales-channels-operating-days',
                    label: 'Sales Channels & Operating Days',
                    onClick: () =>
                      navigate(
                        hasSimulationRestaurants ||
                          restaurantSimulationData?.restaurant_simulation === true
                          ? '/simulation/sales-channels-operating-days'
                          : '/onboarding/simulation'
                      ),
                  },
                  {
                    key: 'simulation-labor-information',
                    label: 'Labor Information',
                    onClick: () =>
                      navigate(
                        hasSimulationRestaurants ||
                          restaurantSimulationData?.restaurant_simulation === true
                          ? '/simulation/labor-information'
                          : '/onboarding/simulation'
                      ),
                  },
                  {
                    key: 'simulation-expenses',
                    label: 'Expenses',
                    onClick: () =>
                      navigate(
                        hasSimulationRestaurants ||
                          restaurantSimulationData?.restaurant_simulation === true
                          ? '/simulation/expenses'
                          : '/onboarding/simulation'
                      ),
                  },
                ],
              },
            ],
          },
        ]
      : []),
    ...(canManageLocations ? [{
      key: 'onboarding',
      icon: <UserOutlined />,
      label: 'Your Setup',
      children: [
        {
          key: 'basic-information',
          // icon: <InfoCircleOutlined />,
          label: 'Restaurant Details',
          onClick: () => navigate('/dashboard/basic-information'),
        },
        {
          key: 'expense',
          // icon: <SiExpensify  />,
          label: 'Operating Expenses',
          onClick: () => navigate('/dashboard/expense'),
        },
        // {
        //   key: 'sales-data',
        //   // icon: <DollarOutlined />,
        //   label: 'Sales Data',
        //   onClick: () => navigate('/dashboard/sales-data'),
        // },
       
       
        {
          key: 'sales-channels',
          // icon: <ShopOutlined />,
          label: 'Operating Information',
          onClick: () => navigate('/dashboard/sales-channels'),
        },
        {
          key: 'labor-information',
          // icon: <FaPeopleCarry/>,
          label: 'Labor Information',
          onClick: () => navigate('/dashboard/labor-information'),
        },
        {
          key: 'food-cost-details',
          // icon: <MdOutlineFoodBank  />,
          label: 'COGS',
          onClick: () => navigate('/dashboard/food-cost-details'),
        },
        {
          key: 'third-party-delivery',
          // icon: <TruckOutlined />,
          label: 'Third-Party Delivery Info',
          onClick: () => navigate('/dashboard/third-party-delivery'),
        },
        {
          key: 'connect-pos',
          label: 'Connect your POS',
          onClick: () => {
            navigate(
              getConnectPosRoute({
                from: 'budget',
                next: '/dashboard/budget',
              })
            );
          },
        },
        {
          key: 'go to your budget',
          label: 'Go to your budget',
          onClick: () =>
            navigateToBudgetOrConnectPos(navigate, {
              onboardingComplete: isOnboardingComplete(restaurantOnboardingData),
              restaurantData: restaurantOnboardingData,
            }),
        },
        {
          key: 'pos',
          icon: <ShoppingOutlined />,
          label: 'POS',
          onClick: () => navigate('/dashboard/pos-integrations'),
        },
        ...(posEnabled && isSquareConnected
          ? [
              {
                key: 'square',
                icon: <ShoppingOutlined />,
                label: 'Square',
                children: [
                  {
                    key: 'pos-payments',
                    label: 'Payments',
                    onClick: () => navigate('/dashboard/pos/payments'),
                  },
                  {
                    key: 'pos-timecards',
                    label: 'Timecards',
                    onClick: () => navigate('/dashboard/pos/timecards'),
                  },
                  {
                    key: 'pos-locations',
                    label: 'Locations',
                    onClick: () => navigate('/dashboard/pos/locations'),
                  },
                  {
                    key: 'pos-orders',
                    label: 'Orders',
                    onClick: () => navigate('/dashboard/pos/orders'),
                  },
                ],
              },
            ]
          : []),
        ...(posEnabled && isToastConnected
          ? [
              {
                key: 'toast',
                icon: <ShoppingOutlined />,
                label: 'Toast',
                children: [
                  {
                    key: 'toast-connection',
                    label: 'Connection',
                    onClick: () => navigate('/dashboard/toast'),
                  },
                  {
                    key: 'toast-timecards',
                    label: 'Timecards',
                    onClick: () => navigate('/dashboard/toast/timecards'),
                  },
                  {
                    key: 'toast-locations',
                    label: 'Locations',
                    onClick: () => navigate('/dashboard/toast/locations'),
                  },
                  {
                    key: 'toast-orders',
                    label: 'Orders',
                    onClick: () => navigate('/dashboard/toast/orders'),
                  },
                ],
              },
            ]
          : []),
        ...(posEnabled && isGeniusConnected
          ? [
              {
                key: 'genius',
                icon: <ShoppingOutlined />,
                label: 'Genius',
                children: [
                  {
                    key: 'genius-connection',
                    label: 'Connection',
                    onClick: () => navigate('/dashboard/genius'),
                  },
                  {
                    key: 'genius-timecards',
                    label: 'Timecards',
                    onClick: () => navigate('/dashboard/genius/timecards'),
                  },
                  {
                    key: 'genius-locations',
                    label: 'Locations',
                    onClick: () => navigate('/dashboard/genius/locations'),
                  },
                  {
                    key: 'genius-orders',
                    label: 'Orders',
                    onClick: () => navigate('/dashboard/genius/orders'),
                  },
                ],
              },
            ]
          : []),
      ],
    }] : []),
    {
      key: 'support',
      icon: <QuestionCircleOutlined />,
      label: 'Support',
      onClick: () => navigate('/dashboard/support'),
    },
    {
      key: 'training',
      icon: <BookOutlined />,
      label: 'Tutorials',
      onClick: () => navigate('/dashboard/training'),
    },
    {
      key: 'leo-ai',
      icon: <img src={lioIcon} alt="LIO AI" className="w-6 h-6" />,
      label: 'LIO AI',
      children: [
        {
          key: 'chat',
          icon: <MessageOutlined />,
          label: 'Your LIO Advisor',
          onClick: () => navigate('/dashboard/chat'),
        }
      ],
    },
  ];
  

  // Show Admin menu only when user is admin, not superadmin
  // const adminMenu = (isAdmin && !isSuperAdmin) ? [
  //   {
  //     key: 'admin',
  //     icon: <SettingOutlined />,
  //     label: 'Admin',
  //     children: [
  //     //   {
  //     //     key: 'admin-users',
  //     //     icon: <UserOutlined />,
  //     //     label: 'Users',
  //     //     onClick: () => navigate('/admin/users'),
  //     //   },
  //     //   {
  //     //     key: 'admin-tooltips',
  //     //     icon: <InfoCircleOutlined />,
  //     //     label: 'Tooltips',
  //     //     onClick: () => navigate('/admin/tooltips'),
  //     //   },
  //       
  //     ],
  //   },
  // ] : [];

  const superAdminMenu = (isSuperAdmin && !impersonating) ? [
    {
      key: 'superadmin',
      icon: <SettingOutlined />,
      label: 'SuperAdmin',
      children: [
        {
          key: 'superadmin-dashboard',
          icon: <FaChartLine />,
          label: 'Dashboard',
          onClick: () => navigate('/superadmin/dashboard'),
        },
        {
          key: 'superadmin-users',
          icon: <UserOutlined />,
          label: 'User Support',
          onClick: () => navigate('/superadmin/users'),
        },
        {
          key: 'superadmin-user-management',
          icon: <UserOutlined />,
          label: 'User Management',
          onClick: () => navigate('/superadmin/user-management'),
        },
        {
          key: 'superadmin-user-info',
          icon: <InfoCircleOutlined />,
          label: 'User Onboarding',
          onClick: () => navigate('/superadmin/user-info'),
        },
        {
          key: 'superadmin-tooltips',
          icon: <BellOutlined />,
          label: 'Tooltips',
          onClick: () => navigate('/superadmin/tooltips'),
        },
        {
          key: 'superadmin-pos-integrations',
          icon: <ShoppingOutlined />,
          label: 'POS Integrations',
          onClick: () => navigate('/superadmin/pos-integrations'),
        },
        {
          key: 'superadmin-guidance-popups',
          icon: <BellOutlined />,
          label: 'Guidance Popups',
          onClick: () => navigate('/superadmin/guidance-popups'),
        },
      ],
    },
    {
      key: 'leo-ai',
      icon: <FileTextOutlined />,
      label: 'Leo AI',
      children: [
        {
          key: 'superadmin-faq',
          icon: <FileTextOutlined />,
          label: 'FAQ',
          onClick: () => navigate('/superadmin/faq'),
        },
          {
          key: 'superadmin-chat',
          icon: <MessageOutlined />,
          label: 'Chat Assistant',
          onClick: () => navigate('/superadmin/superadmin-chat'),
        }
      ],
    },
  ] : [];

  const settingsMenu = [
    {
      key: 'profile',
      icon: <SettingOutlined />,
      label: 'Settings',
      onClick: () => navigate('/dashboard/profile'),
    },
  ];

  // Show user menus for non-superadmin users, or when superadmin is impersonating
  const showUserMenus = !isSuperAdmin || impersonating;
 // If in simulation mode, only show simulation dashboard menu (no settings)
  // This happens when:
  // 1. restaurant_simulation === true (user selected "I do not have a restaurant" - simulation mode)
  // 2. simulation_onboarding_complete === true (simulation onboarding is complete)
  const activeRestaurant = getFirstRestaurant(restaurantOnboardingData);
  const setupIncomplete = Boolean(activeRestaurant) && activeRestaurant.onboarding_complete !== true;
  const isLitePlan = useMemo(() => {
    const pkg = subscriptionDetails?.package || currentPackage || null;
    const planName = String(
      pkg?.key || pkg?.name || pkg?.display_name || pkg?.package_name || ''
    ).trim().toLowerCase();
    return planName === 'lite';
  }, [subscriptionDetails, currentPackage]);
  const [setupPromptOpen, setSetupPromptOpen] = useState(false);

  const applyMenuAccess = (item) => {
    // Keep Report Card, Your Setup, Support, Tutorials, and Settings open.
    // Lock only pages that need completed restaurant setup.
    const setupLockKeys = new Set([
      'budget',
      'dashboard',
      'profit-loss',
      'cashflow',
      'food-costing',
      'delivery-intelligence',
      'your-simulator',
      'simulation-dashboard',
      'simulation-setup',
      'simulation-basic-information',
      'simulation-sales-channels-operating-days',
      'simulation-labor-information',
      'simulation-expenses',
      'go to your budget',
      'pos',
      'square',
      'toast',
      'toast-connection',
      'toast-timecards',
      'toast-locations',
      'toast-orders',
      'genius',
      'genius-connection',
      'genius-timecards',
      'genius-locations',
      'genius-orders',
      'pos-payments',
      'pos-timecards',
      'pos-locations',
      'pos-orders',
    ]);
    const paidKeys = new Set(['food-costing', 'delivery-intelligence', 'your-simulator', 'leo-ai', 'chat']);
    const openSetupPrompt = () => setSetupPromptOpen(true);
    const lockTree = (node) => ({
      ...node,
      setupLocked: true,
      onClick: node.onClick || node.children?.length ? openSetupPrompt : node.onClick,
      children: node.children?.map(lockTree),
    });
    let next = {
      ...item,
      children: item.children?.map(applyMenuAccess),
    };
    if (isLitePlan && paidKeys.has(item.key)) {
      next.paidLocked = true;
      if (!setupIncomplete && item.onClick) {
        // Paid indicator only — keep navigation for upgrade flows already handled elsewhere.
        next.paidLocked = true;
      }
    }
    if (setupIncomplete && setupLockKeys.has(item.key)) {
      next = lockTree(next);
    }
    return next;
  };

  const visibleUserMenus = userMenus.map(applyMenuAccess);

  const menuItems = isSimulationMode
    ? [
        ...simulationMenu,
        // Settings menu is hidden in simulation mode
      ]
    : [
        ...(showUserMenus ? visibleUserMenus : []),
        // ...adminMenu,
        ...superAdminMenu,
        // Hide franchisor Settings while viewing a franchisee dashboard
        ...(franchiseReadonly ? [] : settingsMenu),
      ];

  const handleMenuClick = () => {
    setMobileMenuOpen(!mobileMenuOpen);
  };

  const handleMobileMenuToggle = (isOpen) => {
    setMobileMenuOpen(isOpen);
  };

  return (
    <div className="flex flex-col h-screen">
      <div className="flex-shrink-0">
        <Header onMenuClick={handleMenuClick} />
        <div className='border-t border-gray-200'></div>
      </div>
      <div className="flex-1 flex flex-row min-h-0">
        {showSidebar && (
          <div className="flex-shrink-0 h-full">
            <Sidebar 
              menuItems={menuItems} 
              mobileMenuOpen={mobileMenuOpen}
              onMobileMenuToggle={handleMobileMenuToggle}
            />
          </div>
        )}
        <div
          className="flex-1 min-h-0 overflow-auto bg-gray-100"
          data-app-scroll-container="true"
        >
          <Content className={`px-2 sm:px-4 py-2 sm:py-1  w-full ${className}`}>
            <ImpersonationBanner />
            {children}
             {/* Hide Growlio Assistant (GuidanceOverlay) in simulation mode */}
             {!isSimulationMode && <GuidanceOverlay />}
          </Content>
        </div>
      </div>
      <Modal
        title="Complete Your Restaurant Setup"
        open={setupPromptOpen}
        onCancel={() => setSetupPromptOpen(false)}
        footer={null}
        centered
      >
        <p className="text-gray-700 mb-4">
          Finish setting up your restaurant to unlock this feature and start managing profitability.
        </p>
        <p className="text-sm text-gray-500 mb-4">
          Your progress is saved. Free Report Card features do not require POS or a paid plan.
        </p>
        <Button
          type="primary"
          className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
          onClick={() => {
            setSetupPromptOpen(false);
            const nextRoute = getNextIncompleteSetupRoute(restaurantOnboardingData);
            navigate(nextRoute || '/onboarding');
          }}
        >
          Continue Setup
        </Button>
      </Modal>
    </div>
  );
};

export default Wrapper;
