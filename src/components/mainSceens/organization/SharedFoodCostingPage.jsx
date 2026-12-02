import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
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

const { Text } = Typography;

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
        <Tag color={packageData?.allowed_mode === 'view_only' ? 'default' : 'blue'}>
          {packageData?.allowed_mode === 'view_only' ? 'View only' : 'Copy & customize'}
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
  const [loading, setLoading] = useState(true);
  const [packageOpen, setPackageOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState(null);
  const [savingPackage, setSavingPackage] = useState(false);
  const [membership, setMembership] = useState(null);
  const [viewPayload, setViewPayload] = useState(null);
  const [packageForm] = Form.useForm();
  const [editForm] = Form.useForm();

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
    if (canManage) loadFranchisorPackages();
    else loadFranchiseePackages();
  }, [accessPending, canManage, loadFranchisorPackages, loadFranchiseePackages]);

  const handlePublishPackage = async (values) => {
    try {
      await apiPost('/restaurant_v2/franchise/food-costing/packages/publish/', {
        restaurant_id: restaurantId,
        name: values.name,
        description: values.description || '',
        allowed_mode: values.allowed_mode || 'copy_customize',
      });
      message.success('Food costing package shared.');
      setPackageOpen(false);
      packageForm.resetFields();
      loadFranchisorPackages();
    } catch (err) {
      const msg = err?.response?.data?.error || err?.response?.data?.detail || 'Share failed.';
      message.error(typeof msg === 'string' ? msg : 'Share failed.');
    }
  };

  const openEditPackage = (row) => {
    setEditingPackage(row);
    editForm.setFieldsValue({
      name: row.name,
      description: row.description || '',
      allowed_mode: row.allowed_mode || 'copy_customize',
      refresh_payload: true,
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
          refresh_payload: values.refresh_payload !== false,
        }
      );
      message.success(
        values.refresh_payload !== false
          ? 'Package updated with your latest food costing.'
          : 'Package details updated.'
      );
      setEditingPackage(null);
      editForm.resetFields();
      loadFranchisorPackages();
    } catch (err) {
      const msg = err?.response?.data?.error || err?.response?.data?.detail || 'Update failed.';
      message.error(typeof msg === 'string' ? msg : 'Update failed.');
    } finally {
      setSavingPackage(false);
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
            .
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
              title: 'Mode',
              dataIndex: 'allowed_mode',
              render: (m) => (m === 'view_only' ? 'View only' : 'Copy & customize'),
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
                  {row.allowed_mode !== 'view_only' && !row.already_copied && (
                    <Button
                      size="small"
                      type="primary"
                      className="!bg-[#FF8132] border-none"
                      onClick={async () => {
                        try {
                          await apiPost(
                            `/restaurant_v2/franchise/food-costing/packages/${row.id}/copy/`,
                            {
                              restaurant_id: restaurantId,
                              location_id: selectedLocationId,
                            }
                          );
                          message.success('Package copied into your restaurant.');
                          loadFranchiseePackages();
                        } catch (err) {
                          const msg =
                            err?.response?.data?.error ||
                            err?.response?.data?.detail ||
                            'Copy failed.';
                          message.error(typeof msg === 'string' ? msg : 'Copy failed.');
                        }
                      }}
                    >
                      Copy & customize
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
          onClick={() => setPackageOpen(true)}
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
                onClick={() => setPackageOpen(true)}
              >
                Share Your First Food Costing
              </Button>
            </div>
          ),
        }}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          {
            title: 'Mode',
            dataIndex: 'allowed_mode',
            render: (m) => (m === 'view_only' ? 'View only' : 'Copy & customize'),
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
                  Update
                </Button>
                {row.is_active ? (
                  <Popconfirm
                    title="Deactivate this package?"
                    onConfirm={async () => {
                      await apiPost(
                        `/restaurant_v2/franchise/food-costing/packages/${row.id}/deactivate/`,
                        { restaurant_id: restaurantId }
                      );
                      message.success('Package deactivated.');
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
        onCancel={() => setPackageOpen(false)}
        footer={null}
        destroyOnClose
      >
        <Form
          form={packageForm}
          layout="vertical"
          onFinish={handlePublishPackage}
          initialValues={{ allowed_mode: 'copy_customize' }}
        >
          <Form.Item name="name" label="Package name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="allowed_mode" label="Franchisee access">
            <Select
              options={[
                { value: 'copy_customize', label: 'Copy & customize' },
                { value: 'view_only', label: 'View only' },
              ]}
            />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setPackageOpen(false)}>Cancel</Button>
            <Button type="primary" htmlType="submit" className="!bg-[#FF8132] border-none">
              Share
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        title="Update Shared Food Costing"
        open={!!editingPackage}
        onCancel={() => {
          setEditingPackage(null);
          editForm.resetFields();
        }}
        footer={null}
        destroyOnClose
      >
        <p className="mb-4 text-sm text-gray-600">
          Update package details and refresh the shared ingredients, recipes, and menu costing from
          your current Food Costing data.
        </p>
        <Form form={editForm} layout="vertical" onFinish={handleUpdatePackage}>
          <Form.Item name="name" label="Package name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="allowed_mode" label="Franchisee access">
            <Select
              options={[
                { value: 'copy_customize', label: 'Copy & customize' },
                { value: 'view_only', label: 'View only' },
              ]}
            />
          </Form.Item>
          <Form.Item name="refresh_payload" valuePropName="checked">
            <Checkbox>
              Refresh package contents from my current Food Costing (ingredients, prep, menu
              recipes).
            </Checkbox>
          </Form.Item>
          <div className="flex justify-end gap-2">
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
