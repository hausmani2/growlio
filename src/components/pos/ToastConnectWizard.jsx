import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Spin, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getPosConnectBackTarget } from '../../utils/posProviderRouting';
import useStore from '../../store/store';
import useRestaurantRole from '../../hooks/useRestaurantRole';
import {
  disconnectToast,
  mapToastLocation,
  rotateToastCredentials,
  saveToastCredentials,
  testToastConnection,
} from '../../services/toastPosApi';
import ToastStatusPanel from './ToastStatusPanel';
import {
  PosConnectAlerts,
  PosConnectCard,
  PosConnectHeader,
  PosConnectPage,
  PosConnectStepper,
  PosField,
  PosInstructionList,
  PosUpgradeCard,
} from './PosConnectShell';

const getPlanName = (plan) =>
  String(plan?.key || plan?.name || plan?.display_name || plan?.package_name || '')
    .trim()
    .toLowerCase();

const isPaidPosPlan = (planName) => planName.includes('grow') || planName.includes('pro');

const ToastConnectWizard = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const restaurantId = localStorage.getItem('restaurant_id');
  const selectedLocationId =
    useStore((s) => s.selectedLocationId) || localStorage.getItem('selected_location_id');
  const locations = useStore((s) => s.locations) || [];
  const fetchLocations = useStore((s) => s.fetchLocations);
  const checkToastStatus = useStore((s) => s.checkToastStatus);
  const toastConnectionData = useStore((s) => s.toastConnectionData);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const fetchCurrentSubscriptionDetails = useStore((s) => s.fetchCurrentSubscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const { isOwner, isManager, loading: roleLoading } = useRestaurantRole();
  const canManage = Boolean(isOwner || isManager);

  const [step, setStep] = useState(0);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [guidText, setGuidText] = useState('');
  const [discovered, setDiscovered] = useState([]);
  const [mapping, setMapping] = useState({});
  const [error, setError] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateSecret, setRotateSecret] = useState('');
  const [isCheckingPlan, setIsCheckingPlan] = useState(true);
  const [latestPlanName, setLatestPlanName] = useState('');

  const restaurantGuids = useMemo(
    () =>
      guidText
        .split(/[\s,]+/)
        .map((value) => value.trim())
        .filter(Boolean),
    [guidText]
  );

  useEffect(() => {
    let isMounted = true;
    fetchLocations?.();
    if (restaurantId) {
      checkToastStatus?.(restaurantId);
      setIsCheckingPlan(true);
      const subscriptionPromise = fetchCurrentSubscriptionDetails?.(true);
      if (subscriptionPromise?.finally) {
        subscriptionPromise
          .then((result) => {
            if (isMounted) {
              setLatestPlanName(getPlanName(result?.data?.package));
            }
          })
          .finally(() => {
            if (isMounted) setIsCheckingPlan(false);
          });
      } else {
        setIsCheckingPlan(false);
      }
    } else {
      setIsCheckingPlan(false);
    }
    return () => {
      isMounted = false;
    };
  }, [restaurantId, fetchLocations, checkToastStatus, fetchCurrentSubscriptionDetails]);

  useEffect(() => {
    if (!toastConnectionData?.connected) return;
    setDiscovered(toastConnectionData.locations || []);
    const hasMapping = (toastConnectionData.locations || []).some(
      (row) => row.growlio_location_id
    );
    setStep(hasMapping ? 3 : 2);
  }, [toastConnectionData]);

  const payload = {
    restaurant_id: restaurantId,
    location_id: selectedLocationId,
    client_id: clientId,
    client_secret: clientSecret,
    restaurant_guids: restaurantGuids,
  };

  const handleTest = async () => {
    setBusy(true);
    setError('');
    setTestMessage('');
    try {
      const result = await testToastConnection(payload);
      setDiscovered(result.locations || []);
      setTestMessage(
        `Connection succeeded. Found ${(result.locations || []).length} Toast location(s). Save credentials to continue.`
      );
    } catch (err) {
      setError(err?.response?.data?.message || 'Toast connection test failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await saveToastCredentials(payload);
      setDiscovered(result.locations || discovered);
      await checkToastStatus?.(restaurantId);
      setStep(2);
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to save Toast credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleMap = async () => {
    setBusy(true);
    setError('');
    try {
      const rows = discovered.length ? discovered : toastConnectionData?.locations || [];
      for (const row of rows) {
        const growlioLocationId = mapping[row.toast_restaurant_guid] || row.growlio_location_id;
        if (!growlioLocationId) continue;
        await mapToastLocation({
          restaurant_id: restaurantId,
          toast_restaurant_guid: row.toast_restaurant_guid,
          growlio_location_id: growlioLocationId,
        });
      }
      await checkToastStatus?.(restaurantId);
      setStep(3);
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to map Toast locations.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotate = async () => {
    if (!rotateSecret) return;
    setBusy(true);
    try {
      await rotateToastCredentials({
        restaurant_id: restaurantId,
        client_secret: rotateSecret,
      });
      message.success('Toast secret rotated.');
      setRotateOpen(false);
      setRotateSecret('');
      await checkToastStatus?.(restaurantId);
    } catch (err) {
      message.error(err?.response?.data?.message || 'Unable to rotate Toast secret.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectToast({ restaurant_id: restaurantId });
      message.success('Toast disconnected.');
      await checkToastStatus?.(restaurantId);
      setStep(0);
    } catch (err) {
      message.error(err?.response?.data?.message || 'Unable to disconnect Toast.');
    } finally {
      setBusy(false);
    }
  };

  const currentPlanName = latestPlanName || getPlanName(subscriptionDetails?.package || currentPackage);
  const canUsePosIntegrations = isPaidPosPlan(currentPlanName);
  const backTarget = getPosConnectBackTarget(searchParams);
  const goBackToCatalog = () => navigate(backTarget.path);

  if (isCheckingPlan || subscriptionDetailsLoading || roleLoading) {
    return (
      <div className="flex min-h-[220px] items-center justify-center p-6">
        <Spin size="large" tip="Checking Toast setup..." />
      </div>
    );
  }

  if (!canUsePosIntegrations) {
    return (
      <PosConnectPage>
        <PosConnectHeader
          title="Connect Toast POS"
          description="Toast Standard API credentials sync sales and labor into Growlio."
          onBack={goBackToCatalog}
          backLabel={backTarget.label}
        />
        <PosUpgradeCard onUpgrade={() => navigate('/dashboard/pricing')} />
      </PosConnectPage>
    );
  }

  if (!canManage && !toastConnectionData?.connected) {
    return (
      <PosConnectPage>
        <Alert type="warning" showIcon message="Only an owner or manager can connect Toast." />
      </PosConnectPage>
    );
  }

  if (!canManage && toastConnectionData?.connected) {
    return (
      <PosConnectPage>
        <PosConnectHeader
          title="Toast POS"
          description="Toast is connected for this restaurant."
          onBack={goBackToCatalog}
          backLabel={backTarget.label}
        />
        <ToastStatusPanel status={toastConnectionData} canManage={false} />
      </PosConnectPage>
    );
  }

  const mappingRows = discovered.length ? discovered : toastConnectionData?.locations || [];

  return (
    <PosConnectPage>
      <PosConnectHeader
        title="Connect Toast POS"
        description="Use Toast Standard API credentials. One credential can cover multiple locations."
        onBack={goBackToCatalog}
        backLabel={backTarget.label}
      />
      <PosConnectStepper current={step} />
      <PosConnectAlerts error={error} success={testMessage} />

      {step === 0 && (
        <PosConnectCard
          title="Get your Toast credentials"
          description="Create Standard API access in Toast, then copy the values Growlio needs."
          footer={
            <Button type="primary" size="large" onClick={() => setStep(1)}>
              Enter credentials
            </Button>
          }
        >
          <PosInstructionList
            items={[
              'In Toast Web, open Integrations and create Standard API credentials.',
              'Copy the Client ID, Client Secret, and restaurant GUIDs from the confirmation email.',
              'Growlio uses Standard API endpoints only. Partner API access is not required.',
            ]}
          />
        </PosConnectCard>
      )}

      {step === 1 && (
        <PosConnectCard
          title="Enter Toast credentials"
          description="Test the connection first, then save the credentials to continue."
          footer={
            <>
              <Button size="large" onClick={() => setStep(0)}>
                Back
              </Button>
              <Button size="large" loading={busy} onClick={handleTest}>
                Test connection
              </Button>
              <Button type="primary" size="large" loading={busy} onClick={handleSave}>
                Save and continue
              </Button>
            </>
          }
        >
          <PosField label="Client ID">
            <Input
              size="large"
              placeholder="Toast Client ID"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
            />
          </PosField>
          <PosField label="Client Secret">
            <Input.Password
              size="large"
              placeholder="Toast Client Secret"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
            />
          </PosField>
          <PosField
            label="Restaurant GUIDs"
            hint="Add one GUID per Toast location, separated by commas."
          >
            <Input.TextArea
              rows={2}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={guidText}
              onChange={(event) => setGuidText(event.target.value)}
            />
          </PosField>
        </PosConnectCard>
      )}

      {step === 2 && (
        <PosConnectCard
          title="Map Toast locations"
          description="Match each Toast restaurant to a Growlio location. One POS provider can be active per location."
          footer={
            <>
              <Button size="large" onClick={() => setStep(3)}>
                Skip for now
              </Button>
              <Button type="primary" size="large" loading={busy} onClick={handleMap}>
                Save mapping
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {mappingRows.map((row) => (
              <div
                key={row.toast_restaurant_guid}
                className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="mb-0 font-semibold text-gray-900">
                    {row.name || 'Toast location'}
                  </p>
                  <p className="mb-0 text-xs text-gray-500">{row.toast_restaurant_guid}</p>
                </div>
                <Select
                  size="large"
                  className="w-full sm:w-72"
                  placeholder="Map to Growlio location"
                  value={mapping[row.toast_restaurant_guid] || row.growlio_location_id}
                  onChange={(value) =>
                    setMapping((current) => ({
                      ...current,
                      [row.toast_restaurant_guid]: value,
                    }))
                  }
                  options={(locations || []).map((location) => ({
                    value: location.id,
                    label: location.name,
                  }))}
                />
              </div>
            ))}
          </div>
        </PosConnectCard>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <ToastStatusPanel
            status={toastConnectionData}
            canManage={canManage}
            onRotate={() => setRotateOpen(true)}
            onDisconnect={handleDisconnect}
            rotating={busy}
            disconnecting={busy}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="large" onClick={() => setStep(2)}>
              Map locations
            </Button>
            <Button size="large" onClick={goBackToCatalog}>
              {backTarget.label}
            </Button>
          </div>
        </div>
      )}

      <Modal
        title="Rotate Toast Client Secret"
        open={rotateOpen}
        onCancel={() => {
          setRotateOpen(false);
          setRotateSecret('');
        }}
        onOk={handleRotate}
        okText="Save new secret"
        confirmLoading={busy}
        okButtonProps={{ disabled: !rotateSecret }}
      >
        <p className="mb-3 text-gray-600">Paste the new Toast Client Secret. Growlio will test it before saving.</p>
        <Input.Password
          size="large"
          placeholder="New Client Secret"
          value={rotateSecret}
          onChange={(event) => setRotateSecret(event.target.value)}
        />
      </Modal>
    </PosConnectPage>
  );
};

export default ToastConnectWizard;
