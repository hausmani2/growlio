import React, { useState, useEffect, useRef } from 'react';
import useStore from '../../../store/store';
import { useNavigate } from 'react-router-dom';
import Message from "../../../assets/svgs/Message_open.svg"
import Lock from "../../../assets/svgs/lock.svg"
import { Link } from 'react-router-dom';
import { Input, message, Button, Spin } from 'antd';
import { LoadingOutlined } from '@ant-design/icons';
import growlioLogo from "../../../assets/svgs/growlio-logo.png"
import Smile from "../../../assets/lio.png"
import { getRoleLandingRoute } from '../../../utils/rolePermissions';
import {
  getFranchiseInviteReturn,
  getStoredFranchiseInviteToken,
} from '../../../utils/franchiseContext';

const Login = () => {
  const [form, setForm] = useState({ 
    email: '', 
    password: '' 
  });
  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Prevent mid-login navigation races while handleSubmit decides the destination
  const isLoginInProgressRef = useRef(false);
  
  // Zustand store hooks
  const { 
    login, 
    error, 
    clearError,
  } = useStore();
  
  const navigate = useNavigate();

  // Only redirect if the user was already logged in when they opened /login.
  // Do NOT depend on isAuthenticated flips during submit — that races with
  // login() (auth is set true before login() returns) and can skip welcome toasts.
  useEffect(() => {
    if (useStore.getState().isAuthenticated) {
      const params = new URLSearchParams(window.location.search);
      const nextParam = params.get('next');
      const franchiseReturn =
        (nextParam && nextParam.startsWith('/franchise/invite/'))
          ? nextParam
          : getFranchiseInviteReturn();
      navigate(franchiseReturn || '/', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear error when component mounts to prevent stale errors from showing
  useEffect(() => {
    // Clear any existing error state when component mounts
    // This prevents showing errors from previous failed API calls or initialization
    try {
      clearError();
    } catch (error) {
      // Silently handle errors during initialization
      console.warn('Error clearing error state on mount:', error);
    }
  }, [clearError]);

  // Clear error when component unmounts or form changes
  useEffect(() => {
    return () => {
      try {
        clearError();
      } catch (error) {
        // Silently handle errors during cleanup
        console.warn('Error during cleanup:', error);
      }
    };
  }, [clearError]);

  // Form validation
  const validateForm = () => {
    const errors = {};
    
    if (!form.email.trim()) {
      errors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      errors.email = 'Please enter a valid email address';
    }
    
    if (!form.password) {
      errors.password = 'Password is required';
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
    
    // Clear field-specific error when user starts typing
    if (formErrors[name]) {
      setFormErrors(prev => ({ ...prev, [name]: '' }));
    }
    
    // Clear global error when user makes changes
    if (error) {
      clearError();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Validate form
    if (!validateForm()) {
      message.error('Please fix the errors in the form');
      return;
    }
    
    setIsSubmitting(true);
    isLoginInProgressRef.current = true;

    const showWelcome = (text) => {
      // No shared key — both "Login successful..." and "Welcome back..." should stack
      message.success({ content: text, duration: 4 });
    };
    
    try {
      const result = await login(form);

      if (result?.needsPasswordSetup) {
        const inviteToken = getStoredFranchiseInviteToken();
        if (inviteToken) {
          message.info(
            'Finish setting up your account to join the location network.'
          );
          navigate(`/franchise/invite/${inviteToken}`, { replace: true });
          return;
        }
        message.info(
          result.error ||
            'Please finish setting your password from the email we sent you.'
        );
        navigate(
          `/verify-email?email=${encodeURIComponent(result.email || form.email)}`,
          { replace: true }
        );
        return;
      }
      
      if (result.success) {
        // Franchise invite: return to accept page when login was started from that flow.
        // Prefer ?next=, else localStorage (survives sessionStorage.clear on login).
        try {
          const params = new URLSearchParams(window.location.search);
          const nextParam = params.get('next');
          const storedReturn = getFranchiseInviteReturn();
          const franchiseReturn =
            (nextParam && nextParam.startsWith('/franchise/invite/'))
              ? nextParam
              : storedReturn;
          if (franchiseReturn) {
            showWelcome('Login successful! Returning to your invitation...');
            setTimeout(() => {
              navigate(franchiseReturn, { replace: true });
            }, 300);
            return;
          }
        } catch (_) {
          /* ignore */
        }

        // CRITICAL: simulation-onboarding and restaurants-onboarding APIs are already called in login() function
        // They are called in this order:
        // 1. simulation/simulation-onboarding/ (GET) - FIRST
        // 2. /restaurant_v2/restaurants-onboarding/ (GET) - SECOND
        // We should use the cached results from login() instead of calling them again
        showWelcome('Login successful! Checking your setup...');
        
        // Get store state - these should already be populated from login() function
        const restaurantSimulationData = useStore.getState().restaurantSimulationData;
        const simulationOnboardingStatus = useStore.getState().simulationOnboardingStatus;
        const restaurantOnboardingData = useStore.getState().restaurantOnboardingData;
        
        // CRITICAL: Wait for login() API calls to complete, then check onboarding status
        // The login function calls both APIs in parallel, so we need to wait for BOTH to complete
        try {
          // Wait for BOTH API calls to complete (with timeout)
          // CRITICAL: restaurants-onboarding API may complete later than simulation-onboarding
          // We must wait for BOTH to ensure accurate data
          let attempts = 0;
          const maxAttempts = 50; // Wait up to 5 seconds (50 * 100ms) - increased for slower API
          
          while (attempts < maxAttempts) {
            const currentSimulationOnboardingStatus = useStore.getState().simulationOnboardingStatus;
            const currentRestaurantOnboardingData = useStore.getState().restaurantOnboardingData;
            
            // Check if we have BOTH data sets (or at least one is confirmed null/empty)
            const hasSimulationData = currentSimulationOnboardingStatus !== null && currentSimulationOnboardingStatus !== undefined;
            const hasRegularData = currentRestaurantOnboardingData !== null && currentRestaurantOnboardingData !== undefined;
            
            // If we have both data sets (even if empty), proceed
            if (hasSimulationData && hasRegularData) {
              break;
            }
            
            // Wait 100ms before checking again
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
          }
          
          // Final check - warn if we timed out
          const finalSimulationData = useStore.getState().simulationOnboardingStatus;
          const finalRegularData = useStore.getState().restaurantOnboardingData;
          const hasSimulationData = finalSimulationData !== null && finalSimulationData !== undefined;
          const hasRegularData = finalRegularData !== null && finalRegularData !== undefined;
          
          if (!hasSimulationData || !hasRegularData) {
            console.warn('⚠️ [Login] Timeout waiting for APIs:', {
              hasSimulationData,
              hasRegularData,
              attempts: maxAttempts,
              message: 'Proceeding with available data, but results may be incomplete'
            });
          }
          
          // Get fresh state after waiting
          const currentSimulationOnboardingStatus = useStore.getState().simulationOnboardingStatus;
          const currentRestaurantOnboardingData = useStore.getState().restaurantOnboardingData;
          
          // Final verification - check if we actually have the data
          const finalHasSimulation = currentSimulationOnboardingStatus !== null && currentSimulationOnboardingStatus !== undefined;
          const finalHasRegular = currentRestaurantOnboardingData !== null && currentRestaurantOnboardingData !== undefined;
          
          // Warn if we're missing data
          if (!finalHasSimulation || !finalHasRegular) {
            console.warn('⚠️ [Login] Missing API data after wait:', {
              missingSimulation: !finalHasSimulation,
              missingRegular: !finalHasRegular,
              note: 'This may cause incorrect onboarding status detection'
            });
          }
          
          // Use cached simulation onboarding data (from login function)
          let simulationOnboardingResult = null;
          if (currentSimulationOnboardingStatus) {
            simulationOnboardingResult = { success: true, data: currentSimulationOnboardingStatus };
          } else {
            // Fallback: if data not available, call API
            const getSimulationOnboardingStatus = useStore.getState().getSimulationOnboardingStatus;
            simulationOnboardingResult = await getSimulationOnboardingStatus();
          }
          
          const simulationRestaurants = simulationOnboardingResult?.success && simulationOnboardingResult?.data?.restaurants 
            ? (Array.isArray(simulationOnboardingResult.data.restaurants) ? simulationOnboardingResult.data.restaurants : [])
            : [];
          const hasSimulationRestaurant = simulationRestaurants.length > 0;
          
          // Use cached restaurant onboarding data (from login function)
          let restaurantResult = null;
          if (currentRestaurantOnboardingData) {
            restaurantResult = { success: true, data: currentRestaurantOnboardingData };
          } else {
            // Fallback: if data not available, call API
            const getRestaurantOnboarding = useStore.getState().getRestaurantOnboarding;
            restaurantResult = await getRestaurantOnboarding();
          }
          
          // CRITICAL: Check the actual data structure from API response
          // The API returns: { restaurants: [...], user: {...}, message: "..." }
          const regularRestaurants = restaurantResult?.success && restaurantResult?.data?.restaurants 
            ? (Array.isArray(restaurantResult.data.restaurants) ? restaurantResult.data.restaurants : [])
            : [];
          const hasRegularRestaurant = regularRestaurants.length > 0;
          
          // CRITICAL: If BOTH don't have restaurants, redirect to congratulations (new user)
          if (!hasSimulationRestaurant && !hasRegularRestaurant) {
            showWelcome('Welcome to Growlio! Let\'s get you set up.');
            setTimeout(() => {
              navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
            }, 500);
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
              showWelcome('Welcome back! Redirecting to dashboard...');
              setTimeout(() => {
                navigate(getRoleLandingRoute(useStore.getState().user?.restaurant_role), { replace: true });
              }, 500);
              return;
            }
            
            // User has restaurant but onboarding not complete
            showWelcome('Welcome back! Continuing your setup...');
            setTimeout(() => {
              navigate('/onboarding/score', { replace: true });
            }, 500);
            return;
          }
          
          // If user has ONLY simulation restaurant (no regular restaurant), handle simulation flow
          if (hasSimulationRestaurant && !hasRegularRestaurant) {
            // CRITICAL: Only redirect to simulation dashboard if simulation onboarding API has restaurants
            if (simulationRestaurants.length > 0) {
              const completeSimulationRestaurant = simulationRestaurants.find(
                (r) => r.simulation_restaurant_name !== null && r.simulation_onboarding_complete === true
              );
              
              if (completeSimulationRestaurant) {
                // Simulation onboarding is complete, redirect to simulation dashboard
                localStorage.setItem('simulation_restaurant_id', completeSimulationRestaurant.simulation_restaurant_id.toString());
                showWelcome('Welcome back! Redirecting to simulation dashboard...');
                setTimeout(() => {
                  navigate('/simulation/dashboard', { replace: true });
                }, 500);
                return;
              }
              
              // Simulation restaurant exists but not complete
              showWelcome('Welcome to Growlio! Let\'s complete your setup.');
              setTimeout(() => {
                navigate('/onboarding/simulation', { replace: true });
              }, 500);
              return;
            }
            // If simulation onboarding API has no restaurants, redirect to onboarding
            showWelcome('Welcome to Growlio! Let\'s complete your setup.');
            setTimeout(() => {
              navigate('/onboarding/simulation', { replace: true });
            }, 500);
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
              showWelcome('Welcome back! Redirecting to dashboard...');
              setTimeout(() => {
                navigate(getRoleLandingRoute(useStore.getState().user?.restaurant_role), { replace: true });
              }, 500);
              return;
            }
            
            // User has restaurant but onboarding not complete
            showWelcome('Welcome back! Continuing your setup...');
            setTimeout(() => {
              navigate('/onboarding/score', { replace: true });
            }, 500);
            return;
          }
          
          // Fallback: redirect to congratulations
          showWelcome('Welcome to Growlio! Let\'s get you set up.');
          setTimeout(() => {
            navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
          }, 500);
        } catch (error) {
          console.error('Error checking status:', error);
          // On error, default to congratulations
          showWelcome('Welcome to Growlio! Let\'s get you set up.');
          setTimeout(() => {
            navigate('/congratulations', { replace: true, state: { skipSetupCheck: true } });
          }, 500);
        }
      }
    } catch (err) {
      // Error is already handled in the store
      // The store's login function sets the error state appropriately
      console.error('Login error:', err);
      isLoginInProgressRef.current = false;
      const errMsg = err?.message || useStore.getState().error;
      if (errMsg) {
        message.error(errMsg);
      }
    } finally {
      // Ensure both loading states are reset
      setIsSubmitting(false);
      // Keep isLoginInProgressRef true on success until this screen unmounts,
      // so the auth useEffect does not send users to `/` / dashboard mid-redirect.
      if (!useStore.getState().isAuthenticated) {
        isLoginInProgressRef.current = false;
      }
    }
  };

  const isFormValid = form.email && form.password;
  // Use only local isSubmitting state for button loading to avoid conflicts
  const isLoading = isSubmitting;
  
  // Show loading overlay during onboarding check
  const showLoadingOverlay = isSubmitting;

  return (
    <div className="w-full max-w-md relative">
      {/* Loading Overlay */}
      {showLoadingOverlay && (
        <div className="absolute inset-0 bg-white bg-opacity-90 flex items-center justify-center z-50 rounded-xl shadow-lg">
          <div className="text-center">
            <Spin size="large" />
            <p className="mt-3 text-gray-600 font-medium">Logging in...</p>
          </div>
        </div>
      )}
      
      {/* Logo Section - Outside the form box */}
      <div className="text-center mb-8">
        <img src={growlioLogo} alt="Growlio Logo" className="w-48 mx-auto" />
      </div>
      
      <form
        onSubmit={handleSubmit}
        className="w-full bg-white p-8 rounded-xl shadow-lg border border-gray-100"
      >
        {/* Header Section */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-orange-600  flex items-center justify-center gap-2 mb-2">
            Welcome to Growlio! <img src={Smile} alt="Smile" className="w-10 h-10"></img>
          </h1>
          <p className="text-gray-600 text-lg leading-relaxed max-w-sm mx-auto">
            Know Your Numbers and Grow Your Profits
          </p>
        </div>
        
        {/* Form Fields */}
        <div className="space-y-4">
          {/* Email Field */}
          <div className="space-y-1">
            <label className="block text-sm font-semibold text-gray-700 mb-1" htmlFor="email">
              Email Address
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={handleChange}
              placeholder="Enter your email address"
              prefix={<img src={Message} alt="Email" className="h-5 w-5 text-gray-400" />}
              size="large"
              className={`!h-11 rounded-lg text-base transition-all duration-200 ${
                formErrors.email 
                  ? '!border-red-500 !shadow-sm !shadow-red-100' 
                  : '!border-gray-300 hover:!border-orange-400 focus:!border-orange-500 focus:!shadow-lg focus:!shadow-orange-100'
              }`}
              status={formErrors.email ? 'error' : ''}
            />
            {formErrors.email && (
              <div className="text-red-500 text-sm mt-1 flex items-center">
                <span className="w-1.5 h-1.5 bg-red-500 rounded-full mr-2"></span>
                {formErrors.email}
              </div>
            )}
          </div>
          
          {/* Password Field */}
          <div className="space-y-1">
            <label className="block text-sm font-semibold text-gray-700 mb-1" htmlFor="password">
              Password
            </label>
            <Input.Password
              id="password"
              name="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={handleChange}
              placeholder="Enter your password"
              prefix={<img src={Lock} alt="Lock" className="h-5 w-5 text-gray-400" />}
              size="large"
              className={`!h-11 rounded-lg text-base transition-all duration-200 ${
                formErrors.password 
                  ? '!border-red-500 !shadow-sm !shadow-red-100' 
                  : '!border-gray-300 hover:!border-orange-400 focus:!border-orange-500 focus:!shadow-lg focus:!shadow-orange-100'
              }`}
              status={formErrors.password ? 'error' : ''}
            />
            {formErrors.password && (
              <div className="text-red-500 text-sm mt-1 flex items-center">
                <span className="w-1.5 h-1.5 bg-red-500 rounded-full mr-2"></span>
                {formErrors.password}
              </div>
            )}
          </div>
          
          {/* Forgot Password Link */}
          <div className="text-right">
            <Link
              to="/forgot-password"
              className="text-sm font-medium text-orange-600 hover:text-orange-700 transition-colors duration-200 hover:underline"
            >
              Forgot Password?
            </Link>
          </div>
        </div>
        
        {/* Global Error Display */}
        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-center">
              <span className="w-2 h-2 bg-red-500 rounded-full mr-3"></span>
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}
        
        {/* Submit Button */}
        <div className="mt-6">
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            loading={isLoading}
            disabled={!isFormValid}
            className="w-full h-11 bg-gradient-to-r from-orange-500 to-orange-600 border-0 hover:from-orange-600 hover:to-orange-700 text-white font-semibold text-base rounded-lg shadow-lg hover:shadow-xl transition-all duration-200 transform hover:-translate-y-0.5"
            icon={isLoading ? <LoadingOutlined /> : null}
          >
            {isLoading ? 'Signing In...' : 'Sign In'}
          </Button>
        </div>
      </form>
      
      {/* Sign Up Link */}
      <div className="text-center mt-8">
        <p className="text-gray-600 text-base">
          Don't have an account?{' '}
          <Link 
            to="/signup" 
            className="text-orange-600 font-semibold hover:text-orange-700 transition-colors duration-200 hover:underline"
          >
            Create Account
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
