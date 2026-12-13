import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  message,
} from 'antd';
import { createVendor } from '../../../services/foodCostingApi';

const PURCHASE_UNIT_OPTIONS = [
  { value: 'case', label: 'Case' },
  { value: 'box', label: 'Box' },
  { value: 'pack', label: 'Pack' },
  { value: 'sleeve', label: 'Sleeve' },
  { value: 'each', label: 'Each' },
];

const PACKAGING_CATEGORY_OPTIONS = [
  'Pizza Boxes',
  'Containers',
  'Bags',
  'Cups & Lids',
  'Utensils',
  'Napkins',
  'Liners',
  'Packaging & Disposables',
].map((c) => ({ value: c, label: c }));

/**
 * Simplified packaging create/edit — name, category, vendor, SKU,
 * purchase cost, purchase unit, qty per package → cost per each.
 */
const PackagingEntryModal = ({
  open,
  editingItem,
  vendors = [],
  prefill = null,
  onCancel,
  saveIngredient,
  onVendorsChanged,
  onSaved,
  /** Show "Save & Add Another" for bulk create (hidden when editing or attaching to a line). */
  allowAddAnother = false,
}) => {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const purchaseCost = Form.useWatch('purchase_total_cost', form);
  const qtyPerCase = Form.useWatch('purchase_contents_qty', form);
  const purchaseUnit = Form.useWatch('purchase_unit_label', form);

  const unitCost = useMemo(() => {
    const cost = Number(purchaseCost);
    const qty = Number(qtyPerCase);
    if (!Number.isFinite(cost) || !Number.isFinite(qty) || qty <= 0) return null;
    return cost / qty;
  }, [purchaseCost, qtyPerCase]);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      form.setFieldsValue({
        name: editingItem.name,
        category: editingItem.category || 'Packaging & Disposables',
        vendor: editingItem.vendor || undefined,
        vendor_item_number: editingItem.vendor_item_number || '',
        purchase_unit_label: editingItem.purchase_unit_label || 'case',
        purchase_total_cost: editingItem.purchase_total_cost,
        purchase_contents_qty:
          editingItem.purchase_contents_qty ||
          editingItem.purchase_inner_pack_qty ||
          undefined,
      });
      return;
    }
    form.setFieldsValue({
      name: prefill?.name || '',
      category: prefill?.category || 'Packaging & Disposables',
      vendor: prefill?.vendor || undefined,
      vendor_item_number: prefill?.vendor_item_number || '',
      purchase_unit_label: prefill?.purchase_unit_label || 'case',
      purchase_total_cost: prefill?.purchase_total_cost,
      purchase_contents_qty: prefill?.purchase_contents_qty,
    });
  }, [open, editingItem, prefill, form]);

  const handleAddVendor = async (name) => {
    const cleaned = String(name || '').trim();
    if (!cleaned) return;
    try {
      const created = await createVendor({ name: cleaned });
      onVendorsChanged?.();
      form.setFieldsValue({ vendor: created.id });
      message.success('Vendor added');
    } catch (err) {
      message.error(err?.response?.data?.error || 'Failed to add vendor');
    }
  };

  const resetForAnotherPackaging = () => {
    form.resetFields();
    form.setFieldsValue({
      name: '',
      category: 'Packaging & Disposables',
      vendor: undefined,
      vendor_item_number: '',
      purchase_unit_label: 'case',
      purchase_total_cost: undefined,
      purchase_contents_qty: undefined,
    });
  };

  const handleSave = async ({ addAnother = false } = {}) => {
    try {
      const values = await form.validateFields();
      const qty = Number(values.purchase_contents_qty);
      const cost = Number(values.purchase_total_cost);
      if (!Number.isFinite(qty) || qty <= 0) {
        message.error('Enter quantity per package/case.');
        return;
      }
      if (!Number.isFinite(cost) || cost < 0) {
        message.error('Enter purchase cost.');
        return;
      }
      // Round before send — raw JS floats like 20/3 → 6.666666666666667
      // fail Django DecimalField max_digits=12 ("no more than 12 digits").
      const qtyRounded = Number(qty.toFixed(4));
      const costRounded = Number(cost.toFixed(2));
      setSaving(true);
      // Packaging is cost = purchase cost / qty per purchase unit.
      // Clear leftover ingredient-style inner-pack fields so the backend does
      // not compute cost / (inner × contents) → e.g. $20/(50×50) = $0.01.
      // Do not send cost_per_standardized_unit — backend recomputes it.
      const payload = {
        name: values.name,
        item_type: 'packaging',
        category: values.category || 'Packaging & Disposables',
        vendor: values.vendor || null,
        vendor_item_number: values.vendor_item_number || '',
        purchase_unit_label: values.purchase_unit_label || 'case',
        purchase_pack_qty: 1,
        purchase_inner_pack_qty: null,
        purchase_inner_pack_type: '',
        purchase_contents_qty: qtyRounded,
        purchase_contents_unit: 'each',
        purchase_total_cost: costRounded,
        standardized_unit: 'each',
        yield_percent: 100,
        yield_source: 'confirmed_100',
        is_estimated_cost: false,
        is_catch_weight: false,
      };
      const saved = await saveIngredient(payload, editingItem);
      if (addAnother && !editingItem) {
        message.success('Packaging item saved. Add another.');
        resetForAnotherPackaging();
        onSaved?.(saved, { addAnother: true });
        return;
      }
      onSaved?.(saved, { addAnother: false });
    } catch (err) {
      if (err?.errorFields) return;
      const data = err?.response?.data;
      let detail = data?.error || data?.detail;
      if (!detail && data && typeof data === 'object') {
        const parts = Object.entries(data).flatMap(([field, msgs]) => {
          const list = Array.isArray(msgs) ? msgs : [msgs];
          return list
            .filter(Boolean)
            .map((msg) => (field === 'non_field_errors' ? String(msg) : `${field}: ${msg}`));
        });
        if (parts.length) detail = parts.join(' ');
      }
      message.error(detail || err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const unitWord =
    String(purchaseUnit || 'case').toLowerCase() === 'each' ? 'item' : 'item';

  return (
    <Modal
      title={editingItem ? 'Edit Packaging Item' : 'Add Packaging Item'}
      open={open}
      onCancel={onCancel}
      footer={null}
      width={640}
      destroyOnClose
    >
      <Alert
        type="info"
        showIcon
        className="mb-4"
        message="Packaging Item Setup"
        description="A simplified setup for packaging and disposables. You only need to add the purchase details to calculate the cost per item."
      />
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item
          name="name"
          label="Item Name"
          rules={[{ required: true, message: 'Item name is required' }]}
        >
          <Input placeholder='14" Pizza Box' />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="category" label="Category">
              <Select
                allowClear
                showSearch
                options={PACKAGING_CATEGORY_OPTIONS}
                placeholder="Pizza Boxes"
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="vendor" label="Vendor">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="Select vendor"
                options={vendors.map((v) => ({ value: v.id, label: v.name }))}
                dropdownRender={(menu) => (
                  <div>
                    {menu}
                    <div
                      className="border-t border-gray-100 p-2"
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <Space.Compact className="w-full">
                        <Input
                          id="new-packaging-vendor"
                          placeholder="New vendor"
                          onMouseDown={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          onPressEnter={(e) => handleAddVendor(e.target.value)}
                        />
                        <Button
                          type="link"
                          onClick={() => {
                            const el = document.getElementById('new-packaging-vendor');
                            handleAddVendor(el?.value);
                          }}
                        >
                          Add
                        </Button>
                      </Space.Compact>
                    </div>
                  </div>
                )}
              />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="purchase_unit_label" label="Purchase Unit">
              <Select options={PURCHASE_UNIT_OPTIONS} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="vendor_item_number" label="Vendor Item Number">
              <Input placeholder="123456" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="purchase_total_cost"
              label={`Cost per ${purchaseUnit || 'Case'}`}
              rules={[{ required: true, message: 'Purchase cost is required' }]}
            >
              <InputNumber className="w-full" min={0} prefix="$" precision={2} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="purchase_contents_qty"
              label={`Quantity per ${purchaseUnit || 'Case'}`}
              rules={[{ required: true, message: 'Quantity is required' }]}
            >
              <InputNumber className="w-full" min={0.0001} />
            </Form.Item>
          </Col>
        </Row>

        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
            unitCost != null
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-gray-200 bg-gray-50 text-gray-500'
          }`}
        >
          {unitCost != null ? (
            <>
              Calculated Cost per {unitWord}:{' '}
              <span className="font-semibold">${unitCost.toFixed(4)}</span>
            </>
          ) : (
            'Enter cost and quantity to calculate cost per item.'
          )}
        </div>

        <div className="flex justify-end flex-wrap gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          {allowAddAnother && !editingItem ? (
            <>
              <Button loading={saving} onClick={() => handleSave({ addAnother: false })}>
                Save & Exit
              </Button>
              <Button
                type="primary"
                loading={saving}
                className="!bg-[#FF8132] border-none"
                onClick={() => handleSave({ addAnother: true })}
              >
                Save & Add Another
              </Button>
            </>
          ) : (
            <Button
              type="primary"
              loading={saving}
              className="!bg-[#FF8132] border-none"
              onClick={() => handleSave({ addAnother: false })}
            >
              {editingItem ? 'Save Packaging Item' : 'Save & Exit'}
            </Button>
          )}
        </div>
      </Form>
    </Modal>
  );
};

export default PackagingEntryModal;
