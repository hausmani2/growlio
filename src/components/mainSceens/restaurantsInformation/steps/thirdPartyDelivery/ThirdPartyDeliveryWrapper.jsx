import { useEffect, useState, useRef } from "react";
import { message } from "antd";
import { TabProvider } from "../../TabContext";
import useStore from "../../../../../store/store";
import useStepValidation from "../useStepValidation";
import { useLocation } from "react-router-dom";
import LoadingSpinner from "../../../../layout/LoadingSpinner";
import ThirdPartyDelivery from "./ThirdPartyDelivery";
import { useNavigate } from "react-router-dom";
import { navigateToBudgetOrConnectPos } from "../../../../../utils/onboardingUtils";

const ThirdPartyDeliveryWrapperContent = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    submitStepData,
    onboardingLoading: loading,
    onboardingError: error,
    clearError,
    completeOnboardingData,
    isOnBoardingCompleted,
    loadExistingOnboardingData,
  } = useStore();

  const { clearFieldError, validateStep } = useStepValidation();
  const goToBudget = () => {
    if (isOnBoardingCompleted) {
      navigate("/dashboard/budget");
      return;
    }
    navigateToBudgetOrConnectPos(navigate, {
      onboardingComplete: isOnBoardingCompleted,
      restaurantData: useStore.getState().restaurantOnboardingData,
    });
  };

  // Update mode when accessed from sidebar
  const isUpdateMode = !location.pathname.includes("/onboarding");

  const [thirdPartyData, setThirdPartyData] = useState({
    third_party: true, // Always enabled on this screen
    providers: [],
  });
  const [fieldErrors, setFieldErrors] = useState({});

  // Load existing onboarding data when opening "Your Setup" menu item
  const hasLoadedRef = useRef(false);
  useEffect(() => {
    const loadData = async () => {
      if (isUpdateMode && !hasLoadedRef.current) {
        hasLoadedRef.current = true;
        try {
          await loadExistingOnboardingData(true);
        } catch (error) {
          console.error('Error loading onboarding data:', error);
          hasLoadedRef.current = false; // Allow retry on error
        }
      }
    };
    
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUpdateMode]);

  // Get selectedDays from Sales Channels data
  const getSelectedDays = () => {
    const salesChannelsInfoData = completeOnboardingData["Sales Channels"];
    if (salesChannelsInfoData && salesChannelsInfoData.data) {
      const data = salesChannelsInfoData.data;
      
      // Default: all days are open
      let selectedDays = {
        Sunday: true,
        Monday: true,
        Tuesday: true,
        Wednesday: true,
        Thursday: true,
        Friday: true,
        Saturday: true
      };

      // If restaurant_days is returned from API, those are the CLOSED days
      if (data.restaurant_days && Array.isArray(data.restaurant_days)) {
        // Mark returned days as CLOSED (false)
        data.restaurant_days.forEach(day => {
          const dayName = day.charAt(0).toUpperCase() + day.slice(1).toLowerCase();
          if (selectedDays.hasOwnProperty(dayName)) {
            selectedDays[dayName] = false; // Closed
          }
        });
      }
      
      return selectedDays;
    }
    
    // Default: all days open if no data exists
    return {
      Sunday: true,
      Monday: true,
      Tuesday: true,
      Wednesday: true,
      Thursday: true,
      Friday: true,
      Saturday: true
    };
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const thirdPartyInfoData = completeOnboardingData["Third Party"];
    if (thirdPartyInfoData && thirdPartyInfoData.data) {
      const data = thirdPartyInfoData.data;
      let processedProviders = [];
      
      // Handle case where data is directly an array of providers
      if (Array.isArray(data)) {
        processedProviders = data.map((provider, index) => {
          let providerFee = provider.provider_fee || provider.providerFee || "";
          if (providerFee && !isNaN(providerFee)) {
            // Handle decimal values like "2.0" by parsing as float first, then converting to int string
            const feeValue = parseFloat(providerFee);
            providerFee = isNaN(feeValue) ? "" : Math.round(feeValue).toString();
          }
          return {
            id: provider.id || Date.now() + index + Math.random(),
            providerName: provider.provider_name || provider.providerName || "",
            providerFee: providerFee,
          };
        });
      } 
      // Handle case where data is an object with providers array (backward compatibility)
      else if (data.providers && Array.isArray(data.providers)) {
        processedProviders = data.providers.map((provider, index) => {
          let providerFee = provider.provider_fee || provider.providerFee || "";
          if (providerFee && !isNaN(providerFee)) {
            // Handle decimal values like "2.0" by parsing as float first, then converting to int string
            const feeValue = parseFloat(providerFee);
            providerFee = isNaN(feeValue) ? "" : Math.round(feeValue).toString();
          }
          return {
            id: provider.id || Date.now() + index + Math.random(),
            providerName: provider.provider_name || provider.providerName || "",
            providerFee: providerFee,
          };
        });
      }

      const savedProviders = processedProviders.filter(
        (provider) => provider.providerName || provider.providerFee
      );
      const deliveryIsOn = Array.isArray(data)
        ? savedProviders.length > 0
        : Boolean(data.third_party) || savedProviders.length > 0;
      setThirdPartyData({
        third_party: deliveryIsOn,
        providers: processedProviders,
      });
    }
  }, [completeOnboardingData]);

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (error) message.error(error);
  }, [error]);

  const updateData = (field, value) => {
    setThirdPartyData((prev) => ({ ...prev, [field]: value }));
    clearFieldError(field);
    if (field === "providers") setFieldErrors({});
  };

  const handleSave = async () => {
    const isThirdPartyEnabled = !!thirdPartyData.third_party;

    // Check if there are any valid providers (with both name and fee)
    const validProviders = thirdPartyData.providers?.filter((p) => p.providerName && p.providerFee) || [];

    if (isThirdPartyEnabled) {
      const providerProblems = {};
      (thirdPartyData.providers || []).forEach((provider, index) => {
        const providerName = provider.providerName || provider.provider_name;
        const providerFee = provider.providerFee || provider.provider_fee;
        if (providerName && !providerFee) {
          providerProblems[provider.id] = {
            fee: `Select a percentage for ${providerName}.`,
          };
        } else if (providerFee && !providerName) {
          providerProblems[provider.id] = {
            name: `Select a provider name for provider ${index + 1}.`,
          };
        }
      });

      if (Object.keys(providerProblems).length > 0) {
        setFieldErrors(providerProblems);
        message.error(
          Object.values(providerProblems)
            .map((problem) => problem.fee || problem.name)
            .join(" ")
        );
        const firstProblemId = Object.keys(providerProblems)[0];
        document.getElementById(`provider-${firstProblemId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        return false;
      }

      // Toggle ON → at least one valid provider is compulsory
      if (validProviders.length === 0) {
        message.error("Please add at least one provider with a name and fee, or turn off third-party delivery.");
        return false;
      }

      if (!validateStep("Third Party", {
        third_party: true,
        providers: thirdPartyData.providers,
      })) {
        message.error("Each provider needs both a name and a percentage.");
        return false;
      }
      setFieldErrors({});
    }

    // Prepare step data
    const stepData = {
      third_party: isThirdPartyEnabled, // false when toggle is off, true when on
      providers: [], // Always send providers array
    };

    // Only include providers when third-party is enabled
    if (isThirdPartyEnabled) {
      stepData.providers = validProviders.map((p) => ({
        provider_name: p.providerName,
        provider_fee: parseInt(p.providerFee, 10),
      }));
    }
    // When toggle is off, third_party is false and providers stays as an empty array []

    const result = await submitStepData("Third Party", stepData, () => {
      // Always show success message
      if (isUpdateMode && isOnBoardingCompleted) {
        message.success("Third-party delivery updated successfully!");
      } else {
        message.success("Third-party delivery saved successfully!");
      }
      // Navigate to Budget screen after saving
      setTimeout(() => {
        goToBudget();
      }, 300); // Small delay to show success message
    });

    if (!result.success) {
      message.error("Failed to save third-party delivery. Please try again.");
      return false;
    }
    return true;
  };

  if (loading) {
    return (
      <div className="relative">
        <div className="absolute inset-0 bg-white bg-opacity-90 z-50 flex items-center justify-center">
          <LoadingSpinner message="Saving third-party delivery..." size="medium" />
        </div>
        <div className="opacity-50 pointer-events-none">
          <ThirdPartyDelivery
            data={thirdPartyData}
            updateData={updateData}
            errors={fieldErrors}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full mx-auto">
      {/* Header card (matches onboarding screenshot style) */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-6 mb-6">
        <div className="text-xs text-gray-400 mb-2">Onboarding / Third- party Delivery Information</div>
        <div className="text-lg font-bold text-orange-600">Third- party Delivery Information</div>
        <div className="text-xs text-gray-600 mt-1">Add your Third-party delivery services below.</div>
      </div>

      {/* Content card */}
          <ThirdPartyDelivery data={thirdPartyData} updateData={updateData} errors={fieldErrors} />

      {/* Footer buttons (Skip / Next) */}
      {!isUpdateMode ? (
        <div className="flex justify-end gap-3 mt-8">
          <button
            className="px-10 py-2.5 rounded-lg bg-white border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50"
            onClick={goToBudget}
          >
            Skip
          </button>
          <button
            className="px-10 py-2.5 rounded-lg bg-orange-500 text-white font-semibold hover:bg-orange-600"
            onClick={handleSave}
            disabled={loading}
          >
            Next
          </button>
        </div>
      ) : (
        <div className="flex justify-end gap-3 mt-8 pt-6">
          <button
            onClick={goToBudget}
            className="bg-gray-200 text-gray-700 px-8 py-3 rounded-lg hover:bg-gray-300 transition-colors font-semibold"
            disabled={loading}
          >
            Skip
          </button>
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
  );
};

const ThirdPartyDeliveryWrapper = () => (
  <TabProvider>
    <ThirdPartyDeliveryWrapperContent />
  </TabProvider>
);

export default ThirdPartyDeliveryWrapper;


