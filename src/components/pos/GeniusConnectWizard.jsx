import React, { useEffect, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Spin, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getPosConnectBackTarget } from '../../utils/posProviderRouting';
import useStore from '../../store/store';
import useRestaurantRole from '../../hooks/useRestaurantRole';
import {
  disconnectGenius,
  mapGeniusLocation,
  rotateGeniusCredentials,
  saveGeniusCredentials,
  testGeniusConnection,
  triggerGeniusSync,
} from '../../services/geniusPosApi';
import GeniusStatusPanel from './GeniusStatusPanel';
import {
  PosConnectAlerts,
  PosConnectCard,
  PosConnectHeader,
  PosConnectPage,
  PosConnectStepper,
  PosField,
  PosInstructionList,
  PosProcessingCard,
  PosUpgradeCard,
} from './PosConnectShell';

const getPlanName = (plan) =>
  String(plan?.key || plan?.name || plan?.display_name || plan?.package_name || '')
    .trim()
    .toLowerCase();

const isPaidPosPlan = (planName) => planName.includes('grow') || planName.includes('pro');

const GeniusConnectWizard = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const restaurantId = localStorage.getItem('restaurant_id');
  const selectedLocationId =
    useStore((s) => s.selectedLocationId) || localStorage.getItem('selected_location_id');
  const locations = useStore((s) => s.locations) || [];
  const fetchLocations = useStore((s) => s.fetchLocations);
  const checkGeniusStatus = useStore((s) => s.checkGeniusStatus);
  const geniusConnectionData = useStore((s) => s.geniusConnectionData);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const fetchCurrentSubscriptionDetails = useStore((s) => s.fetchCurrentSubscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const { isOwner, isManager, loading: roleLoading } = useRestaurantRole();
  const canManage = Boolean(isOwner || isManager);

  const [step, setStep] = useState(0);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [discovered, setDiscovered] = useState([]);
  const [mapping, setMapping] = useState({});
  const [error, setError] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [tested, setTested] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateSecret, setRotateSecret] = useState('');
  const [isCheckingPlan, setIsCheckingPlan] = useState(true);
  const [latestPlanName, setLatestPlanName] = useState('');

  useEffect(() => {
    let isMounted = true;
    fetchLocations?.();
    if (restaurantId) {
      checkGeniusStatus?.(restaurantId);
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
  }, [restaurantId, fetchLocations, checkGeniusStatus, fetchCurrentSubscriptionDetails]);

  useEffect(() => {
    if (!geniusConnectionData?.connected || busy) return;
    setDiscovered(geniusConnectionData.locations || []);
    const hasMapping = (geniusConnectionData.locations || []).some(
      (row) => row.growlio_location_id
    );
    setStep(hasMapping ? 3 : 2);
  }, [geniusConnectionData, busy]);

  const payload = {
    restaurant_id: restaurantId,
    location_id: selectedLocationId,
    client_id: clientId,
    client_secret: clientSecret,
  };

  const runInitialSync = async (locationId) => {
    if (!locationId) return;
    const result = await triggerGeniusSync(restaurantId, { locationId });
    if (!result?.success) {
      throw new Error(result?.last_error || 'Genius sync failed.');
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setBusyAction('test');
    setError('');
    setTestMessage('');
    setTested(false);
    try {
      const result = await testGeniusConnection(payload);
      setDiscovered(result.locations || []);
      setTested(true);
      const locationName = result.locations?.[0]?.name;
      setTestMessage(
        locationName
          ? `Connection succeeded for ${locationName}. Save credentials to continue.`
          : 'Connection succeeded. Save credentials to continue.'
      );
    } catch (err) {
      setError(err?.response?.data?.message || 'Genius connection test failed.');
    } finally {
      setBusy(false);
      setBusyAction('');
    }
  };

  const handleSave = async () => {
    if (!tested) {
      setError('Test the Client ID and Client Secret before saving.');
      return;
    }
    setBusy(true);
    setBusyAction('save');
    setError('');
    try {
      const result = await saveGeniusCredentials(payload);
      const rows = result.locations || discovered;
      setDiscovered(rows);
      const accountNumber = rows[0]?.account_number;
      if (accountNumber && selectedLocationId) {
        await mapGeniusLocation({
          restaurant_id: restaurantId,
          account_number: accountNumber,
          growlio_location_id: selectedLocationId,
        });
        await runInitialSync(selectedLocationId);
        await checkGeniusStatus?.(restaurantId);
        setStep(3);
        return;
      }
      await checkGeniusStatus?.(restaurantId);
      setStep(2);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Unable to save Genius credentials.'
      );
    } finally {
      setBusy(false);
      setBusyAction('');
    }
  };

  const handleMap = async () => {
    setBusy(true);
    setBusyAction('map');
    setError('');
    try {
      const rows = discovered.length ? discovered : geniusConnectionData?.locations || [];
      let mappedLocationId = selectedLocationId;
      for (const row of rows) {
        const growlioLocationId = mapping[row.account_number] || row.growlio_location_id;
        if (!growlioLocationId) continue;
        mappedLocationId = growlioLocationId;
        await mapGeniusLocation({
          restaurant_id: restaurantId,
          account_number: row.account_number,
          growlio_location_id: growlioLocationId,
        });
      }
      await runInitialSync(mappedLocationId);
      await checkGeniusStatus?.(restaurantId);
      setStep(3);
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || 'Unable to map Genius locations.'
      );
    } finally {
      setBusy(false);
      setBusyAction('');
    }
  };

  const handleSync = async () => {
    setBusy(true);
    setBusyAction('sync');
    setError('');
    try {
      await runInitialSync(selectedLocationId);
      message.success('Genius data synced.');
      await checkGeniusStatus?.(restaurantId);
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || 'Unable to sync Genius data.'
      );
    } finally {
      setBusy(false);
      setBusyAction('');
    }
  };

  const handleRotate = async () => {
    if (!rotateSecret) return;
    setBusy(true);
    try {
      await rotateGeniusCredentials({
        restaurant_id: restaurantId,
        client_id: clientId || undefined,
        client_secret: rotateSecret,
      });
      message.success('Genius secret rotated.');
      setRotateOpen(false);
      setRotateSecret('');
      await checkGeniusStatus?.(restaurantId);
    } catch (err) {
      message.error(err?.response?.data?.message || 'Unable to rotate Genius secret.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectGenius({ restaurant_id: restaurantId });
      message.success('Genius disconnected.');
      await checkGeniusStatus?.(restaurantId);
      setStep(0);
    } catch (err) {
      message.error(err?.response?.data?.message || 'Unable to disconnect Genius.');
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
        <Spin size="large" tip="Checking Genius setup..." />
      </div>
    );
  }

  if (!canUsePosIntegrations) {
    return (
      <PosConnectPage>
        <PosConnectHeader
          title="Connect Genius POS"
          description="Enter the Genius Client ID and Client Secret to sync sales and labor."
          onBack={goBackToCatalog}
          backLabel={backTarget.label}
        />
        <PosUpgradeCard onUpgrade={() => navigate('/dashboard/pricing')} />
      </PosConnectPage>
    );
  }

  if (!canManage && !geniusConnectionData?.connected) {
    return (
      <PosConnectPage>
        <Alert type="warning" showIcon message="Only an owner or manager can connect Genius." />
      </PosConnectPage>
    );
  }

  if (!canManage && geniusConnectionData?.connected) {
    return (
      <PosConnectPage>
        <PosConnectHeader
          title="Genius POS"
          description="Genius is connected for this restaurant."
          onBack={goBackToCatalog}
          backLabel={backTarget.label}
        />
        <GeniusStatusPanel status={geniusConnectionData} canManage={false} />
      </PosConnectPage>
    );
  }

  const mappingRows = discovered.length ? discovered : geniusConnectionData?.locations || [];
  const processingCopy = {
    test: {
      title: 'Testing your Genius connection',
      message:
        'Growlio is checking your Client ID and Client Secret. This can take a moment. Please keep this page open.',
      detail: 'There is no issue. We are verifying the keys before anything is saved.',
    },
    save: {
      title: 'Processing your Genius data',
      message:
        'This can take a few minutes. Growlio is connecting this location and fetching your sales and labor. Please keep this page open.',
      detail:
        'There is no issue. We are processing your data and will finish shortly.',
    },
    map: {
      title: 'Processing your Genius data',
      message:
        'This can take a few minutes. Growlio is mapping the location and fetching your sales and labor. Please keep this page open.',
      detail:
        'There is no issue. We are processing your data and will finish shortly.',
    },
    sync: {
      title: 'Fetching your Genius data',
      message:
        'This can take a few minutes. Growlio is updating sales and labor from Genius. Please keep this page open.',
      detail:
        'There is no issue. We are processing your data and will finish shortly.',
    },
  }[busyAction];

  return (
    <PosConnectPage>
      <PosConnectHeader
        title="Connect Genius POS"
        description="Enter the Genius Client ID and Client Secret. Growlio tests them immediately, then uses those keys to fetch sales and labor."
        onBack={goBackToCatalog}
        backLabel={backTarget.label}
      />
      <PosConnectStepper current={step} />
      {!processingCopy ? <PosConnectAlerts error={error} success={testMessage} /> : null}

      {processingCopy ? (
        <PosProcessingCard
          title={processingCopy.title}
          message={processingCopy.message}
          detail={processingCopy.detail}
        />
      ) : null}

      {!processingCopy && step === 0 && (
        <PosConnectCard
          title="What Genius needs from you"
          description="Have these two keys ready before you continue."
          footer={
            <Button type="primary" size="large" onClick={() => setStep(1)}>
              Enter credentials
            </Button>
          }
        >
          <PosInstructionList
            items={[
              'Client ID is the Genius Authentication / Partner Key.',
              'Client Secret is the Location API Key from Heartland Admin Portal: open the location, go to Integrations, choose API, save, then copy the API Key.',
              'Growlio tests both keys against Genius before saving them.',
              'After a successful test, Growlio maps the Genius location and imports sales and labor.',
            ]}
          />
        </PosConnectCard>
      )}

      {!processingCopy && step === 1 && (
        <PosConnectCard
          title="Enter Genius credentials"
          description="Test the keys first. Save stays locked until the connection succeeds."
          footer={
            <>
              <Button size="large" disabled={busy} onClick={() => setStep(0)}>
                Back
              </Button>
              <Button
                size="large"
                loading={busyAction === 'test'}
                disabled={busy}
                onClick={handleTest}
              >
                Test connection
              </Button>
              <Button
                type="primary"
                size="large"
                loading={busyAction === 'save'}
                onClick={handleSave}
                disabled={!tested || busy}
              >
                Save and continue
              </Button>
            </>
          }
        >
          <PosField
            label="Client ID"
            hint="This is the Genius Authentication / Partner Key."
          >
            <Input
              size="large"
              placeholder="Genius Client ID"
              value={clientId}
              onChange={(event) => {
                setClientId(event.target.value);
                setTested(false);
                setTestMessage('');
              }}
            />
          </PosField>
          <PosField
            label="Client Secret"
            hint="This is the Location API Key from Heartland Admin Portal."
          >
            <Input.Password
              size="large"
              placeholder="Genius Client Secret"
              value={clientSecret}
              onChange={(event) => {
                setClientSecret(event.target.value);
                setTested(false);
                setTestMessage('');
              }}
            />
          </PosField>
        </PosConnectCard>
      )}

      {!processingCopy && step === 2 && (
        <PosConnectCard
          title="Map Genius location"
          description="Match the Genius location to a Growlio location. One POS provider can be active per location."
          footer={
            <>
              <Button size="large" disabled={busy} onClick={() => setStep(3)}>
                Skip for now
              </Button>
              <Button
                type="primary"
                size="large"
                loading={busyAction === 'map'}
                disabled={busy}
                onClick={handleMap}
              >
                Save mapping
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {mappingRows.map((row) => (
              <div
                key={row.account_number}
                className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="mb-0 font-semibold text-gray-900">
                    {row.name || 'Genius location'}
                  </p>
                  <p className="mb-0 text-xs text-gray-500">Account {row.account_number}</p>
                </div>
                <Select
                  size="large"
                  className="w-full sm:w-72"
                  placeholder="Map to Growlio location"
                  value={mapping[row.account_number] || row.growlio_location_id}
                  onChange={(value) =>
                    setMapping((current) => ({
                      ...current,
                      [row.account_number]: value,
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

      {!processingCopy && step === 3 && (
        <div className="space-y-4">
          <GeniusStatusPanel
            status={geniusConnectionData}
            canManage={canManage}
            onRotate={() => setRotateOpen(true)}
            onDisconnect={handleDisconnect}
            onSync={handleSync}
            rotating={busy}
            disconnecting={busy}
            syncing={busy}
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
        title="Rotate Genius Client Secret"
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
        <p className="mb-3 text-gray-600">
          Paste the new Location API Key. Growlio will test it before saving.
        </p>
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

export default GeniusConnectWizard;
