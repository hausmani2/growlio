import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
  Popconfirm,
  Spin,
} from 'antd';
import { PlusOutlined, FileTextOutlined } from '@ant-design/icons';
import { Navigate } from 'react-router-dom';
import { apiGet, apiPost } from '../../../utils/axiosInterceptors';
import useRestaurantRole from '../../../hooks/useRestaurantRole';
import useStore from '../../../store/store';
import { isFranchiseReadOnlyView } from '../../../utils/franchiseContext';
import {
  canManageOrganization,
  getActivePlan,
  isRestaurantOwnerFromUser,
} from '../../../utils/organizationAccess';

const { Text, Paragraph } = Typography;

const PERMISSION_OPTIONS = [
  {
    value: 'view_only',
    label: 'View Only',
    hint: 'Locations can view your shared food costing but cannot copy or change it.',
  },
  {
    value: 'copy_customize',
    label: 'Copy & Customize',
    hint: 'Locations can copy your food costing into their own account and customize it to reflect their local costs.',
  },
  {
    value: 'organization_controlled',
    label: 'Organization Controlled',
    hint: 'Your organization remains the source of truth. Locations can view the shared food costing but cannot customize it independently.',
  },
];

const modeLabel = (mode) =>
  PERMISSION_OPTIONS.find((opt) => opt.value === mode)?.label ||
  (mode === 'view_only' ? 'View Only' : mode === 'organization_controlled' ? 'Organization Controlled' : 'Copy & Customize');

const modeHint = (mode) =>
  PERMISSION_OPTIONS.find((opt) => opt.value === mode)?.hint || '';

const money = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return `$${n.toFixed(2)}`;
};

const qtyLabel = (quantity, unit) => {
  if (quantity === null || quantity === undefined || quantity === '') return unit || '—';
  const n = Number(quantity);
  const q = Number.isNaN(n) ? String(quantity) : String(n);
  return unit ? `${q} ${unit}` : q;
};

const PackageViewModal = ({ packageData, open, onClose }) => {
  const payload = packageData?.payload || {};
  const ingredients = Array.isArray(payload.ingredients) ? payload.ingredients : [];
  const houseMades = Array.isArray(payload.house_made_recipes) ? payload.house_made_recipes : [];
  const menuItems = Array.isArray(payload.menu_items) ? payload.menu_items : [];

  const ingredientNameById = useMemo(() => {
    const map = {};
    ingredients.forEach((ing) => {
      if (ing?.source_id != null) map[ing.source_id] = ing.name || `Ingredient #${ing.source_id}`;
    });
    houseMades.forEach((hm) => {
      if (hm?.source_id != null) map[`hm-${hm.source_id}`] = hm.name || `Prep #${hm.source_id}`;
    });
    return map;
  }, [ingredients, houseMades]);

  const resolveLineName = (line) => {
    if (line?.house_made_source_id) {
      return ingredientNameById[`hm-${line.house_made_source_id}`] || `Prep #${line.house_made_source_id}`;
    }
    if (line?.ingredient_source_id) {
      return ingredientNameById[line.ingredient_source_id] || `Ingredient #${line.ingredient_source_id}`;
    }
    return '—';
  };

  return (
    <Modal
      open={open}
      title={packageData?.name || 'Shared Food Costing'}
      onCancel={onClose}
      footer={
        <Button type="primary" className="!bg-[#FF8132] border-none" onClick={onClose}>
          Close
        </Button>
      }
      width={860}
      destroyOnClose
    >
      {packageData?.description ? (
        <p className="mb-4 text-sm text-gray-600">{packageData.description}</p>
      ) : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <Tag color={packageData?.allowed_mode === 'copy_customize' ? 'blue' : 'default'}>
          {modeLabel(packageData?.allowed_mode)}
        </Tag>
        <Tag>{ingredients.length} ingredients</Tag>
        <Tag>{houseMades.length} prep recipes</Tag>
        <Tag>{menuItems.length} menu items</Tag>
      </div>

      <div className="space-y-6 max-h-[65vh] overflow-auto pr-1">
        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Ingredients
          </h3>
          <Table
            size="small"
            rowKey={(r) => `ing-${r.source_id}`}
            pagination={false}
            dataSource={ingredients}
            locale={{ emptyText: 'No ingredients in this package.' }}
            columns={[
              { title: 'Name', dataIndex: 'name' },
              { title: 'Category', dataIndex: 'category', render: (v) => v || '—' },
              {
                title: 'Purchase unit',
                render: (_, row) => row.purchase_unit_label || row.standardized_unit || '—',
              },
              {
                title: 'Cost / unit',
                dataIndex: 'cost_per_standardized_unit',
                render: (v) => money(v),
              },
            ]}
          />
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Prep / house-made
          </h3>
          <Table
            size="small"
            rowKey={(r) => `hm-${r.source_id}`}
            pagination={false}
            dataSource={houseMades}
            locale={{ emptyText: 'No prep recipes in this package.' }}
            columns={[
              { title: 'Name', dataIndex: 'name' },
              {
                title: 'Batch yield',
                render: (_, row) => qtyLabel(row.batch_yield_qty, row.batch_yield_unit),
              },
              {
                title: 'Lines',
                render: (_, row) =>
                  Array.isArray(row.lines) && row.lines.length
                    ? row.lines
                        .map(
                          (line) =>
                            `${resolveLineName(line)} (${qtyLabel(line.quantity, line.unit)})`
                        )
                        .join(', ')
                    : '—',
              },
            ]}
          />
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Menu items
          </h3>
          <Table
            size="small"
            rowKey={(r) => `mi-${r.source_id}`}
            pagination={false}
            dataSource={menuItems}
            locale={{ emptyText: 'No menu items in this package.' }}
            expandable={{
              expandedRowRender: (row) => {
                const recipe = row.recipe;
                if (!recipe) {
                  return <Text type="secondary">No recipe included.</Text>;
                }
                const lines = Array.isArray(recipe.lines) ? recipe.lines : [];
                return (
                  <div className="space-y-2 rounded-xl bg-gray-50 p-3">
                    <div className="flex flex-wrap gap-4 text-sm text-gray-600">
                      <span>Plate cost: {money(recipe.plate_cost)}</span>
                      <span>
                        Food cost %:{' '}
                        {recipe.food_cost_percent != null
                          ? `${Number(recipe.food_cost_percent).toFixed(1)}%`
                          : '—'}
                      </span>
                    </div>
                    {recipe.notes ? (
                      <p className="mb-0 text-sm text-gray-500">Notes: {recipe.notes}</p>
                    ) : null}
                    <Table
                      size="small"
                      pagination={false}
                      rowKey={(_, idx) => `line-${idx}`}
                      dataSource={lines}
                      locale={{ emptyText: 'No recipe lines.' }}
                      columns={[
                        {
                          title: 'Ingredient / prep',
                          render: (_, line) => resolveLineName(line),
                        },
                        {
                          title: 'Quantity',
                          render: (_, line) => qtyLabel(line.quantity, line.unit),
                        },
                      ]}
                    />
                  </div>
                );
              },
              rowExpandable: (row) => !!row.recipe,
            }}
            columns={[
              { title: 'Name', dataIndex: 'name' },
              { title: 'Category', dataIndex: 'category', render: (v) => v || '—' },
              {
                title: 'Sell price',
                dataIndex: 'selling_price',
                render: (v) => money(v),
              },
              {
                title: 'Plate cost',
                render: (_, row) => money(row.recipe?.plate_cost),
              },
            ]}
          />
        </div>
      </div>
    </Modal>
  );
};

const ShareFoodCostingFields = ({ connectedLocations, watchedMode, watchedShareWith }) => (
  <>
    <Form.Item
      name="name"
      label="Food Costing Name"
      rules={[{ required: true, message: 'Enter a food costing name' }]}
    >
      <Input placeholder="e.g. Standard Menu – 2026" />
    </Form.Item>
    <Form.Item name="description" label="Description (Optional)">
      <Input.TextArea
        rows={3}
        placeholder="Add a description or instructions for your locations."
      />
    </Form.Item>

    <div className="mb-4 border-t border-gray-100 pt-4">
      <Text strong className="mb-2 block text-gray-900">
        Share With
      </Text>
      <Form.Item name="share_with" className="mb-2">
        <Radio.Group className="flex flex-col gap-2">
          <Radio value="all">All Connected Locations</Radio>
          <Radio value="selected">Select Specific Locations</Radio>
        </Radio.Group>
      </Form.Item>
      {watchedShareWith === 'selected' ? (
        <Form.Item
          name="recipient_link_ids"
          rules={[
            {
              validator: async (_, value) => {
                if (Array.isArray(value) && value.length > 0) return;
                throw new Error('Select at least one connected location');
              },
            },
          ]}
        >
          <Select
            mode="multiple"
            allowClear
            placeholder="Choose connected locations"
            options={connectedLocations.map((loc) => ({
              value: loc.id,
              label: loc.location_name || loc.email || `Location #${loc.id}`,
            }))}
            optionFilterProp="label"
          />
        </Form.Item>
      ) : null}
    </div>

    <div className="mb-2 border-t border-gray-100 pt-4">
      <Form.Item name="allowed_mode" label="Location Permissions" className="mb-1">
        <Select options={PERMISSION_OPTIONS.map(({ value, label }) => ({ value, label }))} />
      </Form.Item>
      <Paragraph type="secondary" className="!mb-0 text-sm leading-6">
        {modeHint(watchedMode)}
      </Paragraph>
    </div>
  </>
);

const SharedFoodCostingPage = () => {
  const { restaurantId, isOwner, loading: roleLoading } = useRestaurantRole();
  const user = useStore((s) => s.user);
  const subscriptionDetails = useStore((s) => s.subscriptionDetails);
  const currentPackage = useStore((s) => s.currentPackage);
  const subscriptionDetailsLoading = useStore((s) => s.subscriptionDetailsLoading);
  const selectedLocationId = useStore((s) => s.selectedLocationId);
  const activePlan = useMemo(
    () => getActivePlan(subscriptionDetails, currentPackage),
    [subscriptionDetails, currentPackage]
  );
  const quickOwner = isRestaurantOwnerFromUser(user, restaurantId);
  const canManage = canManageOrganization(isOwner || quickOwner, activePlan);
  const accessPending =
    (subscriptionDetailsLoading && !activePlan) ||
    (roleLoading && !quickOwner && !isOwner);

  const [packages, setPackages] = useState([]);
  const [connectedLocations, setConnectedLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [packageOpen, setPackageOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState(null);
  const [savingPackage, setSavingPackage] = useState(false);
  const [sharingPackage, setSharingPackage] = useState(false);
  const [membership, setMembership] = useState(null);
  const [viewPayload, setViewPayload] = useState(null);
  const [packageForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const watchedShareWith = Form.useWatch('share_with', packageForm);
  const watchedMode = Form.useWatch('allowed_mode', packageForm);
  const editShareWith = Form.useWatch('share_with', editForm);
  const editMode = Form.useWatch('allowed_mode', editForm);

  const loadConnectedLocations = useCallback(async () => {
    if (!restaurantId || !canManage) return;
    try {
      const res = await apiGet(
        `/restaurant_v2/franchise/network/?restaurant_id=${restaurantId}&status=joined`
      );
      const rows = Array.isArray(res?.data?.results) ? res.data.results : [];
      setConnectedLocations(rows.filter((row) => row.status === 'joined'));
    } catch {
      setConnectedLocations([]);
    }
  }, [restaurantId, canManage]);

  const loadFranchisorPackages = useCallback(async () => {
    if (isFranchiseReadOnlyView()) return;
    if (!restaurantId || !canManage) return;
    setLoading(true);
    try {
      const res = await apiGet(
        `/restaurant_v2/franchise/food-costing/packages/?restaurant_id=${restaurantId}&as=franchisor`
      );
      setPackages(Array.isArray(res?.data?.results) ? res.data.results : []);
    } catch {
      setPackages([]);
    } finally {
      setLoading(false);
    }
  }, [restaurantId, canManage]);

  const loadFranchiseePackages = useCallback(async () => {
    if (isFranchiseReadOnlyView() || !restaurantId || canManage) return;
    setLoading(true);
    try {
      const [membershipRes, packagesRes] = await Promise.all([
        apiGet(`/restaurant_v2/franchise/network/membership/?restaurant_id=${restaurantId}`),
        apiGet(
          `/restaurant_v2/franchise/food-costing/packages/?restaurant_id=${restaurantId}&as=franchisee`
        ).catch(() => ({ data: { results: [] } })),
      ]);
      const connected = membershipRes?.data?.connected ? membershipRes.data : null;
      setMembership(connected);
      setPackages(
        connected && Array.isArray(packagesRes?.data?.results) ? packagesRes.data.results : []
      );
    } catch {
      setMembership(null);
      setPackages([]);
    } finally {
      setLoading(false);
    }
  }, [restaurantId, canManage]);

  useEffect(() => {
    if (accessPending) return;
    if (canManage) {
      loadFranchisorPackages();
      loadConnectedLocations();
    } else {
      loadFranchiseePackages();
    }
  }, [
    accessPending,
    canManage,
    loadFranchisorPackages,
    loadFranchiseePackages,
    loadConnectedLocations,
  ]);

  const handlePublishPackage = async (values) => {
    setSharingPackage(true);
    try {
      await apiPost('/restaurant_v2/franchise/food-costing/packages/publish/', {
        restaurant_id: restaurantId,
        name: values.name,
        description: values.description || '',
        allowed_mode: values.allowed_mode || 'copy_customize',
        share_with: values.share_with || 'all',
        share_all_locations: values.share_with !== 'selected',
        recipient_link_ids:
          values.share_with === 'selected' ? values.recipient_link_ids || [] : [],
        notify: true,
      });
      message.success('Food costing shared with your connected locations.');
      setPackageOpen(false);
      packageForm.resetFields();
      loadFranchisorPackages();
    } catch (err) {
      const data = err?.response?.data;
      const msg =
        data?.name?.[0] ||
        data?.recipient_link_ids?.[0] ||
        data?.allowed_mode?.[0] ||
        data?.error ||
        data?.detail ||
        'Share failed.';
      message.error(typeof msg === 'string' ? msg : 'Share failed.');
    } finally {
      setSharingPackage(false);
    }
  };

  const openEditPackage = (row) => {
    setEditingPackage(row);
    editForm.setFieldsValue({
      name: row.name,
      description: row.description || '',
      allowed_mode: row.allowed_mode || 'copy_customize',
      share_with: row.share_all_locations === false ? 'selected' : 'all',
      recipient_link_ids: Array.isArray(row.recipient_link_ids) ? row.recipient_link_ids : [],
      refresh_payload: true,
      notify: false,
    });
  };

  const handleUpdatePackage = async (values) => {
    if (!editingPackage?.id) return;
    setSavingPackage(true);
    try {
      await apiPost(
        `/restaurant_v2/franchise/food-costing/packages/${editingPackage.id}/update/`,
        {
          restaurant_id: restaurantId,
          name: values.name,
          description: values.description || '',
          allowed_mode: values.allowed_mode || 'copy_customize',
          share_with: values.share_with || 'all',
          share_all_locations: values.share_with !== 'selected',
          recipient_link_ids:
            values.share_with === 'selected' ? values.recipient_link_ids || [] : [],
          refresh_payload: values.refresh_payload !== false,
          notify: values.notify === true,
        }
      );
      message.success(
        values.refresh_payload !== false
          ? 'Shared food costing updated with your latest data.'
          : 'Shared food costing details updated.'
      );
      setEditingPackage(null);
      editForm.resetFields();
      loadFranchisorPackages();
    } catch (err) {
      const data = err?.response?.data;
      const msg =
        data?.name?.[0] ||
        data?.recipient_link_ids?.[0] ||
        data?.error ||
        data?.detail ||
        'Update failed.';
      message.error(typeof msg === 'string' ? msg : 'Update failed.');
    } finally {
      setSavingPackage(false);
    }
  };

  const copySharedPackage = async (row, confirmOverwrite = false) => {
    try {
      await apiPost(`/restaurant_v2/franchise/food-costing/packages/${row.id}/copy/`, {
        restaurant_id: restaurantId,
        location_id: selectedLocationId,
        confirm_overwrite: confirmOverwrite,
      });
      message.success('Food costing copied into your restaurant.');
      loadFranchiseePackages();
    } catch (err) {
      const data = err?.response?.data;
      if (data?.requires_confirmation && !confirmOverwrite) {
        Modal.confirm({
          title: 'Overwrite existing food costing?',
          content:
            data?.error ||
            'This location already has customized food costing. Continue to overwrite matching items?',
          okText: 'Overwrite & Copy',
          okButtonProps: { danger: true },
          onOk: () => copySharedPackage(row, true),
        });
        return;
      }
      const msg = data?.error || data?.detail || 'Copy failed.';
      message.error(typeof msg === 'string' ? msg : 'Copy failed.');
    }
  };

  if (accessPending || (loading && !canManage && membership === null)) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="flex min-h-[240px] items-center justify-center">
          <Spin tip="Loading Shared Food Costing…" />
        </div>
      </Card>
    );
  }

  if (!canManage && !membership?.connected) {
    return <Navigate to="/dashboard/my-organization" replace />;
  }

  if (!canManage && membership?.connected) {
    return (
      <Card className="shadow-sm border border-gray-100">
        <div className="border-b border-gray-100 pb-4">
          <h1 className="m-0 text-xl font-bold text-[#FF8132]">Shared Food Costing</h1>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            View food costing and recipes shared by{' '}
            <span className="font-medium text-gray-800">
              {membership.franchisor_name || 'your organization'}
            </span>
            . No upgrade required.
          </p>
        </div>
        <Table
          className="mt-4"
          rowKey="id"
          loading={loading}
          pagination={false}
          dataSource={packages}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center py-10 text-gray-500">
                <FileTextOutlined className="mb-3 text-3xl text-gray-300" />
                <p className="mb-1 text-base font-semibold text-gray-900">No shared food costing yet</p>
                <p className="mb-0 max-w-md text-sm">
                  Your organization has not shared a food costing package with this location yet.
                </p>
              </div>
            ),
          }}
          columns={[
            { title: 'Name', dataIndex: 'name' },
            {
              title: 'Permissions',
              dataIndex: 'allowed_mode',
              render: (m, row) => row.permission_label || modeLabel(m),
            },
            {
              title: 'Copied',
              dataIndex: 'already_copied',
              render: (v) => (v ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>),
            },
            {
              title: 'Actions',
              render: (_, row) => (
                <Space>
                  <Button
                    size="small"
                    onClick={async () => {
                      const res = await apiGet(
                        `/restaurant_v2/franchise/food-costing/packages/${row.id}/?restaurant_id=${restaurantId}`
                      );
                      setViewPayload(res?.data);
                    }}
                  >
                    View
                  </Button>
                  {row.allowed_mode === 'copy_customize' && !row.already_copied && (
                    <Button
                      size="small"
                      type="primary"
                      className="!bg-[#FF8132] border-none"
                      onClick={() => copySharedPackage(row)}
                    >
                      Copy & Customize
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
        <PackageViewModal
          open={!!viewPayload}
          packageData={viewPayload}
          onClose={() => setViewPayload(null)}
        />
      </Card>
    );
  }

  return (
    <Card className="shadow-sm border border-gray-100">
      <div className="flex flex-col gap-3 border-b border-gray-100 pb-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h1 className="m-0 text-xl font-bold text-[#FF8132]">Shared Food Costing</h1>
          <p className="mb-0 mt-1 max-w-2xl text-sm leading-6 text-gray-600">
            Share ingredients, recipes and menu costing with all or selected connected locations.
          </p>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          className="!bg-[#FF8132] border-none shrink-0"
          onClick={() => {
            packageForm.setFieldsValue({
              share_with: 'all',
              allowed_mode: 'copy_customize',
              recipient_link_ids: [],
            });
            setPackageOpen(true);
          }}
        >
          Share Food Costing
        </Button>
      </div>

      <Table
        className="mt-4"
        rowKey="id"
        pagination={false}
        loading={loading}
        dataSource={packages}
        locale={{
          emptyText: (
            <div className="flex flex-col items-center py-12 text-gray-500">
              <FileTextOutlined className="mb-3 text-4xl text-gray-300" />
              <p className="mb-1 text-base font-semibold text-gray-900">No shared food costing yet</p>
              <p className="mb-4 max-w-lg text-center text-sm leading-6">
                Create your food costing once and share it across your connected locations. Save
                time, maintain consistency and help your restaurants manage their food costs.
              </p>
              <Button
                type="primary"
                className="!bg-[#FF8132] border-none"
                onClick={() => {
                  packageForm.setFieldsValue({
                    share_with: 'all',
                    allowed_mode: 'copy_customize',
                    recipient_link_ids: [],
                  });
                  setPackageOpen(true);
                }}
              >
                Share Your First Food Costing
              </Button>
            </div>
          ),
        }}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          {
            title: 'Permissions',
            dataIndex: 'allowed_mode',
            render: (m, row) => row.permission_label || modeLabel(m),
          },
          {
            title: 'Shared with',
            render: (_, row) =>
              row.share_all_locations
                ? 'All connected locations'
                : `${row.recipient_count ?? (row.recipient_link_ids || []).length} location(s)`,
          },
          { title: 'Ingredients', dataIndex: 'ingredient_count' },
          { title: 'Menu items', dataIndex: 'menu_item_count' },
          {
            title: 'Active',
            dataIndex: 'is_active',
            render: (v) => (v ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>),
          },
          {
            title: 'Actions',
            render: (_, row) => (
              <Space wrap>
                <Button size="small" onClick={() => openEditPackage(row)}>
                  Manage
                </Button>
                {row.is_active ? (
                  <Popconfirm
                    title="Deactivate this shared food costing?"
                    onConfirm={async () => {
                      await apiPost(
                        `/restaurant_v2/franchise/food-costing/packages/${row.id}/deactivate/`,
                        { restaurant_id: restaurantId }
                      );
                      message.success('Shared food costing deactivated.');
                      loadFranchisorPackages();
                    }}
                  >
                    <Button size="small" danger>
                      Deactivate
                    </Button>
                  </Popconfirm>
                ) : null}
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="Share Food Costing"
        open={packageOpen}
        onCancel={() => {
          setPackageOpen(false);
          packageForm.resetFields();
        }}
        footer={null}
        destroyOnClose
        width={560}
      >
        <p className="mb-4 text-sm text-gray-600">
          Share your ingredients, recipes and menu costing with your connected locations.
        </p>
        <Form
          form={packageForm}
          layout="vertical"
          onFinish={handlePublishPackage}
          initialValues={{
            allowed_mode: 'copy_customize',
            share_with: 'all',
            recipient_link_ids: [],
          }}
        >
          <ShareFoodCostingFields
            connectedLocations={connectedLocations}
            watchedMode={watchedMode}
            watchedShareWith={watchedShareWith}
          />
          <div className="mt-6 flex justify-end gap-2 border-t border-gray-100 pt-4">
            <Button
              onClick={() => {
                setPackageOpen(false);
                packageForm.resetFields();
              }}
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={sharingPackage}
              className="!bg-[#FF8132] border-none"
            >
              Share Food Costing
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        title="Manage Shared Food Costing"
        open={!!editingPackage}
        onCancel={() => {
          setEditingPackage(null);
          editForm.resetFields();
        }}
        footer={null}
        destroyOnClose
        width={560}
      >
        <p className="mb-4 text-sm text-gray-600">
          Update recipients, permissions, and refresh the shared ingredients, recipes, and menu
          costing from your current Food Costing data.
        </p>
        <Form form={editForm} layout="vertical" onFinish={handleUpdatePackage}>
          <ShareFoodCostingFields
            connectedLocations={connectedLocations}
            watchedMode={editMode}
            watchedShareWith={editShareWith}
          />
          <Form.Item name="refresh_payload" valuePropName="checked" className="mt-4">
            <Checkbox>
              Refresh contents from my current Food Costing (ingredients, prep, menu recipes).
            </Checkbox>
          </Form.Item>
          <Form.Item name="notify" valuePropName="checked">
            <Checkbox>Notify locations about this update</Checkbox>
          </Form.Item>
          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <Button
              onClick={() => {
                setEditingPackage(null);
                editForm.resetFields();
              }}
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={savingPackage}
              className="!bg-[#FF8132] border-none"
            >
              Save update
            </Button>
          </div>
        </Form>
      </Modal>
    </Card>
  );
};

export default SharedFoodCostingPage;
