import React, { useEffect, useMemo } from 'react';
import { Button, Card, Table, Typography, Spin, Alert, Tag } from 'antd';
import {
  CheckCircleOutlined,
  LinkOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import useStore from '../../../store/store';
import PageHeaderSection from '../../common/PageHeaderSection';
import {
  POS_CONNECT_FROM,
  getPosProviderRoute,
  isGeniusIntegration,
  isSquareIntegration,
  isToastIntegration,
  withPosConnectFrom,
} from '../../../utils/posProviderRouting';
import {
  isGeniusMappedForLocation,
  isToastMappedForLocation,
  primaryPickerProviders,
} from '../../../utils/posSyncRouting';
import { getPosPrimary, setPosPrimary } from '../../../services/posPrimaryApi';
import { mapGeniusLocation } from '../../../services/geniusPosApi';
import { mapToastLocation } from '../../../services/toastPosApi';

const { Text } = Typography;

const getPlanName = (plan) =>
  String(plan?.key || plan?.name || plan?.display_name || plan?.package_name || '')
    .trim()
    .toLowerCase();

const isPaidPosPlan = (planName) => planName.includes('grow') || planName.includes('pro');

const FALLBACK_SQUARE_INTEGRATION = {
  id: 'square-fallback',
  name: 'Square',
  slug: 'square',
  description: 'connect square',
  is_active: true,
  display_order: 1,
};

const PosIntegrationsPage = () => {
  const navigate = useNavigate();
  const integrations = useStore((s) => s.posIntegrations);
  const loading = useStore((s) => s.posIntegrationsLoading);
  const error = useStore((s) => s.posIntegrationsError);
  const fetchPosIntegrations = useStore((s) => s.fetchPosIntegrations);
  const clearPosIntegrationsError = useStore((s) => s.clearPosIntegrationsError);
  const squareStatus = useStore((s) => s.squareStatus);
  const squareLoading = useStore((s) => s.squareLoading);
  const checkSquareStatus = useStore((s) => s.checkSquareStatus);
  const toastStatus = useStore((s) => s.toastStatus);
  const toastLoading = useStore((s) => s.toastLoading);
  const toastConnectionData = useStore((s) => s.toastConnectionData);
  const checkToastStatus = useStore((s) => s.checkToastStatus);
  const geniusStatus = useStore((s) => s.geniusStatus);
  const geniusLoading = useStore((s) => s.geniusLoading);
  const geniusConnectionData = useStore((s) => s.geniusConnectionData);
  const checkGeniusStatus = useStore((s) => s.checkGeniusStatus);
  const selectedLocationId = useStore((s) => s.selectedLocationId);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const fetchCurrentSubscriptionDetails = useStore((s) => s.fetchCurrentSubscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const [showUpgradeRequired, setShowUpgradeRequired] = React.useState(false);
  const [isCheckingPlan, setIsCheckingPlan] = React.useState(false);
  const [latestPlanName, setLatestPlanName] = React.useState('');
  const [primaryProvider, setPrimaryProvider] = React.useState('');
  const [connectedProviders, setConnectedProviders] = React.useState([]);
  const [savingPrimary, setSavingPrimary] = React.useState(false);

  const restaurantId = localStorage.getItem('restaurant_id');
  const locationId = selectedLocationId || localStorage.getItem('selected_location_id');

  useEffect(() => {
    fetchPosIntegrations().catch(() => {
      // Error is stored in slice; keep page usable with Square fallback.
    });
  }, [fetchPosIntegrations]);

  useEffect(() => {
    let isMounted = true;

    if (restaurantId) {
      checkSquareStatus(restaurantId);
      checkToastStatus?.(restaurantId);
      checkGeniusStatus?.(restaurantId);
      if (locationId) {
        getPosPrimary(restaurantId, locationId)
          .then((data) => {
            setPrimaryProvider(data?.primary_provider || '');
            setConnectedProviders(data?.connected_providers || []);
          })
          .catch(() => {
            setPrimaryProvider('');
            setConnectedProviders([]);
          });
      }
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
  }, [restaurantId, locationId, squareStatus, toastStatus, geniusStatus, checkSquareStatus, checkToastStatus, checkGeniusStatus, fetchCurrentSubscriptionDetails]);

  const currentPlanName = latestPlanName || getPlanName(subscriptionDetails?.package || currentPackage);
  const canUsePosIntegrations = isPaidPosPlan(currentPlanName);
  const toastConnected =
    toastStatus === 'connected' ||
    isToastMappedForLocation(toastConnectionData, locationId) ||
    Boolean(toastConnectionData?.connected);
  const geniusConnected =
    geniusStatus === 'connected' ||
    isGeniusMappedForLocation(geniusConnectionData, locationId) ||
    Boolean(geniusConnectionData?.connected);
  const primaryProviders = primaryPickerProviders({
    connectedProviders,
    squareConnected: squareStatus === 'connected',
    toastConnected,
    geniusConnected,
  });

  const attachProviderToLocation = async (provider) => {
    if (provider === 'genius' && !isGeniusMappedForLocation(geniusConnectionData, locationId)) {
      const accountNumber = (geniusConnectionData?.locations || []).find(
        (row) => row?.account_number
      )?.account_number;
      if (!accountNumber) {
        throw new Error('Genius location is missing.');
      }
      await mapGeniusLocation({
        restaurant_id: restaurantId,
        account_number: accountNumber,
        growlio_location_id: locationId,
      });
      await checkGeniusStatus?.(restaurantId);
    }
    if (provider === 'toast' && !isToastMappedForLocation(toastConnectionData, locationId)) {
      const toastGuid = (toastConnectionData?.locations || []).find(
        (row) => row?.toast_restaurant_guid
      )?.toast_restaurant_guid;
      if (!toastGuid) {
        throw new Error('Toast location is missing.');
      }
      await mapToastLocation({
        restaurant_id: restaurantId,
        toast_restaurant_guid: toastGuid,
        growlio_location_id: locationId,
      });
      await checkToastStatus?.(restaurantId);
    }
  };

  const enhancedIntegrations = useMemo(() => {
    const list = Array.isArray(integrations) && integrations.length > 0
      ? integrations
      : [FALLBACK_SQUARE_INTEGRATION];

    return list.map((integration) => {
      let connectionStatus = 'not_connected';
      if (isSquareIntegration(integration) && squareStatus === 'connected') {
        connectionStatus = 'connected';
      } else if (isToastIntegration(integration) && toastConnected) {
        connectionStatus = 'connected';
      } else if (isGeniusIntegration(integration) && geniusConnected) {
        connectionStatus = 'connected';
      }
      return {
        ...integration,
        connectionStatus,
      };
    });
  }, [integrations, squareStatus, toastConnected, geniusConnected]);

  const connectedCount = enhancedIntegrations.filter(
    (integration) => integration.connectionStatus === 'connected'
  ).length;

  const handleManageIntegration = async (record) => {
    let allowed = canUsePosIntegrations;

    if (fetchCurrentSubscriptionDetails) {
      setIsCheckingPlan(true);
      try {
        const result = await fetchCurrentSubscriptionDetails(true);
        const fetchedPlanName = getPlanName(result?.data?.package || currentPackage);
        setLatestPlanName(fetchedPlanName);
        allowed = isPaidPosPlan(fetchedPlanName);
      } finally {
        setIsCheckingPlan(false);
      }
    }

    if (!allowed) {
      setShowUpgradeRequired(true);
      return;
    }

    const route = getPosProviderRoute(record);
    if (route) navigate(withPosConnectFrom(route, POS_CONNECT_FROM.POS_INTEGRATIONS));
  };

  const columns = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-orange-100 bg-orange-50 text-orange-600">
            <SafetyCertificateOutlined />
          </div>
          <div className="min-w-0">
            <Text strong className="block text-gray-900">
              {name}
            </Text>
            <Text type="secondary" className="text-xs">
              {record?.slug || 'POS provider'}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Description',
      dataIndex: 'description',
      key: 'description',
      render: (text) => <Text className="text-gray-600">{text || '-'}</Text>,
    },
    {
      title: 'Status',
      dataIndex: 'connectionStatus',
      key: 'connectionStatus',
      width: 170,
      render: (status) => {
        if (status === 'connected') {
          return (
            <Tag icon={<CheckCircleOutlined />} color="success" className="rounded-full px-3 py-1">
              Connected
            </Tag>
          );
        }
        return (
          <Tag color="default" className="rounded-full px-3 py-1">
            Not Connected
          </Tag>
        );
      },
    },
    {
      title: 'Action',
      key: 'action',
      width: 180,
      render: (_, record) => {
        const isConnected = record.connectionStatus === 'connected';

        return (
          <Button
            type={isConnected ? 'default' : 'primary'}
            icon={isConnected ? <RightOutlined /> : <LinkOutlined />}
            onClick={() => handleManageIntegration(record)}
            loading={isCheckingPlan || subscriptionDetailsLoading}
            className={
              isConnected
                ? 'border-orange-200 text-orange-600 hover:!border-orange-400 hover:!text-orange-600'
                : ''
            }
          >
            {isConnected ? 'Manage' : 'Connect'}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="p-4 md:p-6">
      <PageHeaderSection
        title="POS Integrations"
        description="Connect Square, Toast, and Genius. Choose one Primary POS for Close Out."
      />

      {error && (
        <Alert
          type="error"
          message={error}
          closable
          onClose={clearPosIntegrationsError}
          className="mb-4"
        />
      )}

      {showUpgradeRequired && (
        <Card className="mb-6 border border-orange-100 shadow-lg">
          <div className="flex flex-col gap-5 p-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-4">
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                <StarOutlined className="text-xl" />
              </div>
              <div>
                <h2 className="mb-2 text-xl font-semibold text-gray-900">Upgrade Required</h2>
                <p className="mb-0 max-w-3xl text-sm leading-6 text-gray-600">
                  This feature is not available on the Lite plan. Upgrade to the Grow or Pro plans
                  to unlock POS integrations, automation tools, advanced insights, more access to
                  LIO, and more powerful ways to simplify your restaurant operations.
                </p>
              </div>
            </div>
            <Button type="primary" size="large" onClick={() => navigate('/dashboard/pricing')}>
              Upgrade My Plan
            </Button>
          </div>
        </Card>
      )}

      {primaryProviders.length > 0 && (
        <Card className="mb-6 border border-gray-100 shadow-lg">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="mb-1 text-lg font-semibold text-gray-900">Primary POS for Close Out</h2>
              <p className="mb-0 text-sm text-gray-500">
                Only the Primary POS fills Close Out. Changing it does not overwrite existing Close Out days.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {primaryProviders.map((provider) => (
                <Button
                  key={provider}
                  type={primaryProvider === provider ? 'primary' : 'default'}
                  loading={savingPrimary}
                  onClick={async () => {
                    if (!restaurantId || !locationId || provider === primaryProvider) return;
                    setSavingPrimary(true);
                    try {
                      await attachProviderToLocation(provider);
                      const data = await setPosPrimary({
                        restaurantId,
                        locationId,
                        primaryProvider: provider,
                      });
                      setPrimaryProvider(data?.primary_provider || provider);
                      setConnectedProviders(data?.connected_providers || connectedProviders);
                    } catch (error) {
                      // Keep the current Primary POS if the save fails.
                    } finally {
                      setSavingPrimary(false);
                    }
                  }}
                >
                  {provider === 'square' ? 'Square' : provider === 'toast' ? 'Toast' : 'Genius'}
                </Button>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Card className="border border-gray-100 shadow-lg" bodyStyle={{ padding: 0 }}>
        <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="mb-1 text-lg font-semibold text-gray-900">Available POS Providers</h2>
            <p className="mb-0 text-sm text-gray-500">
              Connected providers can sync sales, payments, and restaurant operations data.
            </p>
          </div>
          <Tag
            color={connectedCount > 0 ? 'success' : 'default'}
            className="w-fit rounded-full px-3 py-1 text-sm"
          >
            {connectedCount} Connected
          </Tag>
        </div>

        <Spin spinning={loading}>
          <Table
            rowKey={(record) => record?.id || record?.slug || record?.name}
            columns={columns}
            dataSource={enhancedIntegrations}
            pagination={false}
            loading={(squareLoading || toastLoading || geniusLoading) && !loading}
            scroll={{ x: 760 }}
            locale={{ emptyText: 'No POS integrations found' }}
          />
        </Spin>
      </Card>
    </div>
  );
};

export default PosIntegrationsPage;
