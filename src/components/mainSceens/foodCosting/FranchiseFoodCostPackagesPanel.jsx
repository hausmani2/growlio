import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Modal, Space, Table, Tag, Typography, message } from 'antd';
import {
  CalculatorOutlined,
  CheckCircleOutlined,
  FileTextOutlined,
  LockOutlined,
  RiseOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiGet, apiPost } from '../../../utils/axiosInterceptors';
import { isFranchiseReadOnlyView } from '../../../utils/franchiseContext';

const { Text, Title, Paragraph } = Typography;

const permissionLabel = (mode, row) =>
  row?.permission_label ||
  (mode === 'view_only'
    ? 'View Only'
    : mode === 'organization_controlled'
      ? 'Organization Controlled'
      : 'Copy & Customize');

export const useSharedFoodCostPackages = (restaurantId) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [membership, setMembership] = useState(null);
  const readOnly = isFranchiseReadOnlyView();

  const load = useCallback(async () => {
    if (!restaurantId || readOnly) {
      setRows([]);
      setMembership(null);
      return [];
    }
    try {
      const ownIds = JSON.parse(sessionStorage.getItem('franchise_own_restaurant_ids') || '[]');
      if (Array.isArray(ownIds) && ownIds.map(String).includes(String(restaurantId))) {
        setRows([]);
        setMembership(null);
        return [];
      }
    } catch {
      /* fall through */
    }

    setLoading(true);
    try {
      const [membershipRes, packagesRes] = await Promise.all([
        apiGet(
          `/restaurant_v2/franchise/network/membership/?restaurant_id=${restaurantId}`
        ).catch(() => ({ data: null })),
        apiGet(
          `/restaurant_v2/franchise/food-costing/packages/?restaurant_id=${restaurantId}&as=franchisee`
        ).catch(() => ({ data: { results: [] } })),
      ]);
      const connected = membershipRes?.data?.connected ? membershipRes.data : null;
      const packages = Array.isArray(packagesRes?.data?.results)
        ? packagesRes.data.results
        : [];
      setMembership(connected);
      setRows(connected ? packages : []);
      return connected ? packages : [];
    } catch {
      setMembership(null);
      setRows([]);
      return [];
    } finally {
      setLoading(false);
    }
  }, [restaurantId, readOnly]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    rows,
    loading,
    membership,
    hasSharedPackages: rows.length > 0,
    reload: load,
    readOnly,
  };
};

const PackagePreviewModal = ({ viewPayload, onClose }) => (
  <Modal
    title={viewPayload?.name || 'Shared Food Costing'}
    open={!!viewPayload}
    onCancel={onClose}
    footer={[
      <Button key="close" onClick={onClose}>
        Close
      </Button>,
    ]}
    width={720}
  >
    {viewPayload ? (
      <div className="max-h-96 space-y-2 overflow-auto text-sm">
        {viewPayload.description ? <div>{viewPayload.description}</div> : null}
        <div>
          <Text strong>Ingredients:</Text>{' '}
          {(viewPayload.payload?.ingredients || []).length}
        </div>
        <div>
          <Text strong>Prep items:</Text>{' '}
          {(viewPayload.payload?.house_made_recipes || []).length}
        </div>
        <div>
          <Text strong>Menu items:</Text>{' '}
          {(viewPayload.payload?.menu_items || []).length}
        </div>
        <ul className="list-disc pl-5">
          {(viewPayload.payload?.menu_items || []).slice(0, 20).map((m) => (
            <li key={m.source_id || m.name}>{m.name}</li>
          ))}
        </ul>
      </div>
    ) : null}
  </Modal>
);

export const importSharedPackage = async ({
  row,
  restaurantId,
  locationId,
  confirmOverwrite = false,
  onSuccess,
}) => {
  try {
    await apiPost(`/restaurant_v2/franchise/food-costing/packages/${row.id}/copy/`, {
      restaurant_id: restaurantId,
      location_id: locationId,
      confirm_overwrite: confirmOverwrite,
    });
    message.success('Food costing imported into your restaurant.');
    onSuccess?.();
  } catch (err) {
    const data = err?.response?.data;
    if (data?.requires_confirmation && !confirmOverwrite) {
      Modal.confirm({
        title: 'Overwrite existing food costing?',
        content:
          data?.error ||
          'This location already has customized food costing. Continue to overwrite matching items?',
        okText: 'Overwrite & Import',
        okButtonProps: { danger: true },
        onOk: () =>
          importSharedPackage({
            row,
            restaurantId,
            locationId,
            confirmOverwrite: true,
            onSuccess,
          }),
      });
      return;
    }
    const msg = data?.error || data?.detail || 'Import failed.';
    message.error(typeof msg === 'string' ? msg : 'Import failed.');
  }
};

const LITE_UNLOCK_BENEFITS = [
  {
    icon: <FileTextOutlined className="text-[#FF8132]" />,
    title: 'Access Shared Food Costing',
    body: 'Use ingredients, recipes and menu costing provided by your organization.',
  },
  {
    icon: <CalculatorOutlined className="text-[#FF8132]" />,
    title: 'Know Your True Food Costs',
    body: 'Understand exactly what it costs to prepare each menu item.',
  },
  {
    icon: <RiseOutlined className="text-[#FF8132]" />,
    title: 'Improve Your Menu Profitability',
    body: 'Identify your most profitable items and opportunities to improve margins.',
  },
  {
    icon: <StarOutlined className="text-[#FF8132]" />,
    title: 'Get Insights from LIO',
    body: 'Discover opportunities to reduce food costs and increase profits.',
  },
];

/** Lite Menu Intelligence gate when organization has shared food costing. */
export const SharedFoodCostingLiteUpgrade = ({
  restaurantId,
  planName = 'lite',
  packages = [],
  loading = false,
}) => {
  const navigate = useNavigate();
  const planLabel = planName
    ? `${planName.charAt(0).toUpperCase()}${planName.slice(1)} Plan`
    : 'Lite Plan';

  return (
    <div className="p-2 md:p-4">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-bold text-[#FF8132] md:text-3xl">Menu Intelligence</h1>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            Understand your menu. Improve your margins. Grow your profits.
          </p>
        </div>
        <Tag className="!m-0 w-fit rounded-full border-orange-200 bg-orange-50 px-3 py-1 text-orange-700">
          {planLabel}
        </Tag>
      </div>

      <div
        className={`mb-4 rounded-2xl border border-orange-100 bg-white p-4 sm:p-5 shadow-sm ${
          loading ? 'opacity-70' : ''
        }`}
      >
        <div className="mb-4 flex gap-3 rounded-xl border border-orange-100 bg-orange-50 px-4 py-3">
          <FileTextOutlined className="mt-0.5 text-xl text-[#FF8132]" />
          <div>
            <Text strong className="text-[#FF8132]">
              Your Organization Has Shared Food Costing!
            </Text>
            <p className="mb-0 mt-1 text-sm text-gray-600">
              Get a head start with ingredients, recipes and menu costing already prepared by your
              organization. Upgrade to Growlio Grow to import them into this location.
            </p>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-3 ${
            packages.length >= 3 ? 'md:grid-cols-3' : packages.length === 2 ? 'md:grid-cols-2' : ''
          }`}
        >
          {(packages.length ? packages : [{ id: 'empty', name: 'Shared Food Costing' }]).map(
            (row) => (
              <div
                key={row.id}
                className="flex h-full flex-col rounded-xl border border-gray-100 bg-gray-50/80 p-4"
              >
                <p className="m-0 mb-3 text-base font-semibold text-gray-900">
                  {row.name || 'Shared Food Costing'}
                </p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600">
                    <CheckCircleOutlined />
                    Ready to Import
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sm text-gray-500">
                    <LockOutlined />
                    Upgrade Required
                  </span>
                </div>
              </div>
            )
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center bg-gradient-to-br from-[#FFF8F1] to-white p-6 sm:p-8">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-100">
              <LockOutlined className="text-3xl text-[#FF8132]" />
            </div>
            <Title level={3} className="!mb-2 !text-gray-900">
              Your Food Costing Is Ready. Let&apos;s Put It to Work.
            </Title>
            <Paragraph className="mb-6 text-gray-600">
              Your organization has already done the work. Upgrade to Growlio Grow to unlock your
              shared food costing and start managing your menu profitability.
            </Paragraph>
            <Button
              type="primary"
              size="large"
              className="!h-12 w-full max-w-sm !bg-[#FF8132] hover:!bg-[#EB5B00] border-none font-semibold"
              onClick={() => navigate('/dashboard/pricing')}
            >
              Upgrade to Growlio Grow
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-orange-50 p-6 sm:grid-cols-2 sm:p-8 lg:border-l lg:border-t-0">
            {LITE_UNLOCK_BENEFITS.map((item) => (
              <div key={item.title} className="flex gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                  {item.icon}
                </div>
                <div>
                  <Text strong className="text-gray-900">
                    {item.title}
                  </Text>
                  <p className="mb-0 mt-1 text-sm leading-relaxed text-gray-600">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Grow/Pro panel: clearer Shared Food Costing import UI for networked locations.
 */
const FranchiseFoodCostPackagesPanel = ({
  restaurantId,
  locationId,
  packages: packagesProp,
  loading: loadingProp,
  onImported,
}) => {
  const loadOwn = packagesProp === undefined;
  const shared = useSharedFoodCostPackages(loadOwn ? restaurantId : null);
  const rows = loadOwn ? shared.rows : packagesProp || [];
  const loading = loadingProp ?? (loadOwn ? shared.loading : false);
  const [viewPayload, setViewPayload] = useState(null);

  if (isFranchiseReadOnlyView() || !restaurantId || rows.length === 0) {
    return null;
  }

  const canImportRow = (row) =>
    row.allowed_mode === 'copy_customize' && !row.already_copied;

  return (
    <Card className="mb-4 border border-orange-200 bg-orange-50/50 shadow-sm">
      <div className="mb-4 flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100">
          <FileTextOutlined className="text-lg text-[#FF8132]" />
        </div>
        <div>
          <Text strong className="text-[#FF8132]">
            Shared Food Costing
          </Text>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            Your organization has shared food costing with you. Save time by using their existing
            ingredients, recipes and menu costing.
          </p>
        </div>
      </div>

      <Table
        rowKey="id"
        size="middle"
        loading={loading}
        pagination={false}
        dataSource={rows}
        columns={[
          { title: 'Food Costing Name', dataIndex: 'name' },
          {
            title: 'Permissions',
            dataIndex: 'allowed_mode',
            render: (m, row) => permissionLabel(m, row),
          },
          {
            title: 'Import Status',
            dataIndex: 'already_copied',
            render: (v) =>
              v ? <Tag color="green">Imported</Tag> : <Tag>Not Imported</Tag>,
          },
          {
            title: 'Actions',
            key: 'actions',
            render: (_, row) => (
              <Space wrap>
                <Button
                  onClick={async () => {
                    const res = await apiGet(
                      `/restaurant_v2/franchise/food-costing/packages/${row.id}/?restaurant_id=${restaurantId}`
                    );
                    setViewPayload(res?.data);
                  }}
                >
                  View Food Costing
                </Button>
                {canImportRow(row) ? (
                  <Button
                    type="primary"
                    className="!bg-[#FF8132] border-none"
                    onClick={() =>
                      importSharedPackage({
                        row,
                        restaurantId,
                        locationId,
                        onSuccess: () => {
                          if (loadOwn) shared.reload?.();
                          onImported?.();
                        },
                      })
                    }
                  >
                    Import & Customize
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />

      <PackagePreviewModal viewPayload={viewPayload} onClose={() => setViewPayload(null)} />
    </Card>
  );
};

export default FranchiseFoodCostPackagesPanel;
