import React, { useEffect, useState, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { message } from 'antd';
import useStore from './store/store';
import { GuidanceProvider } from './contexts/GuidanceContext';
import LoadingSpinner from './components/layout/LoadingSpinner';
import ScrollToTop from './components/common/ScrollToTop';
import GoogleAnalytics from './components/common/GoogleAnalytics';


import ProtectedRoutes from './routes/ProtectedRoutes';
import LoginPage from './components/authScreens/LoginPage';
import SuperAdminLoginPage from './components/authScreens/SuperAdminLoginPage';
import SignUpPage from './components/authScreens/SignUpPage';
import FranchiseInviteAccept from './components/franchise/FranchiseInviteAccept';
import Congratulations from './components/authScreens/auth/Congratulations';
import ForgotPassword from './components/authScreens/auth/ForgotPassword';
import VerifyEmail from './components/authScreens/auth/VerifyEmail';
import VerifyEmailNotice from './components/authScreens/auth/VerifyEmailNotice';
import SimulationOnboarding from './components/onBoarding/SimulationOnboarding';
import SimulationDashboard from './components/simulation/SimulationDashboard';
import SimulationRestaurantInfo from './components/simulation/SimulationRestaurantInfo';
import ResetPassword from './components/authScreens/auth/ResetPassword';
import SetPassword from './components/authScreens/auth/SetPassword';
import OnboardingWrapper from './components/onBoarding/OnboardingWrapper';
import OnboardingPlansPage from './components/onBoarding/OnboardingPlansPage';
import OnboardingConnectPosPage from './components/onBoarding/OnboardingConnectPosPage';
import RestaurantInfo from './components/mainSceens/restaurantsInformation/RestaurantInfo';
import CompleteSteps from './components/mainSceens/restaurantsInformation/CompleteSteps';
import Wrapper from './components/layout/Wrapper';
import Dashboard from './components/mainSceens/dashbaordComponents/Dashboard';
import Settings from './components/mainSceens/dashbaordComponents/Setting';

import RestaurantWrapper from './components/mainSceens/restaurantsInformation/steps/basicInformation/RestaurantWrapper';
import LaborInformationWrapper from './components/mainSceens/restaurantsInformation/steps/laborInformation/LaborInformationWrapper';
import FoodCostDetailsWrapper from './components/mainSceens/restaurantsInformation/steps/foodCostDetails/FoodCostWrapper';
import SalesChannelsWrapper from './components/mainSceens/restaurantsInformation/steps/salesChannels/SalesChannelsWrapper';
import ThirdPartyDeliveryWrapper from './components/mainSceens/restaurantsInformation/steps/thirdPartyDelivery/ThirdPartyDeliveryWrapper';
import ExpenseWrapper from './components/mainSceens/restaurantsInformation/steps/Expense/ExpenseWrapper';
import SalesDataWrapper from './components/mainSceens/restaurantsInformation/steps/salesData/SalesDataWrapper';
import SummaryDashboard from './components/mainSceens/summaryDashboard/SummaryDashboard';
import ProfitLossDashboard from './components/mainSceens/summaryDashboard/profitLossDashboard/ProfitLossDashboard';
import CashFlowDashboard from './components/mainSceens/summaryDashboard/profitLossDashboard/CashFlowDashboard';
import ProfileWrapper from './components/mainSceens/Profile/ProfileWrapper';
import UsersAdmin from './components/admin/UsersAdmin';
import TooltipsAdmin from './components/admin/TooltipsAdmin';
import GuidancePopupsAdmin from './components/admin/GuidancePopupsAdmin';
import SuperAdminDashboard from './components/superadmin/SuperAdminDashboard';
import SuperAdminUsers from './components/superadmin/SuperAdminUsers';
import SuperAdminTooltips from './components/superadmin/components/SuperAdminTooltips';
import SuperAdminUserManagement from './components/superadmin/components/SuperAdminUserManagement';
import SuperAdminUserInfo from './components/superadmin/components/SuperAdminUserInfo';
import SupportPage from './components/mainSceens/support/SupportPage';
import Training from './components/mainSceens/traning/Traning';
import PlansWrapper from './components/mainSceens/plans/PlansWrapper';
import SubscriptionSuccess from './components/mainSceens/plans/SubscriptionSuccess';
import SubscriptionCancel from './components/mainSceens/plans/SubscriptionCancel';
import FaqWrapper from './components/mainSceens/faq/FaqWrapper';
import ChatWidget from './components/chatbot/ChatWidget';
import ChatPage from './components/mainSceens/chat/ChatPage';
import { ProfitabilityScore, ProfitabilityWizard } from './components/profitability';
import ReportCardPage from './components/reportCard/ReportCardPage';
import { SquareIntegration, SquareCallbackHandler } from './components/square';
import PosOrders from './components/mainSceens/posDetails/PosOrders';
import PosLocations from './components/mainSceens/posDetails/PosLocations';
import PosPayments from './components/mainSceens/posDetails/PosPayments';
import PosTimecards from './components/mainSceens/posDetails/PosTimecards';
import PosIntegrationsPage from './components/mainSceens/posIntegrations/PosIntegrationsPage';
import ToastConnectWizard from './components/pos/ToastConnectWizard';
import GeniusConnectWizard from './components/pos/GeniusConnectWizard';
import SquarePosDataGuard from './components/pos/SquarePosDataGuard';
import GeniusPosDataGuard from './components/pos/GeniusPosDataGuard';
import GeniusOrders from './components/mainSceens/posDetails/GeniusOrders';
import GeniusLocations from './components/mainSceens/posDetails/GeniusLocations';
import GeniusTimecards from './components/mainSceens/posDetails/GeniusTimecards';
import ToastPosDataGuard from './components/pos/ToastPosDataGuard';
import ToastOrders from './components/mainSceens/posDetails/ToastOrders';
import ToastLocations from './components/mainSceens/posDetails/ToastLocations';
import ToastTimecards from './components/mainSceens/posDetails/ToastTimecards';
import SuperAdminPosIntegrations from './components/superadmin/components/SuperAdminPosIntegrations';
import FoodCostingPage from './components/mainSceens/foodCosting/FoodCostingPage';
import DeliveryIntelligencePage from './components/mainSceens/foodCosting/DeliveryIntelligencePage';
import MyOrganizationOverview from './components/mainSceens/organization/MyOrganizationOverview';
import ConnectedLocationsPage from './components/mainSceens/organization/ConnectedLocationsPage';
import SharedFoodCostingPage from './components/mainSceens/organization/SharedFoodCostingPage';
import FloatingYouTubePlayer from './components/common/FloatingYouTubePlayer';
import TermsOfService from './components/legal/TermsOfService';
import PrivacyPolicy from './components/legal/PrivacyPolicy';
import DataProcessingAgreement from './components/legal/DataProcessingAgreement';
import { getRoleLandingRoute } from './utils/rolePermissions';

// Smart redirect component that checks simulation status and restaurant onboarding
const RootRedirect = () => {
  const navigate = useNavigate();
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const user = useStore((state) => state.user);
  const getRestaurantSimulation = useStore((state) => state.getRestaurantSimulation);
  const getSimulationOnboardingStatus = useStore((state) => state.getSimulationOnboardingStatus);
  const getRestaurantOnboarding = useStore((state) => state.getRestaurantOnboarding);
  const [isChecking, setIsChecking] = useState(true);
  
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true });
      return;
    }
    
    const checkAndRedirect = async () => {
      try {
        // CRITICAL: Check BOTH APIs to determine user status
        // 1. Check restaurant simulation status
        const simulationResult = await getRestaurantSimulation();
        const isSimulator = simulationResult?.success && simulationResult?.data?.restaurant_simulation === true;
        
        // 2. Check simulation onboarding status (regardless of isSimulator flag)
        const simulationOnboardingResult = await getSimulationOnboardingStatus();
        const simulationRestaurants = simulationOnboardingResult?.success && simulationOnboardingResult?.data?.restaurants 
          ? simulationOnboardingResult.data.restaurants 
          : [];
        const hasSimulationRestaurant = simulationRestaurants.length > 0;
        
        // 3. Check regular restaurant onboarding status
        const restaurantResult = await getRestaurantOnboarding();
        const regularRestaurants = restaurantResult?.success && restaurantResult?.data?.restaurants 
          ? restaurantResult.data.restaurants 
          : [];
        const hasRegularRestaurant = regularRestaurants.length > 0;
        
        // CRITICAL: If BOTH don't have restaurants, redirect to congratulations (new user)
        if (!hasSimulationRestaurant && !hasRegularRestaurant) {
          navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
          return;
        }
        
        // CRITICAL: If both APIs have restaurants, navigate to dashboard/report-card (treat as regular user)
        if (hasRegularRestaurant && hasSimulationRestaurant) {
          // Find restaurant with completed onboarding
          const completeRestaurant = regularRestaurants.find(
            (r) => r.onboarding_complete === true
          );
          
          if (completeRestaurant) {
            // Restaurant onboarding is complete, redirect to dashboard
            const restaurantId = completeRestaurant.restaurant_id;
            localStorage.setItem('restaurant_id', restaurantId.toString());
            navigate(getRoleLandingRoute(user?.restaurant_role), { replace: true });
            return;
          }
          
          // User has restaurant but onboarding not complete
          navigate('/onboarding/score', { replace: true });
          return;
        }
        
        // If user has ONLY simulation restaurant (no regular restaurant)
        // Prefer regular app landing on login (report card) instead of simulation dashboard.
        if (hasSimulationRestaurant && !hasRegularRestaurant) {
          // If simulation onboarding isn't complete yet, keep them in simulation onboarding.
          const completeSimulationRestaurant = simulationRestaurants.find(
            (r) => r.simulation_restaurant_name !== null && r.simulation_onboarding_complete === true
          );

          if (!completeSimulationRestaurant) {
            navigate('/onboarding/simulation', { replace: true });
            return;
          }

          // Simulation onboarding complete: land on report card (requested behavior).
          localStorage.setItem('simulation_restaurant_id', completeSimulationRestaurant.simulation_restaurant_id.toString());
          navigate(getRoleLandingRoute(user?.restaurant_role), { replace: true });
          return;
        }
        
        // If user has ONLY regular restaurant (no simulation restaurant), handle regular flow
        if (hasRegularRestaurant && !hasSimulationRestaurant) {
          // Find restaurant with completed onboarding
          const completeRestaurant = regularRestaurants.find(
            (r) => r.onboarding_complete === true
          );
          
          if (completeRestaurant) {
            // Restaurant onboarding is complete, redirect to dashboard
            const restaurantId = completeRestaurant.restaurant_id;
            localStorage.setItem('restaurant_id', restaurantId.toString());
            navigate(getRoleLandingRoute(user?.restaurant_role), { replace: true });
            return;
          }
          
          // User has restaurant but onboarding not complete
          navigate('/onboarding/score', { replace: true });
          return;
        }
        
        // Fallback: redirect to congratulations
        navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
      } catch (error) {
        console.error('Error checking status:', error);
        // On error, default to congratulations
        navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
      } finally {
        setIsChecking(false);
      }
    };
    
    checkAndRedirect();
  }, [isAuthenticated, getRestaurantSimulation, getSimulationOnboardingStatus, getRestaurantOnboarding, navigate]);
  
  if (isChecking) {
    return <LoadingSpinner message="Checking your setup..." />;
  }
  
  return null;
};

function App() {
  const initializeAuth = useStore((state) => state.initializeAuth);
  const syncAuthFromStorage = useStore((state) => state.syncAuthFromStorage);
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const token = useStore((state) => state.token);
  const fetchCurrentSubscriptionDetails = useStore((state) => state.fetchCurrentSubscriptionDetails);
  const hasBootRefreshedSubscriptionRef = useRef(false);

  // Configure Ant Design message
  useEffect(() => {
    message.config({
      top: 100,
      duration: 3,
      maxCount: 3,
      rtl: false,
    });
  }, []);
  
  // Initialize auth on mount
  useEffect(() => {
    try {
      initializeAuth();
    } catch (error) {
      console.error('❌ App - Auth initialization failed:', error);
    }
  }, [initializeAuth]);

  // Professional app behavior: refresh subscription/current once on hard reload
  // so plan-gated UI (Square POS, Export, etc.) is accurate immediately.
  useEffect(() => {
    if (!isAuthenticated || !token) {
      hasBootRefreshedSubscriptionRef.current = false;
      return;
    }
    if (hasBootRefreshedSubscriptionRef.current) return;
    hasBootRefreshedSubscriptionRef.current = true;

    // Only refresh if a restaurant is selected (subscription/current is restaurant-scoped)
    const restaurantId = localStorage.getItem('restaurant_id');
    if (!restaurantId) return;

    fetchCurrentSubscriptionDetails?.(true);
  }, [isAuthenticated, token, fetchCurrentSubscriptionDetails]);
  
  // Listen for storage events to sync auth state across tabs
  useEffect(() => {
    const handleStorageChange = (e) => {
      // Only sync when token or user changes in localStorage
      if (e.key === 'token' || e.key === 'user') {
        try {
          syncAuthFromStorage();
        } catch (error) {
          console.error('❌ App - Auth sync failed:', error);
        }
      }
    };
    
    // Listen to storage events (fires when localStorage changes in other tabs)
    window.addEventListener('storage', handleStorageChange);
    
    // Also listen to custom events for same-tab updates (localStorage events don't fire in same tab)
    const handleCustomStorageChange = () => {
      try {
        syncAuthFromStorage();
      } catch (error) {
        console.error('❌ App - Auth sync failed:', error);
      }
    };
    
    window.addEventListener('auth-storage-change', handleCustomStorageChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('auth-storage-change', handleCustomStorageChange);
    };
  }, [syncAuthFromStorage]);


  return (
    <Router>
      <GoogleAnalytics />
      <ScrollToTop />
      <GuidanceProvider>
        <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/login" element={<SuperAdminLoginPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/franchise/invite/:token" element={<FranchiseInviteAccept />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/set-password" element={<SetPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmailNotice />} />
        <Route path="/authentication/verify-email/:token/" element={<VerifyEmail />} />
        <Route path="/congratulations" element={<Congratulations />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/dpa" element={<DataProcessingAgreement />} />
        
        {/* Square OAuth Callback - Public route for OAuth redirect */}
        <Route path="/square/callback" element={<SquareCallbackHandler />} />
    


        {/* Protected Routes */}
        <Route element={<ProtectedRoutes />}>
         <Route path="/" element={<RootRedirect />} />
          <Route path="/onboarding" element={<OnboardingWrapper />} />
          <Route path="/onboarding/setup" element={<OnboardingWrapper />} />
          <Route path="/onboarding/plans" element={<OnboardingPlansPage />} />
          <Route path="/onboarding/connect-pos" element={<Wrapper showSidebar={true} children={<OnboardingConnectPosPage />} />} />
          <Route path="/onboarding/simulation" element={<SimulationOnboarding />} />
          <Route path="/simulation/dashboard" element={<Wrapper showSidebar={true} children={<SimulationDashboard />} />} />
          <Route path="/simulation/basic-information" element={<Wrapper showSidebar={true} children={<SimulationRestaurantInfo />} />} />
          <Route path="/simulation/sales-channels-operating-days" element={<Wrapper showSidebar={true} children={<SimulationRestaurantInfo />} />} />
          <Route path="/simulation/labor-information" element={<Wrapper showSidebar={true} children={<SimulationRestaurantInfo />} />} />
          <Route path="/simulation/expenses" element={<Wrapper showSidebar={true} children={<SimulationRestaurantInfo />} />} />
          <Route path="/onboarding/score" element={<ProfitabilityScore />} />
          <Route path="/onboarding/profitability" element={<ProfitabilityWizard />} />
          <Route path="/onboarding/basic-information" element={<RestaurantInfo />} />
          <Route path="/onboarding/labor-information" element={<RestaurantInfo />} />
          <Route path="/onboarding/food-cost-details" element={<RestaurantInfo />} />
          <Route path="/onboarding/sales-channels" element={<RestaurantInfo />} />
          <Route path="/onboarding/expense" element={<RestaurantInfo />} />
          <Route path="/onboarding/complete" element={<CompleteSteps />} />
          <Route path="/complete-steps" element={<CompleteSteps />} />
          <Route path="/dashboard/budget" element={<Wrapper showSidebar={true} children={<SummaryDashboard />} />} />
          <Route path="/dashboard/profit-loss" element={<Wrapper showSidebar={true} children={<ProfitLossDashboard />} />} />
          <Route path="/dashboard/cashflow" element={<Wrapper showSidebar={true} children={<CashFlowDashboard />} />} />
          <Route path="/dashboard" element={<Wrapper showSidebar={true} children={<Dashboard />} />} />
          <Route path="/dashboard/basic-information" element={<Wrapper showSidebar={true} children={<RestaurantWrapper />} />} />
          <Route path="/dashboard/labor-information" element={<Wrapper showSidebar={true} children={<LaborInformationWrapper />} />} />
          <Route path="/dashboard/food-cost-details" element={<Wrapper showSidebar={true} children={<FoodCostDetailsWrapper />} />} />
          <Route path="/dashboard/sales-channels" element={<Wrapper showSidebar={true} children={<SalesChannelsWrapper />} />} />
          <Route path="/dashboard/third-party-delivery" element={<Wrapper showSidebar={true} children={<ThirdPartyDeliveryWrapper />} />} />
          {/* <Route path="/dashboard/sales-data" element={<Wrapper showSidebar={true} children={<SalesDataWrapper />} />} /> */}
          <Route path="/dashboard/expense" element={<Wrapper showSidebar={true} children={<ExpenseWrapper />} />} />
          <Route path="/dashboard/profile" element={<Wrapper showSidebar={true} children={<ProfileWrapper />} />} />
          <Route path="/dashboard/support" element={<Wrapper showSidebar={true} children={<SupportPage />} />} />
          <Route path="/dashboard/training" element={<Wrapper showSidebar={true} children={<Training />} />} />
          <Route path="/dashboard/pricing" element={<Wrapper showSidebar={true} children={<PlansWrapper />} />} />
          <Route path="/subscription/success" element={<SubscriptionSuccess />} />
          <Route path="/subscription/cancel" element={<SubscriptionCancel />} />
          <Route path="/dashboard/faq" element={<Wrapper showSidebar={true} children={<FaqWrapper />} />} />
          <Route path="/dashboard/chat" element={<Wrapper showSidebar={true} children={<ChatPage />} className="!p-0 !h-full relative" />} />
          <Route path="/dashboard/square" element={<Wrapper showSidebar={true} children={<SquareIntegration />} />} />
          <Route path="/dashboard/toast" element={<Wrapper showSidebar={true} children={<ToastConnectWizard />} />} />
          <Route path="/dashboard/toast/orders" element={<Wrapper showSidebar={true} children={<ToastPosDataGuard><ToastOrders /></ToastPosDataGuard>} />} />
          <Route path="/dashboard/toast/locations" element={<Wrapper showSidebar={true} children={<ToastPosDataGuard><ToastLocations /></ToastPosDataGuard>} />} />
          <Route path="/dashboard/toast/timecards" element={<Wrapper showSidebar={true} children={<ToastPosDataGuard><ToastTimecards /></ToastPosDataGuard>} />} />
          <Route path="/dashboard/genius" element={<Wrapper showSidebar={true} children={<GeniusConnectWizard />} />} />
          <Route path="/dashboard/genius/orders" element={<Wrapper showSidebar={true} children={<GeniusPosDataGuard><GeniusOrders /></GeniusPosDataGuard>} />} />
          <Route path="/dashboard/genius/locations" element={<Wrapper showSidebar={true} children={<GeniusPosDataGuard><GeniusLocations /></GeniusPosDataGuard>} />} />
          <Route path="/dashboard/genius/timecards" element={<Wrapper showSidebar={true} children={<GeniusPosDataGuard><GeniusTimecards /></GeniusPosDataGuard>} />} />
          <Route path="/dashboard/pos/orders" element={<Wrapper showSidebar={true} children={<SquarePosDataGuard><PosOrders /></SquarePosDataGuard>} />} />
          <Route path="/dashboard/pos/locations" element={<Wrapper showSidebar={true} children={<SquarePosDataGuard><PosLocations /></SquarePosDataGuard>} />} />
          <Route path="/dashboard/pos/payments" element={<Wrapper showSidebar={true} children={<SquarePosDataGuard><PosPayments /></SquarePosDataGuard>} />} />
          <Route path="/dashboard/pos/timecards" element={<Wrapper showSidebar={true} children={<SquarePosDataGuard><PosTimecards /></SquarePosDataGuard>} />} />
          <Route path="/dashboard/pos-integrations" element={<Wrapper showSidebar={true} children={<PosIntegrationsPage />} />} />
          <Route path="/dashboard/food-costing" element={<Wrapper showSidebar={true} children={<FoodCostingPage />} />} />
          <Route path="/dashboard/delivery-intelligence" element={<Wrapper showSidebar={true} children={<DeliveryIntelligencePage />} />} />
          <Route path="/dashboard/my-organization" element={<Wrapper showSidebar={true} children={<MyOrganizationOverview />} />} />
          <Route path="/dashboard/my-organization/connected-locations" element={<Wrapper showSidebar={true} children={<ConnectedLocationsPage />} />} />
          <Route path="/dashboard/my-organization/shared-food-costing" element={<Wrapper showSidebar={true} children={<SharedFoodCostingPage />} />} />
              {/* Profitability Score Routes - Can be accessed before full onboarding */}
        <Route path="/onboarding/profitability" element={<Wrapper showSidebar={true} children={<ProfitabilityScore />} />} />
        <Route path="/onboarding/profitability/form" element={<Wrapper showSidebar={true} children={<ProfitabilityWizard />} />} />
        <Route path="/onboarding/profitability/results" element={<Wrapper showSidebar={true} children={<Navigate to="/onboarding/profitability/form" replace />} />} />

        {/* Report Card Route */}
        <Route path="/dashboard/report-card" element={<Wrapper showSidebar={true} children={<ReportCardPage />} />} />
          {/* Admin */}
          {/* <Route path="/admin/users" element={<Wrapper showSidebar={true} children={<UsersAdmin />} />} />
          <Route path="/admin/tooltips" element={<Wrapper showSidebar={true} children={<TooltipsAdmin />} />} /> */}
          
          {/* SuperAdmin */}
          <Route path="/superadmin" element={<Navigate to="/superadmin/dashboard" replace />} />
          <Route path="/superadmin/dashboard" element={<Wrapper showSidebar={true} children={<SuperAdminDashboard />} />} />
          <Route path="/superadmin/users" element={<Wrapper showSidebar={true} children={<SuperAdminUsers />} />} />
          <Route path="/superadmin/user-management" element={<Wrapper showSidebar={true} children={<SuperAdminUserManagement />} />} />
          <Route path="/superadmin/user-info" element={<Wrapper showSidebar={true} children={<SuperAdminUserInfo />} />} />
          <Route path="/superadmin/tooltips" element={<Wrapper showSidebar={true} children={<SuperAdminTooltips />} />} />
          <Route path="/superadmin/faq" element={<Wrapper showSidebar={true} children={<FaqWrapper />} />} />
          <Route path="/superadmin/superadmin-chat" element={<Wrapper showSidebar={true} children={<ChatPage />} className="!p-0 !h-full relative" />} />          <Route path="/superadmin/guidance-popups" element={<Wrapper showSidebar={true} children={<GuidancePopupsAdmin />} />} />
          <Route path="/superadmin/pos-integrations" element={<Wrapper showSidebar={true} children={<SuperAdminPosIntegrations />} />} />

        </Route>

        {/* Catch-all: redirect unknown routes to login */}
        <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      
        {/* Single global LIO widget for all authenticated screens */}
        {isAuthenticated && <ChatWidget botName="LIO Advisor" />}
        <FloatingYouTubePlayer />
      </GuidanceProvider>
    </Router>
  );
}

export default App;
