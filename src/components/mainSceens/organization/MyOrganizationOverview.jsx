import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Spin, Table, Tag } from 'antd';
import {
  BankOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  EnvironmentOutlined,
  FileTextOutlined,
  RightOutlined,
  ShopOutlined,
  TeamOutlined,
  LineChartOutlined,
  ClockCircleOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { apiGet } from '../../../utils/axiosInterceptors';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import useStore from '../../../store/store';
import {
  canManageOrganization,
  getActivePlan,
  isRestaurantOwnerFromUser,
} from '../../../utils/organizationAccess';

const UPGRADE_FEATURES = [
  {
    icon: <ShopOutlined />,
    title: 'Unlimited Locations',
    detail: 'Manage all your restaurants under one account.',
  },
  {
    icon: <TeamOutlined />,
    title: 'Connect Your Franchisees',
    detail: 'Invite independently operated restaurants to join your organization for free.',
  },
  {
    icon: <LineChartOutlined />,
    title: 'Monitor Location Performance',
    detail: 'Review budgets, profitability, food costs and daily performance without separate logins.',
  },
  {
    icon: <FileTextOutlined />,
    title: 'Share Food Costing',
    detail: 'Create ingredients, recipes and menu costing once and share them across your locations.',
  },
  {
    icon: <ClockCircleOutlined />,
    title: 'Track Location Activity',
    detail: 'See who has joined, last logged in and completed their daily closeouts.',
  },
];

const STATUS_COLORS = {
  invited: 'gold',
  joined: 'green',
  suspended: 'orange',
  cancelled: 'default',
};

export const MembershipCard = ({ membership, onShared }) => {
  const since = membership.joined_at
    ? new Date(membership.joined_at).toLocaleDateString(undefined, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <div className="space-y-6">
      <Card className="shadow-sm border border-gray-100 overflow-hidden">
        <div className="border-b border-gray-100 pb-4">
          <h1 className="m-0 text-xl font-bold text-[#FF8132]">My Organization</h1>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            Your membership in the organization that invited this location.
          </p>
        </div>

        <div className="mt-5 rounded-2xl border border-orange-100 bg-gradient-to-br from-orange-50 via-white to-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#FF8132]">
                You are connected to
              </p>
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF8132] text-white shadow-sm">
                  <BankOutlined className="text-base" />
                </span>
                <h2 className="m-0 text-2xl font-semibold text-gray-900">
                  {membership.franchisor_name}
                </h2>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 ring-1 ring-emerald-100">
              <CheckCircleFilled className="text-xs" />
              Connected
            </span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {membership.location_label ? (
              <div className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#FF8132]">
                  <EnvironmentOutlined />
                </span>
                <div>
                  <p className="mb-0 text-xs uppercase tracking-wide text-gray-500">Location</p>
                  <p className="mb-0 mt-0.5 text-sm font-medium text-gray-900">
                    {membership.location_label}
                  </p>
                </div>
              </div>
            ) : null}
            {since ? (
              <div className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#FF8132]">
                  <CalendarOutlined />
                </span>
                <div>
                  <p className="mb-0 text-xs uppercase tracking-wide text-gray-500">Member since</p>
                  <p className="mb-0 mt-0.5 text-sm font-medium text-gray-900">{since}</p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="shadow-sm border border-gray-100">
        <div className="border-b border-gray-100 pb-4">
          <h2 className="m-0 text-xl font-bold text-[#FF8132]">Shared Food Costing</h2>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            View food costing and recipes shared by your organization.
          </p>
        </div>
        <button
          type="button"
          onClick={onShared}
          className="mt-4 flex w-full items-center gap-4 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4 text-left transition hover:border-orange-200 hover:bg-orange-50/50"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-lg text-[#FF8132]">
            <FileTextOutlined />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-gray-900">Open shared packages</span>
            <span className="mt-0.5 block text-sm text-gray-500">
              Ingredients, recipes and menu costing from{' '}
              {membership.franchisor_name || 'your organization'}.
            </span>
          </span>
          <RightOutlined className="text-gray-400" />
        </button>
      </Card>
    </div>
  );
};

const UpgradePromo = () => {
  const navigate = useNavigate();
  return (
    <Card className="shadow-sm border border-gray-100">
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="m-0 text-2xl font-semibold text-gray-900">My Organization</h1>
          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
            Pro feature
          </span>
        </div>
        <p className="mb-0 mt-2 text-sm text-gray-500">Manage all your restaurants from one place.</p>
      </div>

      <div className="mb-8 rounded-2xl border border-gray-100 bg-gray-50 px-6 py-8">
        <div className="mx-auto flex max-w-md flex-col items-center">
          <div className="rounded-xl bg-[#FF8132] px-4 py-2 text-sm font-semibold text-white shadow-sm">
            <BankOutlined className="mr-2" />
            Your Organization
          </div>
          <div className="my-3 h-8 w-px border-l border-dashed border-gray-300" />
          <div className="grid w-full grid-cols-3 gap-3">
            {['Location 1', 'Location 2', 'Location 3'].map((label) => (
              <div
                key={label}
                className="rounded-xl border border-dashed border-gray-300 bg-white px-2 py-3 text-center text-xs font-medium text-gray-600"
              >
                <ShopOutlined className="mb-1 block text-base text-gray-400" />
                {label}
              </div>
            ))}
          </div>
        </div>
      </div>

      <h2 className="m-0 text-xl font-semibold text-gray-900">One organization. Every location.</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-600">
        Whether you're managing multiple restaurants or an entire franchise system, Growlio Pro gives
        you the visibility and tools to help every location succeed.
      </p>

      <div className="mt-6 space-y-4">
        {UPGRADE_FEATURES.map((feature) => (
          <div key={feature.title} className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#FF8132]">
              {feature.icon}
            </span>
            <span>
              <span className="block font-semibold text-gray-900">{feature.title}</span>
              <span className="block text-sm text-gray-500">{feature.detail}</span>
            </span>
          </div>
        ))}
      </div>

      <Button
        type="primary"
        size="large"
        className="mt-8 !bg-[#FF8132] border-none"
        onClick={() => navigate('/dashboard/pricing')}
      >
        Upgrade to Growlio Pro
      </Button>
    </Card>
  );
};

const formatDate = (value) => {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
};

const ProOverview = ({ restaurantId }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!restaurantId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await apiGet(
        `/restaurant_v2/franchise/network/?restaurant_id=${restaurantId}`
      );
      const data = response?.data;
      setRows(Array.isArray(data?.results) ? data.results : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    load();
  }, [load]);

  const stats = useMemo(() => {
    const connected = rows.filter((r) => r.status === 'joined').length;
    const pending = rows.filter((r) => r.status === 'invited').length;
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const active = rows.filter((r) => {
      if (r.status !== 'joined' || !r.last_login) return false;
      return new Date(r.last_login).getTime() >= weekAgo;
    }).length;
    return { connected, pending, active };
  }, [rows]);

  const columns = useMemo(
    () => [
      { title: 'Location', dataIndex: 'location_name', key: 'location_name' },
      {
        title: 'Status',
        dataIndex: 'status',
        key: 'status',
        render: (status) => (
          <Tag color={STATUS_COLORS[status] || 'default'} className="capitalize">
            {status || '—'}
          </Tag>
        ),
      },
      {
        title: 'Plan',
        dataIndex: 'current_plan',
        key: 'current_plan',
        render: (plan) => plan || '—',
      },
      {
        title: 'Last login',
        dataIndex: 'last_login',
        key: 'last_login',
        render: (value) => formatDate(value),
      },
      {
        title: 'Last closeout',
        dataIndex: 'last_daily_closeout',
        key: 'last_daily_closeout',
        render: (value) => formatDate(value),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <Card className="shadow-sm border border-gray-100">
        <div className="flex flex-col gap-3 border-b border-gray-100 pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 className="m-0 text-2xl font-semibold text-gray-900">My Organization</h1>
            <p className="mb-0 mt-2 text-sm text-gray-500">
              Manage, monitor and support all your restaurants from one place.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="primary"
              icon={<ShopOutlined />}
              className="!bg-[#FF8132] border-none"
              onClick={() => navigate('/dashboard/my-organization/connected-locations')}
            >
              Connected Locations
            </Button>
            <Button
              icon={<FileTextOutlined />}
              onClick={() => navigate('/dashboard/my-organization/shared-food-costing')}
            >
              Shared Food Costing
            </Button>
          </div>
        </div>

        <div className="grid gap-4 py-4 sm:grid-cols-3">
          <div>
            <p className="mb-0 text-xs uppercase tracking-wide text-gray-500">Connected Locations</p>
            <p className="mb-0 mt-1 text-2xl font-semibold text-gray-900">{stats.connected}</p>
          </div>
          <div>
            <p className="mb-0 text-xs uppercase tracking-wide text-gray-500">Pending Invitations</p>
            <p className="mb-0 mt-1 text-2xl font-semibold text-gray-900">{stats.pending}</p>
          </div>
          <div>
            <p className="mb-0 text-xs uppercase tracking-wide text-gray-500">Active in Last 7 Days</p>
            <p className="mb-0 mt-1 text-2xl font-semibold text-gray-900">{stats.active}</p>
          </div>
        </div>
      </Card>

      <Card className="shadow-sm border border-gray-100">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="m-0 text-lg font-semibold text-gray-900">Location comparison</h2>
            <p className="mb-0 mt-1 text-sm text-gray-500">
              Organization-wide activity across your connected locations.
            </p>
          </div>
          <Button
            type="link"
            className="!px-0 !text-[#FF8132]"
            onClick={() => navigate('/dashboard/my-organization/connected-locations')}
          >
            Manage locations
          </Button>
        </div>
        <Table
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          pagination={false}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center py-10 text-gray-500">
                <ShopOutlined className="mb-3 text-3xl text-gray-300" />
                <p className="mb-1 text-base font-semibold text-gray-900">No connected locations yet</p>
                <p className="mb-4 text-sm">Invite your first location to get started.</p>
                <Button
                  type="primary"
                  className="!bg-[#FF8132] border-none"
                  onClick={() => navigate('/dashboard/my-organization/connected-locations')}
                >
                  Invite Location
                </Button>
              </div>
            ),
          }}
        />
      </Card>
    </div>
  );
};

const MyOrganizationOverview = () => {
  const navigate = useNavigate();
  const { restaurantId, isOwner, loading: roleLoading } = useRestaurantRole();
  const user = useStore((s) => s.user);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const activePlan = useMemo(
    () => getActivePlan(subscriptionDetails, currentPackage),
    [subscriptionDetails, currentPackage]
  );
  const quickOwner = isRestaurantOwnerFromUser(user, restaurantId);
  const canManage = canManageOrganization(isOwner || quickOwner, activePlan);
  const [membership, setMembership] = useState(null);
  const [loading, setLoading] = useState(!canManage);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // Pro managers skip membership; Overview goes straight to network stats.
      if (!restaurantId || canManage) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await apiGet(
          `/restaurant_v2/franchise/network/membership/?restaurant_id=${restaurantId}`
        );
        if (!cancelled) setMembership(res?.data?.connected ? res.data : null);
      } catch {
        if (!cancelled) setMembership(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantId, canManage]);

  if (canManage) {
    return <ProOverview restaurantId={restaurantId} />;
  }

  const accessPending =
    loading ||
    (roleLoading && !quickOwner && !isOwner) ||
    (subscriptionDetailsLoading && !activePlan);

  if (accessPending) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="flex min-h-[240px] items-center justify-center">
          <Spin tip="Loading My Organization…" />
        </div>
      </Card>
    );
  }

  if (membership?.connected) {
    return (
      <MembershipCard
        membership={membership}
        onShared={() => navigate('/dashboard/my-organization/shared-food-costing')}
      />
    );
  }

  return <UpgradePromo />;
};

export default MyOrganizationOverview;
