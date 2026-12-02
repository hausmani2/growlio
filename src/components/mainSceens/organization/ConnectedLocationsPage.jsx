import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
  Popconfirm,
} from 'antd';
import {
  DownloadOutlined,
  EyeOutlined,
  MailOutlined,
  PlusOutlined,
  StopOutlined,
  DeleteOutlined,
  CloseCircleOutlined,
  CheckCircleOutlined,
  SwapOutlined,
  DashboardOutlined,
  ReloadOutlined,
  ShopOutlined,
} from '@ant-design/icons';
import { Navigate, useNavigate } from 'react-router-dom';
import { apiGet, apiPost } from '../../../utils/axiosInterceptors';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import useStore from '../../../store/store';
import {
  enterFranchiseReadOnlyView,
  isFranchiseReadOnlyView,
  setFranchiseViewLocationId,
} from '../../../utils/franchiseContext';
import {
  canManageOrganization,
  getActivePlan,
  isRestaurantOwnerFromUser,
} from '../../../utils/organizationAccess';

const { Text } = Typography;

const STATUS_COLORS = {
  invited: 'gold',
  joined: 'green',
  suspended: 'orange',
  cancelled: 'default',
};

const statusLabel = (s) => {
  const map = {
    complete: 'Complete',
    in_progress: 'In progress',
    not_started: 'Not started',
    not_available: '—',
  };
  return map[s] || s || '—';
};

const ConnectedLocationsPage = () => {
  const navigate = useNavigate();
  const { restaurantId, isOwner, loading: roleLoading } = useRestaurantRole();
  const user = useStore((s) => s.user);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const fetchLocations = useStore((s) => s.fetchLocations);
  const currentUserEmail = useStore((s) => (s.user?.email || '').trim().toLowerCase());
  const activePlan = useMemo(
    () => getActivePlan(subscriptionDetails, currentPackage),
    [subscriptionDetails, currentPackage]
  );
  const quickOwner = isRestaurantOwnerFromUser(user, restaurantId);
  const canUseNetwork = canManageOrganization(isOwner || quickOwner, activePlan);
  const accessPending =
    (subscriptionDetailsLoading && !activePlan) ||
    (roleLoading && !quickOwner && !isOwner);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRow, setDetailRow] = useState(null);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferRow, setTransferRow] = useState(null);
  const [form] = Form.useForm();
  const [transferForm] = Form.useForm();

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

  const load = useCallback(async () => {
    if (isFranchiseReadOnlyView()) return;
    if (!restaurantId || !canUseNetwork) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ restaurant_id: String(restaurantId) });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      if (planFilter) params.set('plan', planFilter);
      const response = await apiGet(`/restaurant_v2/franchise/network/?${params.toString()}`);
      const data = response?.data;
      setRows(Array.isArray(data?.results) ? data.results : []);
    } catch (err) {
      if (isFranchiseReadOnlyView()) return;
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.error ||
        'Failed to load connected locations.';
      message.error(typeof msg === 'string' ? msg : 'Failed to load connected locations.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [restaurantId, canUseNetwork, search, statusFilter, planFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (action, row) => {
    try {
      await apiPost(
        `/restaurant_v2/franchise/network/${row.id}/${action}/?restaurant_id=${restaurantId}`,
        { restaurant_id: restaurantId }
      );
      message.success(
        action === 'resend'
          ? 'Invite resent.'
          : action === 'cancel'
            ? 'Invite cancelled.'
            : action === 'suspend'
              ? 'Location suspended.'
              : action === 'unsuspend'
                ? 'Location reactivated.'
                : 'Removed from network.'
      );
      load();
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.error ||
        `Failed to ${action}.`;
      message.error(typeof msg === 'string' ? msg : `Failed to ${action}.`);
    }
  };

  const handleInvite = async (values) => {
    setInviteSubmitting(true);
    try {
      await apiPost('/restaurant_v2/franchise/network/invite/', {
        restaurant_id: restaurantId,
        location_name: values.location_name,
        contact_name: values.contact_name,
        email: values.email,
      });
      message.success('Invitation sent.');
      setInviteOpen(false);
      form.resetFields();
      load();
    } catch (err) {
      const data = err?.response?.data;
      const emailErr = Array.isArray(data?.email) ? data.email[0] : data?.email;
      const msg =
        (typeof emailErr === 'string' && emailErr) ||
        (typeof data?.detail === 'string' && data.detail) ||
        (typeof data?.error === 'string' && data.error) ||
        (typeof data === 'string' ? data : null) ||
        'Failed to send invite.';
      if (typeof emailErr === 'string' && emailErr) {
        form.setFields([{ name: 'email', errors: [emailErr] }]);
      }
      message.error(msg);
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleTransfer = async (values) => {
    try {
      await apiPost(`/restaurant_v2/franchise/network/${transferRow.id}/transfer-ownership/`, {
        restaurant_id: restaurantId,
        new_owner_email: values.new_owner_email,
        confirm: true,
        notes: values.notes || '',
      });
      message.success('Ownership transferred.');
      setTransferOpen(false);
      transferForm.resetFields();
      load();
    } catch (err) {
      const msg = err?.response?.data?.error || err?.response?.data?.detail || 'Transfer failed.';
      message.error(typeof msg === 'string' ? msg : 'Transfer failed.');
    }
  };

  const openFranchiseDashboard = async (row) => {
    if (!row.franchisee_restaurant_id || row.status !== 'joined') {
      message.warning('Only joined locations can be reviewed.');
      return;
    }
    const hqLocationId =
      useStore.getState().selectedLocationId || localStorage.getItem('selected_location_id');
    enterFranchiseReadOnlyView({
      homeRestaurantId: restaurantId,
      franchiseeRestaurantId: row.franchisee_restaurant_id,
      label: row.location_name,
      homeLocationId: hqLocationId,
    });
    try {
      useStore.getState().clearLocationScopedCaches?.();
      useStore.getState().setSelectedLocationId?.(null);
      const locs = await fetchLocations?.(row.franchisee_restaurant_id, true);
      const firstId = Array.isArray(locs) && locs[0]?.id ? locs[0].id : null;
      if (firstId) {
        setFranchiseViewLocationId(firstId);
        useStore.getState().setSelectedLocationId?.(firstId);
      }
      useStore.setState({
        restaurantId: String(row.franchisee_restaurant_id),
        locationsRestaurantId: String(row.franchisee_restaurant_id),
      });
    } catch (_) {
      /* ignore */
    }
    navigate('/dashboard/report-card');
    window.location.reload();
  };

  const handleExport = async () => {
    try {
      const params = new URLSearchParams({ restaurant_id: String(restaurantId) });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      if (planFilter) params.set('plan', planFilter);
      const response = await apiGet(`/restaurant_v2/franchise/network/export/?${params.toString()}`, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: response.headers?.['content-type'] || 'text/csv;charset=utf-8',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'connected_locations.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      message.error('Failed to export CSV.');
    }
  };

  const columns = useMemo(
    () => [
      { title: 'Location', dataIndex: 'location_name', key: 'location_name' },
      { title: 'Contact', dataIndex: 'contact_name', key: 'contact_name' },
      { title: 'Email', dataIndex: 'email', key: 'email' },
      {
        title: 'Status',
        dataIndex: 'status',
        key: 'status',
        render: (s) => <Tag color={STATUS_COLORS[s] || 'default'}>{(s || '').toUpperCase()}</Tag>,
      },
      {
        title: 'Plan',
        dataIndex: 'current_plan',
        key: 'current_plan',
        render: (p) => (p ? p.toUpperCase() : '—'),
      },
      {
        title: 'Budget setup',
        dataIndex: 'budget_setup_status',
        key: 'budget_setup_status',
        render: statusLabel,
      },
      {
        title: 'Food costing',
        dataIndex: 'food_costing_status',
        key: 'food_costing_status',
        render: statusLabel,
      },
      {
        title: 'Last login',
        dataIndex: 'last_login',
        key: 'last_login',
        render: (v) => (v ? new Date(v).toLocaleString() : '—'),
      },
      {
        title: 'POS',
        dataIndex: 'pos_connected',
        key: 'pos_connected',
        render: (v) => (v ? <Tag color="green">Connected</Tag> : <Tag>No</Tag>),
      },
      {
        title: 'Last closeout',
        dataIndex: 'last_daily_closeout',
        key: 'last_daily_closeout',
        render: (v) => v || '—',
      },
      {
        title: 'Actions',
        key: 'actions',
        fixed: 'right',
        width: 280,
        render: (_, row) => (
          <Space size="small" wrap>
            <Tooltip title="View details">
              <Button
                size="small"
                icon={<EyeOutlined />}
                onClick={() => {
                  setDetailRow(row);
                  setDetailOpen(true);
                }}
              />
            </Tooltip>
            {row.status === 'joined' && row.franchisee_restaurant_id && (
              <Tooltip title="Open dashboards (read-only)">
                <Button
                  size="small"
                  icon={<DashboardOutlined />}
                  onClick={() => openFranchiseDashboard(row)}
                />
              </Tooltip>
            )}
            {row.status === 'invited' && (
              <>
                <Tooltip title="Resend">
                  <Button size="small" icon={<MailOutlined />} onClick={() => runAction('resend', row)} />
                </Tooltip>
                <Popconfirm title="Cancel this invite?" onConfirm={() => runAction('cancel', row)}>
                  <Button size="small" icon={<CloseCircleOutlined />} danger />
                </Popconfirm>
              </>
            )}
            {row.status === 'joined' && (
              <Popconfirm title="Suspend this location?" onConfirm={() => runAction('suspend', row)}>
                <Button size="small" icon={<StopOutlined />} />
              </Popconfirm>
            )}
            {row.status === 'suspended' && (
              <Tooltip title="Reactivate">
                <Button
                  size="small"
                  icon={<CheckCircleOutlined />}
                  onClick={() => runAction('unsuspend', row)}
                />
              </Tooltip>
            )}
            {(row.status === 'joined' || row.status === 'suspended') && (
              <Tooltip title="Transfer ownership">
                <Button
                  size="small"
                  icon={<SwapOutlined />}
                  onClick={() => {
                    setTransferRow(row);
                    setTransferOpen(true);
                  }}
                />
              </Tooltip>
            )}
            {row.status !== 'cancelled' && (
              <Popconfirm title="Remove this link?" onConfirm={() => runAction('remove', row)}>
                <Button size="small" icon={<DeleteOutlined />} danger />
              </Popconfirm>
            )}
          </Space>
        ),
      },
    ],
    [restaurantId]
  );

  if (accessPending) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="flex min-h-[240px] items-center justify-center text-gray-500">
          Loading Connected Locations…
        </div>
      </Card>
    );
  }

  // Franchisees / non-Pro: Connected Locations is a Pro manage surface only.
  // Keep Overview (membership/promo) and Shared Food Costing as their own pages.
  if (!canUseNetwork) {
    return <Navigate to="/dashboard/my-organization" replace />;
  }

  return (
    <div className="space-y-6">
      <Card className="shadow-sm border border-gray-100">
        <div className="flex flex-col gap-3 border-b border-gray-100 pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 className="m-0 text-xl font-bold text-[#FF8132]">Connected Locations</h1>
            <p className="mb-0 mt-1 text-sm text-gray-600">
              Invite restaurants, manage connected accounts, and monitor performance across your
              organization.
            </p>
          </div>
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={load}>
              Refresh
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              Export CSV
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              className="!bg-[#FF8132] border-none"
              onClick={() => setInviteOpen(true)}
            >
              Invite Location
            </Button>
          </Space>
        </div>

        <div className="grid gap-4 border-b border-gray-100 py-4 sm:grid-cols-3">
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

        <div className="mt-4 flex flex-col gap-3 md:flex-row">
          <Input.Search
            allowClear
            placeholder="Search location, contact, email"
            onSearch={(v) => setSearch(v || '')}
            onChange={(e) => {
              if (!e.target.value) setSearch('');
            }}
            className="md:max-w-xs"
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            className="md:w-40"
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active (joined)' },
              { value: 'invited', label: 'Invited' },
              { value: 'joined', label: 'Joined' },
              { value: 'suspended', label: 'Suspended' },
            ]}
          />
          <Select
            allowClear
            placeholder="Plan"
            value={planFilter || undefined}
            onChange={(v) => setPlanFilter(v || '')}
            className="md:w-36"
            options={[
              { value: 'lite', label: 'Lite' },
              { value: 'grow', label: 'Grow' },
              { value: 'pro', label: 'Pro' },
            ]}
          />
        </div>

        <Table
          className="mt-4"
          rowKey="id"
          columns={columns}
          dataSource={rows}
          loading={loading}
          scroll={{ x: 1600 }}
          pagination={{ pageSize: 20 }}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center py-10 text-gray-500">
                <ShopOutlined className="mb-3 text-3xl text-gray-300" />
                <p className="mb-1 text-base font-semibold text-gray-900">No connected locations yet</p>
                <p className="mb-0 text-sm">Invite your first location to get started.</p>
              </div>
            ),
          }}
        />
      </Card>

      <Modal title="Invite location" open={inviteOpen} onCancel={() => setInviteOpen(false)} footer={null} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handleInvite}>
          <Form.Item name="location_name" label="Location name" rules={[{ required: true }]}>
            <Input placeholder="Downtown Store #12" />
          </Form.Item>
          <Form.Item name="contact_name" label="Contact name" rules={[{ required: true }]}>
            <Input placeholder="Jane Franchisee" />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true },
              { type: 'email' },
              {
                validator: (_, value) => {
                  const inviteEmail = (value || '').trim().toLowerCase();
                  if (inviteEmail && currentUserEmail && inviteEmail === currentUserEmail) {
                    return Promise.reject(
                      new Error('You cannot invite your own email to connected locations.')
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input placeholder="owner@location.com" />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={inviteSubmitting} className="!bg-[#FF8132] border-none">
              Send invite
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        title="Transfer franchisee ownership"
        open={transferOpen}
        onCancel={() => setTransferOpen(false)}
        footer={null}
        destroyOnClose
      >
        <p className="mb-3 text-sm text-gray-600">
          Transfer primary ownership of the linked restaurant to an existing Growlio user. The
          connected-location link stays on the same restaurant.
        </p>
        <Form form={transferForm} layout="vertical" onFinish={handleTransfer}>
          <Form.Item
            name="new_owner_email"
            label="New owner email"
            rules={[{ required: true }, { type: 'email' }]}
          >
            <Input placeholder="newowner@example.com" />
          </Form.Item>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={2} />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button type="primary" htmlType="submit" danger>
              Confirm transfer
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        title="Location details"
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={[
          <Button key="close" onClick={() => setDetailOpen(false)}>
            Close
          </Button>,
        ]}
      >
        {detailRow && (
          <div className="space-y-2 text-sm text-gray-700">
            <div>
              <Text strong>Location:</Text> {detailRow.location_name}
            </div>
            <div>
              <Text strong>Contact:</Text> {detailRow.contact_name}
            </div>
            <div>
              <Text strong>Email:</Text> {detailRow.email}
            </div>
            <div>
              <Text strong>Status:</Text> {detailRow.status}
            </div>
            <div>
              <Text strong>Plan:</Text> {detailRow.current_plan || '—'}
            </div>
            <div>
              <Text strong>Budget setup:</Text> {statusLabel(detailRow.budget_setup_status)}
            </div>
            <div>
              <Text strong>Food costing:</Text> {statusLabel(detailRow.food_costing_status)}
            </div>
            <div>
              <Text strong>POS connected:</Text> {detailRow.pos_connected ? 'Yes' : 'No'}
            </div>
            <div>
              <Text strong>Last daily closeout:</Text> {detailRow.last_daily_closeout || '—'}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ConnectedLocationsPage;
