import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Upload,
  message,
  notification,
} from 'antd';
import {
  CameraOutlined,
  CheckCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  StarOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import PageHeaderSection from '../../common/PageHeaderSection';
import TooltipIcon from '../../common/TooltipIcon';
import FranchiseFoodCostPackagesPanel, {
  SharedFoodCostingLiteUpgrade,
  importSharedPackage,
  useSharedFoodCostPackages,
} from './FranchiseFoodCostPackagesPanel';
import useStore from '../../../store/store';
import {
  deleteIngredient,
  archiveMenuItem,
  archiveVendor,
  applyInvoiceCosts,
  confirmRecipeDraft,
  createIngredient,
  createInvoice,
  createMenuItem,
  fetchCurrentPackagingStandard,
  createPhotoDraft,
  createVendor,
  discardInvoice,
  discardRecipeDraft,
  fetchFoodCostingDashboard,
  fetchAllMenuItems,
  fetchIngredient,
  fetchAllIngredients,
  fetchIngredients,
  fetchInvoices,
  fetchMenuItem,
  fetchMenuItems,
  fetchRecipeDrafts,
  fetchVendors,
  importSquareMenuItems,
  pollSquareImportStatus,
  scanPrintedMenu,
  updateIngredient,
  updateInvoice,
  updateMenuItem,
  updateVendor,
} from '../../../services/foodCostingApi';
import MenuProfitabilitySimulator from './MenuProfitabilitySimulator';
import MenuIntelligenceDashboard from './MenuIntelligenceDashboard';
import IngredientEntryModal from './IngredientEntryModal';
import PackagingEntryModal from './PackagingEntryModal';
import {
  PURCHASE_UNIT_OPTIONS,
  computeInvoiceLineUnitCost,
  formatMoney,
  formatUnitCost,
  invoiceLineKind,
  invoiceReviewGroups,
  linePurchaseBasis,
  parsePackSizeLabel,
  similarIngredients,
} from './invoiceApplyHelpers';
import InvoiceReviewOutcome from './InvoiceReviewOutcome';
import InvoiceApplyConfirm from './InvoiceApplyConfirm';
import { isApiTimeoutError } from '../../../utils/axiosInterceptors';
import {
  ACCEPT_IMAGE_OR_PDF,
  MAX_FILE_UPLOAD_MB,
  MAX_IMAGE_UPLOAD_MB,
  isImageOrPdfFile,
  validateFileUploadSize,
  validateImageFileSize,
} from '../../../utils/uploadLimits';

const getPlanName = (plan) =>
  String(plan?.key || plan?.name || plan?.display_name || plan?.package_name || '')
    .trim()
    .toLowerCase();

const isFoodCostingPlan = (planName) =>
  planName.includes('grow') || planName.includes('pro');

const CONFIDENCE_SCORE_TIP =
  'Shows how reliable your food cost is. Confirmed prices, portions and yields increase confidence; missing information or unconfirmed LIO estimates lower it.';

const showConfidenceSaveFeedback = (feedback, { onConfirmPortions, fallback } = {}) => {
  const text = feedback?.message;
  if (!text) {
    if (fallback) message.success(fallback);
    return;
  }
  notification.open({
    type: Number(feedback.score) >= 71 ? 'success' : 'info',
    message: feedback.headline || 'Saved',
    description: feedback.detail || text,
    duration: 8,
    placement: 'topRight',
    btn:
      feedback.cta === 'confirm_portions' && onConfirmPortions ? (
        <Button
          type="primary"
          size="small"
          className="!bg-[#FF8132] border-none"
          onClick={() => {
            notification.destroy();
            onConfirmPortions(feedback);
          }}
        >
          Confirm portions
        </Button>
      ) : null,
  });
};

const ConfidenceLabel = ({ children }) => (
  <span className="inline-flex items-center">
    {children}
    <span
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      role="presentation"
    >
      <TooltipIcon text={CONFIDENCE_SCORE_TIP} />
    </span>
  </span>
);

const confidenceTag = (score) => {
  const value = Number(score || 0);
  if (value >= 85) return <Tag color="success">Healthy · {value}%</Tag>;
  if (value >= 71) return <Tag color="warning">Moderate · {value}%</Tag>;
  if (value >= 60) return <Tag color="orange">Low · {value}%</Tag>;
  return <Tag color="error">Needs Review · {value}%</Tag>;
};

const UNIT_OPTIONS = [
  { value: 'oz', label: 'oz' },
  { value: 'g', label: 'g' },
  { value: 'mL', label: 'mL' },
  { value: 'kg', label: 'kg' },
  { value: 'each', label: 'each' },
];

const WEIGHT_TO_G = {
  g: 1,
  oz: 28.3495,
  kg: 1000,
};
const VOLUME_TO_ML = { ml: 1, mL: 1, l: 1000 };
const qtyInCostUnit = (qty, fromUnit, toUnit) => {
  const amount = Number(qty);
  if (!(amount >= 0) || Number.isNaN(amount)) return 0;
  const src = String(fromUnit || '').toLowerCase();
  const dst = String(toUnit || '').toLowerCase();
  if (!dst || src === dst) return amount;
  if (WEIGHT_TO_G[src] != null && WEIGHT_TO_G[dst] != null) {
    return (amount * WEIGHT_TO_G[src]) / WEIGHT_TO_G[dst];
  }
  if (VOLUME_TO_ML[src] != null && VOLUME_TO_ML[dst] != null) {
    return (amount * VOLUME_TO_ML[src]) / VOLUME_TO_ML[dst];
  }
  return amount;
};

const handleImageFileSelect = (file, setFile) => {
  const sizeError = validateImageFileSize(file);
  if (sizeError) {
    message.error(sizeError);
    return Upload.LIST_IGNORE;
  }
  setFile(file);
  return false;
};

const handleFileSelect = (file, setFile) => {
  if (!isImageOrPdfFile(file)) {
    message.error('Please upload a PNG, JPG, or PDF file.');
    return Upload.LIST_IGNORE;
  }
  const sizeError = validateFileUploadSize(file);
  if (sizeError) {
    message.error(sizeError);
    return Upload.LIST_IGNORE;
  }
  setFile(file);
  return false;
};

const orderMenuItems = (results, ids) => {
  if (!ids?.length) return results;
  const order = new Map(ids.map((id, index) => [Number(id), index]));
  return [...results].sort(
    (a, b) => (order.get(Number(a.id)) ?? 999) - (order.get(Number(b.id)) ?? 999)
  );
};

function menuIngredientMatch(line, recipeIngredientChoices, ingredients) {
  const source = recipeIngredientChoices.length > 0 ? recipeIngredientChoices : ingredients;
  return source.find(
    (ing) =>
      ing.id === line?.ingredient_id ||
      (line?.name && ing.name.toLowerCase() === String(line.name).toLowerCase())
  );
}

function menuLineAmounts(line, match) {
  if (!match) return { unitCost: null, total: null };
  const baseCost = Number(match.cost_per_standardized_unit || 0);
  const costUnit = match.standardized_unit;
  const lineUnit = line?.unit || costUnit;
  // Show cost per the cook's selected recipe unit (oz), not the catalog
  // costing unit (g). Otherwise $0.004/g rounds to $0.00 in the Cost column.
  const perSelectedUnit = qtyInCostUnit(1, lineUnit, costUnit);
  const unitCost = baseCost * perSelectedUnit;
  const qty = Number(line?.quantity);
  const safeQty = Number.isFinite(qty) && qty >= 0 ? qty : 0;
  return { unitCost, total: unitCost * safeQty };
}

function formatMenuLineUnitCost(unitCost) {
  if (unitCost == null || Number.isNaN(unitCost)) return '—';
  if (unitCost > 0 && unitCost < 0.01) return `$${unitCost.toFixed(4)}`;
  return `$${unitCost.toFixed(2)}`;
}

function MenuLineList({
  listName,
  title,
  addLabel,
  moveLabel,
  moveTo,
  menuForm,
  ingredients,
  recipeIngredientChoices,
  recipeIngredientSelectOptions,
  onMove,
  onCreateMissing,
  disabled,
}) {
  const itemLabel = listName === 'packaging_lines' ? 'Item' : 'Ingredient';
  const createLabel =
    listName === 'packaging_lines' ? 'Create packaging' : 'Create ingredient';
  const rowGrid =
    'grid w-full min-w-0 grid-cols-[minmax(0,1.5fr)_68px_78px_64px_72px_auto] items-center gap-x-2';
  return (
    <Form.List name={listName}>
      {(fields, { add, remove }) => (
        <div className="min-w-0 w-full">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="m-0 text-base font-semibold text-gray-900">{title}</p>
            <Button
              icon={<PlusOutlined />}
              disabled={disabled}
              onClick={() =>
                add({
                  ingredient_id: undefined,
                  name: '',
                  quantity: 1,
                  unit: listName === 'packaging_lines' ? 'each' : 'oz',
                  is_confirmed: true,
                })
              }
            >
              {addLabel}
            </Button>
          </div>
          <div className="min-w-0 w-full overflow-x-hidden">
            <div
              className={`${rowGrid} border-b border-gray-200 px-1 pb-2 text-xs font-medium text-gray-500`}
            >
              <span>{itemLabel}</span>
              <span>Qty</span>
              <span>Unit</span>
              <span className="text-right">Cost</span>
              <span className="text-right">Total</span>
              <span />
            </div>
            <div className="min-w-0">
              {fields.map((field) => {
                const { key, ...fieldProps } = field;
                return (
                  <div
                    key={key}
                    className={`${rowGrid} border-b border-gray-100 px-1 py-2.5`}
                  >
                    <div className="min-w-0">
                      <Form.Item {...fieldProps} name={[field.name, 'ingredient_id']} hidden>
                        <Input />
                      </Form.Item>
                      <Form.Item
                        {...fieldProps}
                        name={[field.name, 'name']}
                        className="!mb-0"
                        rules={disabled ? [] : [{ required: true, message: 'Required' }]}
                      >
                        <AutoComplete
                          allowClear
                          className="w-full"
                          disabled={disabled}
                          placeholder={
                            listName === 'packaging_lines' ? 'Pizza box' : 'Ingredient'
                          }
                          options={recipeIngredientSelectOptions}
                          filterOption={(input, option) =>
                            String(option?.label || option?.value || '')
                              .toLowerCase()
                              .includes(String(input || '').toLowerCase())
                          }
                          onChange={(typed) => {
                            const source =
                              recipeIngredientChoices.length > 0
                                ? recipeIngredientChoices
                                : ingredients;
                            const match = source.find(
                              (item) =>
                                String(item.name || '').toLowerCase() ===
                                String(typed || '').trim().toLowerCase()
                            );
                            const lines = [...(menuForm.getFieldValue(listName) || [])];
                            const current = lines[field.name] || {};
                            lines[field.name] = {
                              ...current,
                              name: typed || '',
                              ingredient_id: match?.id,
                              // Keep the cook unit (new lines default to oz).
                              // Do not snap back to the catalog cost unit (g).
                            };
                            menuForm.setFieldsValue({ [listName]: lines });
                          }}
                        />
                      </Form.Item>
                    </div>
                    <Form.Item
                      {...fieldProps}
                      name={[field.name, 'quantity']}
                      className="!mb-0"
                      rules={disabled ? [] : [{ required: true, message: 'Required' }]}
                    >
                      <InputNumber className="w-full" min={0} step={0.1} disabled={disabled} />
                    </Form.Item>
                    <Form.Item {...fieldProps} name={[field.name, 'unit']} className="!mb-0">
                      <Select
                        className="w-full"
                        options={UNIT_OPTIONS}
                        disabled={disabled}
                        popupMatchSelectWidth={false}
                      />
                    </Form.Item>
                    <Form.Item shouldUpdate noStyle>
                      {() => {
                        const line = (menuForm.getFieldValue(listName) || [])[field.name] || {};
                        const match = menuIngredientMatch(
                          line,
                          recipeIngredientChoices,
                          ingredients
                        );
                        const { unitCost, total } = menuLineAmounts(line, match);
                        const needsReview =
                          Boolean(match) && (match.is_estimated_cost || unitCost <= 0);
                        if (!match) {
                          return (
                            <>
                              <span className="text-right text-sm text-gray-300">—</span>
                              <span className="min-w-0 text-right text-xs text-gray-500">
                                {line.name ? (
                                  <button
                                    type="button"
                                    className="max-w-full truncate text-[#FF8132] hover:underline disabled:opacity-40"
                                    disabled={disabled || !onCreateMissing}
                                    onClick={() =>
                                      onCreateMissing?.(listName, field.name, line.name)
                                    }
                                  >
                                    {createLabel}
                                  </button>
                                ) : (
                                  'Needs pricing'
                                )}
                              </span>
                            </>
                          );
                        }
                        return (
                          <>
                            <span className="text-right text-sm tabular-nums text-gray-700">
                              {formatMenuLineUnitCost(unitCost)}
                            </span>
                            <span className="min-w-0 text-right">
                              <span className="block text-sm font-medium tabular-nums text-gray-900">
                                ${Number(total || 0).toFixed(2)}
                              </span>
                              {needsReview ? (
                                <span className="mt-1 inline-block whitespace-nowrap rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-orange-600">
                                  Review
                                </span>
                              ) : null}
                            </span>
                          </>
                        );
                      }}
                    </Form.Item>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                      <button
                        type="button"
                        className="text-xs text-gray-500 hover:text-gray-800 disabled:opacity-40"
                        disabled={disabled}
                        onClick={() => onMove(listName, moveTo, field.name)}
                      >
                        {moveLabel}
                      </button>
                      <button
                        type="button"
                        className="text-sm text-red-500 hover:text-red-600 disabled:opacity-40"
                        disabled={disabled}
                        onClick={() => remove(field.name)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Form.List>
  );
}

const FoodCostingLiteGate = ({ restaurantId, planName, navigate }) => {
  const { rows, loading, hasSharedPackages } = useSharedFoodCostPackages(restaurantId);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spin size="large" />
      </div>
    );
  }

  if (hasSharedPackages) {
    return (
      <SharedFoodCostingLiteUpgrade
        restaurantId={restaurantId}
        planName={planName || 'lite'}
        packages={rows}
        loading={loading}
      />
    );
  }

  return (
    <div className="p-2 md:p-4">
      <PageHeaderSection
        title="Menu Intelligence"
        description={
          <>
            Growlio tells you how your restaurant is performing.
            <br />
            Menu Intelligence tells you how your menu is performing.
          </>
        }
      />
      <Card className="mx-auto max-w-3xl py-8 text-center">
        <StarOutlined className="mb-4 text-4xl text-[#FF8132]" />
        <h2 className="mb-2 text-2xl font-semibold">Grow or Pro plan required</h2>
        <p className="mb-6 text-gray-600">
          Menu Intelligence (manual recipes, LIO photo builds, and confidence scores) is available
          on Grow and Pro. Your current plan
          {planName ? `: ${planName}` : ''} does not include this module.
        </p>
        <Button
          type="primary"
          size="large"
          className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
          onClick={() => navigate('/dashboard/pricing')}
        >
          Upgrade plan
        </Button>
      </Card>
    </div>
  );
};

const FoodCostingPage = () => {
  const navigate = useNavigate();
  const fetchCurrentSubscriptionDetails = useStore(
    (s) => s.fetchCurrentSubscriptionDetails
  );

  const [planLoading, setPlanLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [planName, setPlanName] = useState('');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [dashboardMenuItems, setDashboardMenuItems] = useState([]);
  const [dashboardMenuTotal, setDashboardMenuTotal] = useState(0);
  const [dashboardMenuPage, setDashboardMenuPage] = useState(1);
  const [dashboardMenuOrdering, setDashboardMenuOrdering] = useState('name');
  const dashboardMenuPageSize = 10;
  const [intelDateFrom, setIntelDateFrom] = useState(null);
  const [intelDateTo, setIntelDateTo] = useState(null);
  const intelDatesRef = React.useRef({ from: null, to: null });
  const [ingredients, setIngredients] = useState([]);
  const [ingredientTotal, setIngredientTotal] = useState(0);
  const [ingredientPage, setIngredientPage] = useState(1);
  const [ingredientPageSize, setIngredientPageSize] = useState(100);
  const [menuItems, setMenuItems] = useState([]);
  const [menuTotal, setMenuTotal] = useState(0);
  const [menuPage, setMenuPage] = useState(1);
  const [menuPageSize, setMenuPageSize] = useState(25);
  const [menuItemsForCategory, setMenuItemsForCategory] = useState([]);
  const [categoryPage, setCategoryPage] = useState(1);
  const [categoryPageSize, setCategoryPageSize] = useState(10);
  const [loadingCategoryMenu, setLoadingCategoryMenu] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [draftTotal, setDraftTotal] = useState(0);
  const [draftPage, setDraftPage] = useState(1);
  const [invoices, setInvoices] = useState([]);
  const [invoiceTotal, setInvoiceTotal] = useState(0);
  const [invoicePage, setInvoicePage] = useState(1);
  const [vendors, setVendors] = useState([]);
  const [vendorsLoaded, setVendorsLoaded] = useState(false);
  const loadAbortRef = React.useRef(null);
  const loadTabDataRef = React.useRef(null);
  const paginationRef = React.useRef({
    draftPage: 1,
    menuPage: 1,
    menuPageSize: 25,
    menuItemSearch: '',
    invoicePage: 1,
    ingredientPage: 1,
    ingredientPageSize: 100,
    dashboardMenuPage: 1,
  });

  const [ingredientModalOpen, setIngredientModalOpen] = useState(false);
  const [ingredientModalFocus, setIngredientModalFocus] = useState(null);
  const [editingIngredient, setEditingIngredient] = useState(null);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [ingredientCategory, setIngredientCategory] = useState('');
  const [ingredientTypeFilter, setIngredientTypeFilter] = useState('all');
  const [packagingModalOpen, setPackagingModalOpen] = useState(false);
  const [editingPackaging, setEditingPackaging] = useState(null);
  const [packagingPrefill, setPackagingPrefill] = useState(null);
  const [menuLineAttach, setMenuLineAttach] = useState(null);
  const [ingredientOrdering, setIngredientOrdering] = useState('name');
  const [draftSellingPrice, setDraftSellingPrice] = useState('0.00');

  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState(null);
  const [menuItemSearch, setMenuItemSearch] = useState('');
  const [menuSortBy, setMenuSortBy] = useState('item');
  const [highImpactFilter, setHighImpactFilter] = useState(null);
  const highImpactRef = React.useRef(null);
  const [importingMenuFromSquare, setImportingMenuFromSquare] = useState(false);
  const [scanningPrintedMenu, setScanningPrintedMenu] = useState(false);
  const [menuScanModalOpen, setMenuScanModalOpen] = useState(false);
  const [menuScanFile, setMenuScanFile] = useState(null);
  const [menuScanResult, setMenuScanResult] = useState(null);
  const [squareImportJobId, setSquareImportJobId] = useState(null);
  const squareImportPollRef = React.useRef(null);
  const [menuForm] = Form.useForm();
  const [recipeIngredientChoices, setRecipeIngredientChoices] = useState([]);
  const [noPackagingRequired, setNoPackagingRequired] = useState(false);
  const [lioPackagingNote, setLioPackagingNote] = useState('');
  const [menuEditorTab, setMenuEditorTab] = useState('ingredients');
  const packagingTouchedRef = useRef(false);
  const applyingStandardRef = useRef(false);
  // When Action Center opens an editor, return here after save/cancel
  // so users can work through the list without landing on Ingredients/Menu.
  const editorReturnTabRef = useRef(null);
  const watchedCategory = Form.useWatch('category', menuForm);
  const watchedSize = Form.useWatch('size_label', menuForm);

  useEffect(() => {
    if (
      !menuModalOpen ||
      editingMenuItem ||
      noPackagingRequired ||
      packagingTouchedRef.current
    ) {
      return undefined;
    }
    const category = String(watchedCategory || '').trim();
    if (!category) {
      setLioPackagingNote('');
      return undefined;
    }
    let cancelled = false;
    fetchCurrentPackagingStandard({
      category,
      sizeLabel: watchedSize || '',
    })
      .then((result) => {
        if (cancelled || packagingTouchedRef.current) return;
        const standard = result?.standard;
        if (!standard?.lines?.length) {
          setLioPackagingNote('');
          return;
        }
        applyingStandardRef.current = true;
        menuForm.setFieldsValue({
          packaging_lines: standard.lines.map((line) => ({
            ingredient_id: line.ingredient_id,
            name: line.name,
            quantity: Number(line.quantity),
            unit: line.unit,
            is_confirmed: true,
            line_role: 'packaging',
          })),
        });
        setLioPackagingNote(
          result.message ||
            'I added your saved packaging — review or edit.'
        );
        applyingStandardRef.current = false;
      })
      .catch(() => {
        if (!cancelled) setLioPackagingNote('');
      });
    return () => {
      cancelled = true;
    };
  }, [
    menuModalOpen,
    editingMenuItem,
    watchedCategory,
    watchedSize,
    noPackagingRequired,
    menuForm,
  ]);

  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoMenuName, setPhotoMenuName] = useState('');
  const [draftResult, setDraftResult] = useState(null);
  const [draftLines, setDraftLines] = useState([]);
  const [confirmingDraft, setConfirmingDraft] = useState(false);
  const [buildingDraft, setBuildingDraft] = useState(false);

  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceReviewOpen, setInvoiceReviewOpen] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState(null);
  const [extractWithAi, setExtractWithAi] = useState(true);
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [applyingInvoice, setApplyingInvoice] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceLines, setInvoiceLines] = useState([]);
  const [reviewInvoiceNumber, setReviewInvoiceNumber] = useState('');
  const [reviewInvoiceDate, setReviewInvoiceDate] = useState('');
  const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);
  const [applyConfirmCreateMissing, setApplyConfirmCreateMissing] = useState(false);
  const [applyConfirmRows, setApplyConfirmRows] = useState([]);
  const [invoiceReviewPhase, setInvoiceReviewPhase] = useState('review');
  const [invoiceApplySnapshot, setInvoiceApplySnapshot] = useState(null);
  const [ingredientPrefill, setIngredientPrefill] = useState(null);
  const [invoiceLineAddingIndex, setInvoiceLineAddingIndex] = useState(null);
  const [extraMatchIngredients, setExtraMatchIngredients] = useState([]);
  const [invoiceForm] = Form.useForm();
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [vendorForm] = Form.useForm();
  const [savingVendor, setSavingVendor] = useState(false);

  const restaurantId = localStorage.getItem('restaurant_id');
  const locationId = localStorage.getItem('selected_location_id');
  const {
    rows: sharedPackages,
    hasSharedPackages,
    reload: reloadSharedPackages,
  } = useSharedFoodCostPackages(allowed ? restaurantId : null);
  const ingredientFilterRef = React.useRef({
    search: '',
    category: '',
    itemType: '',
    ordering: 'name',
  });
  ingredientFilterRef.current = {
    search: ingredientSearch,
    category: ingredientCategory,
    itemType: ingredientTypeFilter === 'all' ? '' : ingredientTypeFilter,
    ordering: ingredientOrdering,
  };

  paginationRef.current = {
    draftPage,
    menuPage,
    menuPageSize,
    menuItemSearch,
    menuSortBy,
    invoicePage,
    ingredientPage,
    ingredientPageSize,
    dashboardMenuPage,
    dashboardMenuOrdering,
  };

  useEffect(() => {
    let mounted = true;
    setPlanLoading(true);

    const run = async () => {
      try {
        // One-shot plan check. Do not depend on subscriptionDetails/currentPackage
        // or this will re-fetch forever (store updates retrigger the effect).
        const result = await fetchCurrentSubscriptionDetails?.(false);
        const storeState = useStore.getState();
        const name = getPlanName(
          result?.data?.package ||
            storeState.subscriptionDetails?.package ||
            storeState.currentPackage
        );
        if (!mounted) return;
        setPlanName(name);
        setAllowed(isFoodCostingPlan(name));
      } catch {
        const storeState = useStore.getState();
        const name = getPlanName(
          storeState.subscriptionDetails?.package || storeState.currentPackage
        );
        if (!mounted) return;
        setPlanName(name);
        setAllowed(isFoodCostingPlan(name));
      } finally {
        if (mounted) setPlanLoading(false);
      }
    };

    run();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadTabData = useCallback(
    async (tab, opts = {}) => {
      if (!allowed || !restaurantId) return;
      if (loadAbortRef.current) {
        loadAbortRef.current.abort();
      }
      const controller = new AbortController();
      loadAbortRef.current = controller;

      const pg = paginationRef.current;

      setLoading(true);
      try {
        switch (tab) {
          case 'dashboard': {
            const page = opts.page ?? pg.dashboardMenuPage;
            const pageSize = opts.pageSize ?? dashboardMenuPageSize;
            const ordering = opts.ordering ?? pg.dashboardMenuOrdering ?? 'name';
            const [dash, menuData] = await Promise.all([
              fetchFoodCostingDashboard({
                dateFrom: opts.dateFrom ?? intelDatesRef.current.from,
                dateTo: opts.dateTo ?? intelDatesRef.current.to,
              }),
              fetchMenuItems({ page, pageSize, ordering }),
            ]);
            if (controller.signal.aborted) return;
            setDashboard(dash);
            setDashboardMenuItems(menuData.results);
            setDashboardMenuTotal(menuData.count);
            setDashboardMenuPage(page);
            setDashboardMenuOrdering(ordering);
            break;
          }
          case 'drafts': {
            const page = opts.page ?? pg.draftPage;
            const draftData = await fetchRecipeDrafts('pending', { page, pageSize: 20 });
            if (controller.signal.aborted) return;
            setDrafts(draftData.results);
            setDraftTotal(draftData.count);
            setDraftPage(page);
            break;
          }
          case 'menu': {
            if (pg.menuSortBy === 'category') {
              break;
            }
            const page = opts.page ?? pg.menuPage;
            const pageSize = opts.pageSize ?? pg.menuPageSize;
            const search = opts.search ?? pg.menuItemSearch;
            const impact = Object.prototype.hasOwnProperty.call(opts, 'highImpact')
              ? opts.highImpact
              : highImpactRef.current;
            const ids = impact?.ids || [];
            const menuData = await fetchMenuItems({
              page: ids.length ? 1 : page,
              pageSize: ids.length ? Math.max(ids.length, pageSize) : pageSize,
              search,
              ids,
            });
            if (controller.signal.aborted) return;
            setMenuItems(orderMenuItems(menuData.results, ids));
            setMenuTotal(menuData.count);
            setMenuPage(ids.length ? 1 : page);
            setMenuPageSize(pageSize);
            break;
          }
          case 'vendors': {
            const [vendorList, ingData, invData] = await Promise.all([
              fetchVendors(),
              fetchAllIngredients({ ordering: 'name' }),
              fetchInvoices('', { page: 1, pageSize: 500 }),
            ]);
            if (controller.signal.aborted) return;
            setVendors(Array.isArray(vendorList) ? vendorList : []);
            setVendorsLoaded(true);
            setIngredients(ingData.results);
            setInvoices(invData.results);
            break;
          }
          case 'invoices': {
            const page = opts.page ?? pg.invoicePage;
            const invData = await fetchInvoices('', { page, pageSize: 20 });
            if (controller.signal.aborted) return;
            setInvoices(invData.results);
            setInvoiceTotal(invData.count);
            setInvoicePage(page);
            if (!vendorsLoaded) {
              const vendorList = await fetchVendors();
              if (controller.signal.aborted) return;
              setVendors(Array.isArray(vendorList) ? vendorList : []);
              setVendorsLoaded(true);
            }
            break;
          }
          case 'ingredients': {
            const page = opts.page ?? pg.ingredientPage;
            const pageSize = opts.pageSize ?? pg.ingredientPageSize;
            const ingData = await fetchAllIngredients({
              search: ingredientFilterRef.current.search,
              category: ingredientFilterRef.current.category,
              itemType: ingredientFilterRef.current.itemType,
              ordering: ingredientFilterRef.current.ordering,
            });
            if (controller.signal.aborted) return;
            setIngredients(ingData.results);
            setIngredientTotal(ingData.count);
            setIngredientPage(page);
            if (pageSize) setIngredientPageSize(pageSize);
            if (!vendorsLoaded) {
              const vendorList = await fetchVendors();
              if (controller.signal.aborted) return;
              setVendors(Array.isArray(vendorList) ? vendorList : []);
              setVendorsLoaded(true);
            }
            break;
          }
          default:
            break;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const data = error?.response?.data;
        if (data?.upgrade_required) {
          setAllowed(false);
        } else {
          message.error(data?.error || 'Failed to load Food Costing data');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [allowed, restaurantId, vendorsLoaded, dashboardMenuPageSize]
  );

  loadTabDataRef.current = loadTabData;

  const refresh = useCallback(
    async (scopes = ['dashboard']) => {
      if (!allowed || !restaurantId) return;
      const unique = [...new Set(scopes)];
      setLoading(true);
      try {
        const tasks = [];
        if (unique.includes('dashboard')) {
          tasks.push(
            fetchFoodCostingDashboard({
              dateFrom: intelDatesRef.current.from,
              dateTo: intelDatesRef.current.to,
            }).then(setDashboard)
          );
        }
        if (unique.includes('menu')) {
          const pg = paginationRef.current;
          tasks.push(
            fetchMenuItems({
              page: pg.dashboardMenuPage,
              pageSize: dashboardMenuPageSize,
            }).then((data) => {
              setDashboardMenuItems(data.results);
              setDashboardMenuTotal(data.count);
            })
          );
          const impactIds = highImpactRef.current?.ids || [];
          if (pg.menuSortBy === 'category') {
            tasks.push(
              fetchAllMenuItems({ search: pg.menuItemSearch, ids: impactIds }).then((data) => {
                setMenuItemsForCategory(orderMenuItems(data.results, impactIds));
                setMenuTotal(data.count);
              })
            );
          } else {
            tasks.push(
              fetchMenuItems({
                page: impactIds.length ? 1 : pg.menuPage,
                pageSize: impactIds.length
                  ? Math.max(impactIds.length, pg.menuPageSize)
                  : pg.menuPageSize,
                search: pg.menuItemSearch,
                ids: impactIds,
              }).then((data) => {
                setMenuItems(orderMenuItems(data.results, impactIds));
                setMenuTotal(data.count);
              })
            );
          }
        }
        if (unique.includes('ingredients')) {
          tasks.push(
            fetchAllIngredients({
              search: ingredientFilterRef.current.search,
              category: ingredientFilterRef.current.category,
              itemType: ingredientFilterRef.current.itemType,
              ordering: ingredientFilterRef.current.ordering,
            }).then((data) => {
              setIngredients(data.results);
              setIngredientTotal(data.count);
              setIngredientPage(1);
            })
          );
        }
        if (unique.includes('drafts')) {
          tasks.push(
            fetchRecipeDrafts('pending', {
              page: paginationRef.current.draftPage,
              pageSize: 20,
            }).then((data) => {
              setDrafts(data.results);
              setDraftTotal(data.count);
            })
          );
        }
        if (unique.includes('invoices')) {
          tasks.push(
            fetchInvoices('', {
              page: paginationRef.current.invoicePage,
              pageSize: 20,
            }).then((data) => {
              setInvoices(data.results);
              setInvoiceTotal(data.count);
            })
          );
        }
        if (unique.includes('vendors')) {
          tasks.push(
            fetchVendors().then((list) => {
              setVendors(Array.isArray(list) ? list : []);
              setVendorsLoaded(true);
            })
          );
        }
        await Promise.all(tasks);
      } catch (error) {
        const data = error?.response?.data;
        if (data?.upgrade_required) {
          setAllowed(false);
        } else {
          message.error(data?.error || 'Failed to refresh Food Costing data');
        }
      } finally {
        setLoading(false);
      }
    },
    [
      allowed,
      restaurantId,
      activeTab,
      dashboardMenuPageSize,
    ]
  );

  const ensureModalData = useCallback(async () => {
    const tasks = [];
    if (!vendorsLoaded) {
      tasks.push(
        fetchVendors().then((list) => {
          setVendors(Array.isArray(list) ? list : []);
          setVendorsLoaded(true);
        })
      );
    }
    if (!ingredients.length) {
      tasks.push(
        fetchAllIngredients({ ordering: 'name' }).then((data) => {
          setIngredients(data.results);
          setIngredientTotal(data.count);
        })
      );
    }
    if (tasks.length) await Promise.all(tasks);
  }, [vendorsLoaded, ingredients.length]);

  const ingredientFilterInitializedRef = React.useRef(false);
  const menuSearchInitializedRef = React.useRef(false);

  useEffect(() => {
    if (!allowed || !restaurantId || activeTab !== 'ingredients') {
      ingredientFilterInitializedRef.current = false;
      return undefined;
    }
    if (!ingredientFilterInitializedRef.current) {
      ingredientFilterInitializedRef.current = true;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      loadTabDataRef.current?.('ingredients', { page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    allowed,
    restaurantId,
    activeTab,
    ingredientSearch,
    ingredientCategory,
    ingredientTypeFilter,
    ingredientOrdering,
  ]);

  useEffect(() => {
    if (!allowed || !restaurantId || activeTab !== 'menu') {
      menuSearchInitializedRef.current = false;
      return undefined;
    }
    if (menuSortBy === 'category') {
      menuSearchInitializedRef.current = false;
      return undefined;
    }
    if (!menuSearchInitializedRef.current) {
      menuSearchInitializedRef.current = true;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      loadTabDataRef.current?.('menu', { page: 1, search: menuItemSearch });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [allowed, restaurantId, activeTab, menuSortBy, menuItemSearch]);

  useEffect(() => {
    if (!allowed || !restaurantId || activeTab !== 'menu' || menuSortBy !== 'category') {
      return undefined;
    }
    let cancelled = false;
    setLoadingCategoryMenu(true);
    const impactIds = highImpactRef.current?.ids || [];
    fetchAllMenuItems({
      search: menuItemSearch,
      ids: impactIds,
    })
      .then((data) => {
        if (!cancelled) {
          setMenuItemsForCategory(orderMenuItems(data.results, impactIds));
          setCategoryPage(1);
        }
      })
      .catch(() => {
        if (!cancelled) setMenuItemsForCategory([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCategoryMenu(false);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, restaurantId, activeTab, menuSortBy, menuItemSearch]);

  const handleMenuPageChange = useCallback(
    (page, pageSize) => {
      setMenuPage(page);
      if (pageSize) setMenuPageSize(pageSize);
      loadTabData('menu', { page, pageSize, search: menuItemSearch });
    },
    [loadTabData, menuItemSearch]
  );

  const handleDashboardMenuPageChange = useCallback(
    (page) => {
      setDashboardMenuPage(page);
      loadTabData('dashboard', { page, ordering: dashboardMenuOrdering });
    },
    [loadTabData, dashboardMenuOrdering]
  );

  const handleDashboardMenuTableChange = useCallback(
    (pagination, _filters, sorter) => {
      const page = pagination?.current || 1;
      const columnKey = sorter?.columnKey || sorter?.field;
      let ordering = dashboardMenuOrdering;

      if (columnKey && sorter?.order) {
        const fieldMap = {
          name: 'name',
          selling_price: 'selling_price',
          food_cost_percent: 'food_cost_percent',
          confidence_score: 'confidence_score',
          source: 'source',
        };
        const field = fieldMap[columnKey] || columnKey;
        ordering = sorter.order === 'descend' ? `-${field}` : field;
      }

      setDashboardMenuPage(page);
      setDashboardMenuOrdering(ordering);
      loadTabData('dashboard', { page, ordering });
    },
    [loadTabData, dashboardMenuOrdering]
  );

  const handleIngredientPageChange = useCallback((page, pageSize) => {
    setIngredientPage(page);
    if (pageSize) setIngredientPageSize(pageSize);
  }, []);

  const handleTabChange = useCallback(
    (tab) => {
      setActiveTab(tab);
      loadTabData(tab);
    },
    [loadTabData]
  );

  const handleSlowAiUpload = useCallback(
    (tab) => {
      message.warning(
        'LIO is still processing your upload. Refreshing automatically — check the list in a moment.',
        7
      );
      handleTabChange(tab);
      [5000, 15000, 30000, 60000].forEach((delay) => {
        window.setTimeout(() => {
          refresh(['dashboard', tab === 'invoices' ? 'invoices' : 'drafts']);
          loadTabData(tab);
        }, delay);
      });
    },
    [handleTabChange, refresh, loadTabData]
  );

  useEffect(() => {
    if (allowed) loadTabData('dashboard');
    return () => {
      if (loadAbortRef.current) loadAbortRef.current.abort();
    };
  }, [allowed, loadTabData]);

  const kpiCards = useMemo(
    () => [
      {
        title: 'Total Menu Items',
        value: dashboard?.total_menu_items ?? 0,
      },
      {
        title: 'High Confidence',
        value: dashboard?.high_confidence_items ?? 0,
        showConfidenceTip: true,
      },
      {
        title: 'Needs Review',
        value: dashboard?.items_needing_review ?? 0,
      },
      {
        title: 'Pending Drafts',
        value: dashboard?.pending_drafts ?? drafts.length,
      },
      {
        title: 'Invoices to Review',
        value:
          dashboard?.invoices_pending_review ??
          invoices.filter((i) =>
            ['pending_review', 'partially_matched'].includes(i.status)
          ).length,
      },
      {
        title: 'AI Builds Used',
        value: `${dashboard?.ai_builds_used ?? 0} / ${dashboard?.ai_builds_limit ?? 0}`,
      },
    ],
    [dashboard, drafts.length, invoices]
  );

  const catalogByType = useMemo(() => {
    const source =
      recipeIngredientChoices.length > 0 ? recipeIngredientChoices : ingredients;
    const food = [];
    const packaging = [];
    source.forEach((ing) => {
      if (ing?.item_type === 'packaging') packaging.push(ing);
      else food.push(ing);
    });
    return { food, packaging };
  }, [recipeIngredientChoices, ingredients]);

  const buildSelectOptions = useCallback((source, listName) => {
    const options = source.map((ing) => ({
      value: ing.name,
      label: ing.name,
    }));
    const seen = new Set(options.map((opt) => String(opt.value).toLowerCase()));
    const lines = menuForm.getFieldValue(listName) || [];
    lines.forEach((line) => {
      const name = String(line?.name || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        options.push({ value: name, label: name });
      }
    });
    return options;
  }, [menuForm]);

  const recipeIngredientSelectOptions = useMemo(
    () => buildSelectOptions(catalogByType.food, 'recipe_lines'),
    [buildSelectOptions, catalogByType.food, menuModalOpen]
  );

  const recipePackagingSelectOptions = useMemo(
    () => buildSelectOptions(catalogByType.packaging, 'packaging_lines'),
    [buildSelectOptions, catalogByType.packaging, menuModalOpen]
  );

  const filteredMenuItems = useMemo(() => {
    if (activeTab === 'menu') return menuItems;
    const query = menuItemSearch.trim().toLowerCase();
    if (!query) return menuItems;
    return menuItems.filter((item) => {
      const name = String(item.name || '').toLowerCase();
      const category = String(item.category || '').toLowerCase();
      return name.includes(query) || category.includes(query);
    });
  }, [menuItems, menuItemSearch, activeTab]);

  const menuItemSearchOptions = useMemo(() => {
    if (!menuItemSearch.trim()) return [];
    return filteredMenuItems.slice(0, 8).map((item) => ({
      value: item.name,
      label: item.category ? `${item.name} · ${item.category}` : item.name,
    }));
  }, [filteredMenuItems, menuItemSearch]);

  const menuItemsByCategory = useMemo(() => {
    const source =
      menuSortBy === 'category' ? menuItemsForCategory : filteredMenuItems;
    const groups = new Map();
    source.forEach((item) => {
      const category = String(item.category || '').trim() || 'Uncategorized';
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(item);
    });
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, items]) => ({
        key: category,
        category,
        count: items.length,
        items: items
          .slice()
          .sort((a, b) =>
            String(a.name || '').localeCompare(String(b.name || ''))
          ),
      }));
  }, [menuSortBy, menuItemsForCategory, filteredMenuItems]);

  const paginatedCategoryGroups = useMemo(() => {
    const start = (categoryPage - 1) * categoryPageSize;
    return menuItemsByCategory.slice(start, start + categoryPageSize);
  }, [menuItemsByCategory, categoryPage, categoryPageSize]);

  const handleMenuSortByChange = useCallback(
    (value) => {
      setMenuSortBy(value);
      setCategoryPage(1);
      if (value === 'item') {
        loadTabData('menu', {
          page: 1,
          pageSize: menuPageSize,
          search: menuItemSearch,
        });
      }
    },
    [loadTabData, menuPageSize, menuItemSearch]
  );

  const openDraftReview = (draft) => {
    setDraftResult({
      draft,
      ai_builds_used: dashboard?.ai_builds_used,
      ai_builds_limit: dashboard?.ai_builds_limit,
    });
    const lines = (draft?.lines || []).map((line) => ({
      draft_line_id: line.id,
      name: line.name,
      quantity: Number(line.suggested_portion),
      unit: line.unit,
      is_confirmed: true,
      exclude: false,
      line_type: line.line_type,
      confidence: line.confidence,
      matched_ingredient_id: line.matched_ingredient_id,
      matched_ingredient_name: line.matched_ingredient_name,
      cost_per_standardized_unit: line.cost_per_standardized_unit,
      line_cost_estimate: line.line_cost_estimate,
      needs_pricing: line.needs_pricing,
    }));
    setDraftLines(lines);
    setDraftSellingPrice(
      draft?.menu_item
        ? String(
            menuItems.find((m) => m.id === draft.menu_item)?.selling_price ?? '0.00'
          )
        : '0.00'
    );
    setPhotoFile(null);
    setPhotoModalOpen(true);
  };

  const handleDiscardDraft = async (draftId) => {
    try {
      await discardRecipeDraft(draftId);
      message.success('Draft discarded');
      if (draftResult?.draft?.id === draftId) {
        setPhotoModalOpen(false);
        setDraftResult(null);
        setDraftLines([]);
      }
      refresh(['dashboard', 'drafts']);
    } catch (error) {
      message.error(error?.response?.data?.error || 'Failed to discard draft');
    }
  };

  const openInvoiceReview = async (invoice) => {
    await ensureModalData();
    let catalog = ingredients;
    try {
      const data = await fetchAllIngredients({ ordering: 'name' });
      if (Array.isArray(data?.results) && data.results.length) {
        catalog = data.results;
        setIngredients(data.results);
        setIngredientTotal(data.count);
      }
    } catch {
      /* keep current catalog */
    }
    const lookup = (id) => {
      if (id == null || id === '') return null;
      return catalog.find((ing) => String(ing.id) === String(id)) || null;
    };
    setSelectedInvoice(invoice);
    setReviewInvoiceNumber(invoice?.invoice_number || '');
    setReviewInvoiceDate(
      invoice?.invoice_date ? String(invoice.invoice_date).slice(0, 10) : ''
    );
    setInvoiceLines(
      (invoice.lines || []).map((line) => {
        const ingredientId = line.ingredient || line.ingredient_id || null;
        const enriched = withMatchedIngredientFields(
          line,
          lookup(ingredientId),
          ingredientId
        );
        const parsed = parsePackSizeLabel(enriched.pack_size_label);
        const matched = lookup(ingredientId);
        const classification =
          line.item_classification ||
          (line.is_non_food
            ? 'non_food'
            : matched?.item_type === 'packaging'
              ? 'packaging'
              : 'ingredient');
        return {
          ...enriched,
          item_classification: classification,
          is_non_food: classification === 'non_food',
          contents_qty:
            enriched.contents_qty != null
              ? enriched.contents_qty
              : parsed.qty,
          contents_unit:
            enriched.contents_unit || parsed.unit || '',
        };
      })
    );
    setInvoiceReviewPhase('review');
    setInvoiceApplySnapshot(null);
    setInvoiceReviewOpen(true);
  };

  const closeInvoiceReview = (returnToMenu = false) => {
    setInvoiceReviewOpen(false);
    setExtraMatchIngredients([]);
    setInvoiceReviewPhase('review');
    setInvoiceApplySnapshot(null);
    if (returnToMenu) handleTabChange('dashboard');
  };

  const assignInvoiceLineMatch = (index, ingredientId) => {
    const record = invoiceLines[index];
    if (!record) return;
    const matched = findIngredientById(ingredientId);
    const classification =
      record?.item_classification || (record?.is_non_food ? 'non_food' : 'ingredient');
    let updated = withMatchedIngredientFields(record, matched, ingredientId || null);
    if (matched?.item_type === 'packaging') {
      updated = { ...updated, item_classification: 'packaging', is_non_food: false };
    } else if (matched) {
      updated = { ...updated, item_classification: 'ingredient', is_non_food: false };
    } else {
      updated = { ...updated, item_classification: classification, is_non_food: false };
    }
    const next = [...invoiceLines];
    next[index] = updated;
    setInvoiceLines(next);
  };

  const unwrapSavedIngredient = (result) => {
    if (!result) return null;
    if (result.id) return result;
    if (result.data?.id) return result.data;
    if (result.ingredient?.id) return result.ingredient;
    return null;
  };

  const upsertMatchIngredient = (ingredient) => {
    const saved = unwrapSavedIngredient(ingredient);
    if (!saved?.id) return null;
    setExtraMatchIngredients((prev) => {
      const rest = prev.filter((ing) => String(ing.id) !== String(saved.id));
      return [saved, ...rest];
    });
    setIngredients((prev) => {
      const exists = prev.some((ing) => String(ing.id) === String(saved.id));
      if (exists) {
        return prev.map((ing) =>
          String(ing.id) === String(saved.id) ? { ...ing, ...saved } : ing
        );
      }
      return [saved, ...prev];
    });
    return saved;
  };

  const findIngredientById = (id) => {
    if (id == null || id === '') return null;
    return (
      extraMatchIngredients.find((ing) => String(ing.id) === String(id)) ||
      ingredients.find((ing) => String(ing.id) === String(id)) ||
      null
    );
  };

  const invoiceCatalogById = useMemo(() => {
    const byId = new Map();
    [...extraMatchIngredients, ...ingredients].forEach((ing) => {
      if (ing?.id == null) return;
      byId.set(String(ing.id), ing);
    });
    invoiceLines.forEach((line) => {
      if (!line?.ingredient_id || byId.has(String(line.ingredient_id))) return;
      byId.set(String(line.ingredient_id), {
        id: line.ingredient_id,
        name: line.ingredient_name || `Item ${line.ingredient_id}`,
        item_type:
          line.item_classification === 'packaging' ? 'packaging' : 'ingredient',
      });
    });
    return byId;
  }, [extraMatchIngredients, ingredients, invoiceLines]);

  const invoiceMatchOptionsFor = (line) => {
    const classification = lineClassification(line);
    return [...invoiceCatalogById.values()]
      .filter((ing) => {
        const isPackaging = ing.item_type === 'packaging';
        if (classification === 'packaging') return isPackaging;
        if (classification === 'ingredient') return !isPackaging;
        return true;
      })
      .map((ing) => ({
        value: ing.id,
        label: ing.name,
      }));
  };

  const normalizeInvoiceWeightUnit = (unit) => {
    const raw = String(unit || '').trim().toLowerCase();
    if (['lb', 'lbs', 'pound', 'pounds'].includes(raw)) return 'lb';
    if (['oz', 'ounce', 'ounces'].includes(raw)) return 'oz';
    if (['kg', 'kilogram', 'kilograms'].includes(raw)) return 'kg';
    if (['g', 'gram', 'grams'].includes(raw)) return 'g';
    if (['gal', 'gallon', 'gallons'].includes(raw)) return 'gal';
    if (['ml', 'milliliter', 'milliliters'].includes(raw)) return 'mL';
    if (['l', 'liter', 'liters'].includes(raw)) return 'L';
    if (['each', 'ea', 'pc', 'pcs'].includes(raw)) return 'each';
    return raw || 'lb';
  };

  const lineHasRealWeight = (line) => Number(line?.actual_weight) > 0;

  const weightFromMatchedIngredient = (ingredient, line) => {
    if (lineHasRealWeight(line)) {
      return {
        qty: Number(line.actual_weight),
        unit: normalizeInvoiceWeightUnit(line.actual_weight_unit || 'lb'),
      };
    }
    const inner =
      Number(ingredient?.purchase_inner_pack_qty) > 0
        ? Number(ingredient.purchase_inner_pack_qty)
        : 1;
    const contents = Number(ingredient?.purchase_contents_qty);
    if (contents > 0) {
      return {
        qty: inner * contents,
        unit: normalizeInvoiceWeightUnit(
          ingredient.purchase_contents_unit || ingredient.standardized_unit || 'lb'
        ),
      };
    }
    const purchased = Number(ingredient?.purchased_qty);
    if (purchased > 0) {
      return {
        qty: purchased,
        unit: normalizeInvoiceWeightUnit(ingredient.standardized_unit || 'oz'),
      };
    }
    return {
      qty: null,
      unit: normalizeInvoiceWeightUnit(line?.actual_weight_unit || 'lb'),
    };
  };

  const withMatchedIngredientFields = (line, ingredient, ingredientId) => {
    if (!ingredientId) {
      return {
        ...line,
        ingredient_id: null,
        ingredient: null,
        matched_unit_cost: null,
        is_catch_weight: false,
      };
    }
    const isCatch = Boolean(ingredient?.is_catch_weight);
    const weight = isCatch ? weightFromMatchedIngredient(ingredient, line) : null;
    return {
      ...line,
      ingredient_id: ingredientId,
      ingredient: ingredientId,
      ingredient_name: ingredient?.name || line.ingredient_name,
      matched_unit_cost:
        ingredient?.cost_per_standardized_unit ?? line.matched_unit_cost ?? null,
      is_catch_weight: isCatch,
      ...(isCatch
        ? {
            actual_weight: weight.qty,
            actual_weight_unit: weight.unit,
          }
        : {}),
    };
  };

  const invoiceLineDerivedCost = (line) => {
    const matched = findIngredientById(line?.ingredient_id);
    return computeInvoiceLineUnitCost(line, matched);
  };

  const lineClassification = (line) =>
    line?.item_classification || (line?.is_non_food ? 'non_food' : 'ingredient');

  const lineNeedsPurchaseBasis = (line) => lineClassification(line) !== 'non_food';

  const buildApplyConfirmRows = (createMissing) => {
    const catalog = [...extraMatchIngredients, ...ingredients];
    return invoiceLines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => lineNeedsPurchaseBasis(line))
      .map(({ line, index }) => {
        const matched = findIngredientById(line.ingredient_id);
        const derived = computeInvoiceLineUnitCost(line, matched);
        const basis = linePurchaseBasis(line);
        const willCreate = createMissing && !line.ingredient_id;
        const similar = willCreate
          ? similarIngredients(line.raw_name, catalog)
          : [];
        return {
          key: line.id || `line-${index}`,
          index,
          line,
          matched,
          derived,
          basis,
          willCreate,
          similar,
          selectedSimilarId: null,
          createNew: true,
          incomplete: !(basis.qty > 0 && basis.unit),
        };
      });
  };

  const openApplyConfirm = (createMissing = false) => {
    if (!selectedInvoice?.id) return;
    const rows = buildApplyConfirmRows(createMissing);
    if (!rows.length) {
      message.warning('No food or packaging lines to apply.');
      return;
    }
    setApplyConfirmCreateMissing(createMissing);
    setApplyConfirmRows(rows);
    setApplyConfirmOpen(true);
  };

  const patchApplyConfirmRow = (key, linePatch = {}, extra = {}) => {
    setApplyConfirmRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const line = { ...row.line, ...linePatch };
        const basis = linePurchaseBasis(line);
        const derived = computeInvoiceLineUnitCost(line, row.matched);
        return {
          ...row,
          ...extra,
          line,
          basis,
          derived,
          incomplete: !(basis.qty > 0 && basis.unit),
        };
      })
    );
  };

  const handleCreateInvoice = async () => {
    try {
      const values = await invoiceForm.validateFields();
      if (!invoiceFile && !(values.lines || []).length) {
        message.error('Upload an invoice photo or add at least one line');
        return;
      }
      if (invoiceFile) {
        const sizeError = validateFileUploadSize(invoiceFile);
        if (sizeError) {
          message.error(sizeError);
          return;
        }
      }
      setSavingInvoice(true);
      const lines = (values.lines || [])
        .filter((line) => (line?.raw_name || '').trim())
        .map((line) => ({
          raw_name: line.raw_name,
          vendor_item_number: line.vendor_item_number || '',
          pack_size_label: line.pack_size_label || '',
          actual_weight: line.actual_weight ?? null,
          actual_weight_unit: line.actual_weight_unit || 'lb',
          total_cost: line.total_cost || 0,
          is_non_food: !!line.is_non_food,
        }));
      // When LIO extracts from a photo/PDF, omit #/date so OCR fills them;
      // user confirms on Review & apply instead of risking mismatches.
      const useLioExtract = !!invoiceFile && extractWithAi;
      const result = await createInvoice({
        file: invoiceFile,
        extractWithAi: useLioExtract,
        vendorName: values.vendor_name || '',
        vendorId: values.vendor_id || null,
        invoiceNumber: useLioExtract ? '' : values.invoice_number || '',
        invoiceDate: useLioExtract ? '' : values.invoice_date || '',
        lines,
      });
      message.success('Invoice saved for review');
      setInvoiceModalOpen(false);
      setInvoiceFile(null);
      invoiceForm.resetFields();
      handleTabChange('invoices');
      if (result?.invoice) openInvoiceReview(result.invoice);
      refresh(['dashboard']);
    } catch (error) {
      if (error?.errorFields) return;
      if (isApiTimeoutError(error)) {
        setInvoiceModalOpen(false);
        setInvoiceFile(null);
        invoiceForm.resetFields();
        handleSlowAiUpload('invoices');
        return;
      }
      message.error(error?.response?.data?.error || 'Failed to save invoice');
    } finally {
      setSavingInvoice(false);
    }
  };

  const invoiceHeaderPayload = () => ({
    invoice_number: (reviewInvoiceNumber || '').trim(),
    invoice_date: (reviewInvoiceDate || '').trim() || null,
  });

  const handleSaveInvoiceLines = async () => {
    if (!selectedInvoice?.id) return;
    try {
      setSavingInvoice(true);
      const updated = await updateInvoice(selectedInvoice.id, {
        ...invoiceHeaderPayload(),
        lines: invoiceLines.map((line) => ({
          id: line.id,
          ingredient_id: line.ingredient_id || null,
          raw_name: line.raw_name,
          vendor_item_number: line.vendor_item_number || '',
          pack_size_label: line.pack_size_label || '',
          actual_weight: line.actual_weight,
          actual_weight_unit: line.actual_weight_unit || 'lb',
          total_cost: line.total_cost || 0,
          item_classification:
            line.item_classification ||
            (line.is_non_food ? 'non_food' : 'ingredient'),
          is_non_food:
            (line.item_classification || (line.is_non_food ? 'non_food' : 'ingredient')) ===
            'non_food',
          needs_review: line.needs_review !== false,
        })),
      });
      setSelectedInvoice(updated);
      setReviewInvoiceNumber(updated?.invoice_number || '');
      setReviewInvoiceDate(
        updated?.invoice_date ? String(updated.invoice_date).slice(0, 10) : ''
      );
      const nextLines = (updated.lines || invoiceLines).map((line) => ({
        ...line,
        ingredient_id: line.ingredient || line.ingredient_id || null,
      }));
      setInvoiceLines(nextLines);
      const groups = invoiceReviewGroups(nextLines);
      setInvoiceApplySnapshot({
        updatedCount: 0,
        createdCount: 0,
        skippedCount: 0,
        updatedNames: [],
        createdNames: [],
        remaining: groups.unmatched,
        savedOnly: true,
      });
      setInvoiceReviewPhase('result');
      message.success('Matches saved. No prices were changed.');
      refresh(['dashboard', 'invoices']);
    } catch (error) {
      message.error(error?.response?.data?.error || 'Failed to update invoice');
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleApplyInvoice = async (createMissing = false, linesOverride = null) => {
    if (!selectedInvoice?.id) return;
    const linesToSave = linesOverride || invoiceLines;
    try {
      setApplyingInvoice(true);
      const updated = await updateInvoice(selectedInvoice.id, {
        ...invoiceHeaderPayload(),
        lines: linesToSave.map((line) => ({
          id: line.id,
          ingredient_id: line.ingredient_id || null,
          raw_name: line.raw_name,
          vendor_item_number: line.vendor_item_number || '',
          pack_size_label: line.pack_size_label || '',
          actual_weight: line.actual_weight,
          actual_weight_unit: line.actual_weight_unit || 'lb',
          total_cost: line.total_cost || 0,
          item_classification:
            line.item_classification ||
            (line.is_non_food ? 'non_food' : 'ingredient'),
          is_non_food:
            (line.item_classification || (line.is_non_food ? 'non_food' : 'ingredient')) ===
            'non_food',
          needs_review: line.needs_review !== false,
        })),
      });
      const result = await applyInvoiceCosts(selectedInvoice.id, {
        createMissingIngredients: createMissing,
      });
      const updatedCount = result?.updated_ingredient_ids?.length || 0;
      const createdCount = result?.created_ingredient_ids?.length || 0;
      const skippedCount = result?.skipped_line_ids?.length || 0;
      const nextInvoice = result.invoice || updated;
      const nextLines = (nextInvoice?.lines || []).map((line) => {
        const parsed = parsePackSizeLabel(line.pack_size_label);
        return {
          ...line,
          ingredient_id: line.ingredient || line.ingredient_id || null,
          contents_qty: parsed.qty,
          contents_unit: parsed.unit || '',
        };
      });
      const skippedIds = new Set(result?.skipped_line_ids || []);
      const remaining = nextLines.filter((line) => {
        if (invoiceLineKind(line) === 'non_food') return false;
        if (invoiceLineKind(line) === 'unmatched') return true;
        return skippedIds.has(line.id);
      });
      const nameForId = (id, fallback) => {
        const line = nextLines.find(
          (row) => String(row.ingredient_id || row.ingredient) === String(id)
        );
        const ing = findIngredientById(id);
        return {
          id,
          name: ing?.name || line?.raw_name || fallback,
          detail: line ? formatMoney(line.total_cost) : fallback,
        };
      };
      setInvoiceApplySnapshot({
        updatedCount,
        createdCount,
        skippedCount,
        updatedNames: (result?.updated_ingredient_ids || []).map((id) =>
          nameForId(id, 'Updated')
        ),
        createdNames: (result?.created_ingredient_ids || []).map((id) =>
          nameForId(id, 'Created')
        ),
        remaining,
      });
      setSelectedInvoice(nextInvoice);
      setReviewInvoiceNumber(nextInvoice?.invoice_number || '');
      setReviewInvoiceDate(
        nextInvoice?.invoice_date ? String(nextInvoice.invoice_date).slice(0, 10) : ''
      );
      setInvoiceLines(nextLines);
      setApplyConfirmOpen(false);
      setInvoiceReviewPhase('result');
      refresh(['dashboard', 'invoices', 'ingredients', 'menu']);
    } catch (error) {
      message.error(error?.response?.data?.error || 'Failed to apply invoice costs');
    } finally {
      setApplyingInvoice(false);
    }
  };

  const confirmApplyFromModal = async () => {
    const createMissing = applyConfirmCreateMissing;
    const createRows = applyConfirmRows.filter((row) => row.willCreate);
    const incompleteCreates = createRows.filter(
      (row) => row.incomplete && (row.createNew || !row.selectedSimilarId)
    );
    if (incompleteCreates.length) {
      message.error(
        'Fill package size or total purchase qty/unit for every new ingredient before creating.'
      );
      return;
    }
    const unresolvedSimilar = createRows.filter(
      (row) => row.similar?.length && !row.createNew && !row.selectedSimilarId
    );
    if (unresolvedSimilar.length) {
      message.error('Select an existing ingredient or choose Create new for each match.');
      return;
    }

    const nextLines = invoiceLines.map((line, index) => {
      const row = applyConfirmRows.find((r) => r.index === index);
      if (!row) return line;
      let next = { ...line, ...row.line };
      if (row.willCreate && !row.createNew && row.selectedSimilarId) {
        const chosen =
          findIngredientById(row.selectedSimilarId) ||
          row.similar?.find((s) => String(s.id) === String(row.selectedSimilarId));
        next = withMatchedIngredientFields(next, chosen, row.selectedSimilarId);
      }
      return next;
    });
    setInvoiceLines(nextLines);

    const stillCreating = applyConfirmRows.some(
      (row) => row.willCreate && row.createNew
    );
    await handleApplyInvoice(createMissing && stillCreating, nextLines);
  };

  const openCreateVendor = () => {
    setEditingVendor(null);
    vendorForm.resetFields();
    setVendorModalOpen(true);
  };

  const openEditVendor = (record) => {
    setEditingVendor(record);
    vendorForm.setFieldsValue({ name: record.name });
    setVendorModalOpen(true);
  };

  const saveVendor = async () => {
    try {
      const values = await vendorForm.validateFields();
      setSavingVendor(true);
      if (editingVendor) {
        await updateVendor(editingVendor.id, values);
        message.success('Vendor updated');
      } else {
        await createVendor(values);
        message.success('Vendor created');
      }
      setVendorModalOpen(false);
      refresh(['vendors']);
    } catch (error) {
      if (error?.errorFields) return;
      message.error(error?.response?.data?.error || 'Failed to save vendor');
    } finally {
      setSavingVendor(false);
    }
  };

  const openCreateIngredient = () => {
    setEditingIngredient(null);
    setIngredientPrefill(null);
    setInvoiceLineAddingIndex(null);
    setMenuLineAttach(null);
    setIngredientModalFocus(null);
    setIngredientModalOpen(true);
  };

  const openCreatePackaging = (prefill = null, invoiceIndex = null) => {
    setEditingPackaging(null);
    setPackagingPrefill(prefill);
    setInvoiceLineAddingIndex(invoiceIndex);
    setMenuLineAttach(null);
    setPackagingModalOpen(true);
  };

  const attachCatalogItemToMenuLine = (listName, lineIndex, saved) => {
    if (!saved?.id || listName == null || lineIndex == null) return;
    const lines = [...(menuForm.getFieldValue(listName) || [])];
    const current = lines[lineIndex] || {};
    lines[lineIndex] = {
      ...current,
      name: saved.name || current.name || '',
      ingredient_id: saved.id,
      unit:
        saved.standardized_unit ||
        current.unit ||
        (listName === 'packaging_lines' ? 'each' : 'oz'),
    };
    menuForm.setFieldsValue({ [listName]: lines });
    setRecipeIngredientChoices((prev) => {
      const next = Array.isArray(prev) ? [...prev] : [];
      const idx = next.findIndex((row) => Number(row.id) === Number(saved.id));
      if (idx >= 0) next[idx] = { ...next[idx], ...saved };
      else next.push(saved);
      return next;
    });
  };

  const openCreateMissingFromMenu = (listName, lineIndex, name) => {
    const prefill = { name: String(name || '').trim() };
    setMenuLineAttach({ listName, lineIndex });
    setInvoiceLineAddingIndex(null);
    if (listName === 'packaging_lines') {
      setEditingPackaging(null);
      setPackagingPrefill(prefill);
      setPackagingModalOpen(true);
      return;
    }
    setEditingIngredient(null);
    setIngredientPrefill(prefill);
    setIngredientModalFocus(null);
    setIngredientModalOpen(true);
  };

  const openEditIngredient = (record, focus = null) => {
    if (record?.item_type === 'packaging') {
      setEditingPackaging(record);
      setPackagingPrefill(null);
      setInvoiceLineAddingIndex(null);
      setPackagingModalOpen(true);
      return;
    }
    setIngredientPrefill(null);
    setInvoiceLineAddingIndex(null);
    setIngredientModalFocus(focus);
    setEditingIngredient(record);
    setIngredientModalOpen(true);
  };

  const closeIngredientModal = () => {
    setIngredientModalOpen(false);
    setEditingIngredient(null);
    setIngredientModalFocus(null);
    setIngredientPrefill(null);
    setInvoiceLineAddingIndex(null);
    setMenuLineAttach(null);
  };

  const attachIngredientToInvoiceLine = (index, ingredient) => {
    const saved = upsertMatchIngredient(ingredient);
    if (index == null || !saved?.id) return;
    setInvoiceLines((prev) => {
      const next = [...prev];
      const line = next[index];
      if (!line) return prev;
      const classification =
        saved.item_type === 'packaging'
          ? 'packaging'
          : line.item_classification === 'non_food'
            ? 'ingredient'
            : line.item_classification || 'ingredient';
      next[index] = {
        ...withMatchedIngredientFields(line, saved, saved.id),
        item_classification: classification,
        is_non_food: classification === 'non_food',
      };
      return next;
    });
  };

  const openAddIngredientFromInvoiceLine = (record, index) => {
    const vendorId =
      selectedInvoice?.vendor ||
      vendors.find(
        (vendor) =>
          String(vendor.name || '').toLowerCase() ===
          String(selectedInvoice?.vendor_name || '').toLowerCase()
      )?.id;
    const classification =
      record?.item_classification ||
      (record?.is_non_food ? 'non_food' : 'ingredient');
    if (classification === 'packaging') {
      openCreatePackaging(
        {
          name: record?.raw_name || '',
          vendor: vendorId || undefined,
          vendor_item_number: record?.vendor_item_number || '',
          purchase_total_cost:
            record?.total_cost != null && record.total_cost !== ''
              ? Number(record.total_cost)
              : undefined,
          purchase_unit_label: 'case',
        },
        index
      );
      return;
    }
    setEditingIngredient(null);
    setIngredientModalFocus(null);
    setInvoiceLineAddingIndex(index);
    setIngredientPrefill({
      name: record?.raw_name || '',
      vendor: vendorId || undefined,
      vendor_item_number: record?.vendor_item_number || '',
      purchase_total_cost:
        record?.total_cost != null && record.total_cost !== ''
          ? Number(record.total_cost)
          : undefined,
      purchase_pack_qty: 1,
      purchase_unit_label: 'case',
    });
    setIngredientModalOpen(true);
  };

  const normalizeConfidenceSuggestion = (tip) => {
    if (tip && typeof tip === 'object') {
      return {
        text: tip.text || tip.message || '',
        action: tip.action || 'edit_menu_item',
        ingredient_id: tip.ingredient_id,
        ingredient_name: tip.ingredient_name,
        menu_item_id: tip.menu_item_id,
        secondary_action: tip.secondary_action,
        focus: tip.focus,
      };
    }
    const text = String(tip || '');
    const lower = text.toLowerCase();
    if (lower.includes('build from photo') || lower.includes('cost this item with lio')) {
      return { text, action: 'build_recipe' };
    }
    if (lower.includes('upload invoice')) {
      return { text, action: 'upload_invoice' };
    }
    const costMatch = text.match(
      /(?:confirm cost|update pricing|usable yield|yield).*?\bfor\b\s+(.+?)(?:\.|$)/i
    ) || text.match(/Improve Accuracy:\s*(.+?)\s+usable yield/i);
    if (costMatch?.[1]) {
      return {
        text,
        action: 'edit_ingredient',
        ingredient_name: costMatch[1].trim(),
      };
    }
    return { text, action: 'edit_menu_item' };
  };

  const openIngredientFromSuggestion = async (suggestion) => {
    const returnTo = suggestion.returnTo || null;
    if (returnTo) {
      editorReturnTabRef.current = returnTo;
    } else {
      setActiveTab('ingredients');
      loadTabData('ingredients');
    }
    const searchName = suggestion.ingredient_name || '';
    if (searchName) setIngredientSearch(searchName);

    const focus =
      suggestion.focus === 'yield'
        ? 'yield'
        : suggestion.focus === 'cost' ||
            suggestion.issue === 'estimated_or_missing_cost' ||
            String(suggestion.text || suggestion.message || '')
              .toLowerCase()
              .includes('cost') ||
            String(suggestion.text || suggestion.message || '')
              .toLowerCase()
              .includes('pricing')
          ? 'cost'
          : null;

    try {
      let match = null;
      if (suggestion.ingredient_id) {
        try {
          match = await fetchIngredient(suggestion.ingredient_id);
        } catch {
          match = null;
        }
      }
      if (!match) {
        const data = await fetchIngredients({
          search: searchName,
          ordering: 'name',
          page: 1,
          pageSize: 50,
        });
        const results = data?.results || [];
        match =
          results.find((ing) => String(ing.id) === String(suggestion.ingredient_id)) ||
          results.find(
            (ing) =>
              String(ing.name || '').toLowerCase() === String(searchName).toLowerCase()
          ) ||
          results[0];
      }
      if (match) {
        openEditIngredient(match, focus);
        message.info(
          focus === 'yield'
            ? `Confirm usable yield for ${match.name} to raise confidence.`
            : `Update ${match.name} to raise this menu item's confidence.`
        );
        return;
      }
    } catch {
      // fall through
    }
    if (returnTo) {
      editorReturnTabRef.current = null;
    }
    message.warning(
      searchName
        ? `Open Ingredients and find "${searchName}" to apply this fix.`
        : 'Open Ingredients to apply this fix.'
    );
  };

  const handleConfidenceSuggestionClick = async (menuItem, tip) => {
    const suggestion = normalizeConfidenceSuggestion(tip);
    switch (suggestion.action) {
      case 'build_recipe':
        setPhotoModalOpen(true);
        setDraftResult(null);
        setDraftLines([]);
        setPhotoFile(null);
        message.info('Build or confirm this recipe to raise confidence.');
        break;
      case 'upload_invoice':
        setActiveTab('invoices');
        loadTabData('invoices');
        await ensureModalData();
        invoiceForm.resetFields();
        setInvoiceFile(null);
        setExtractWithAi(true);
        setInvoiceModalOpen(true);
        message.info('Upload a vendor invoice to refresh ingredient costs.');
        break;
      case 'edit_ingredient':
        await openIngredientFromSuggestion(suggestion);
        break;
      case 'edit_menu_item':
      default:
        goToMenuItem(menuItem);
        message.info('Confirm portions and recipe details to raise confidence.');
        break;
    }
  };

  const persistIngredient = async (payload, editing) => {
    if (editing) {
      const updated = await updateIngredient(editing.id, payload);
      showConfidenceSaveFeedback(updated?.save_feedback, {
        fallback: 'Ingredient updated',
        onConfirmPortions: () => {
          const id = updated?.save_feedback?.menu_item_id;
          if (id) fetchMenuItem(id).then(goToMenuItem);
        },
      });
      return updated;
    }
    const created = await createIngredient(payload);
    showConfidenceSaveFeedback(created?.save_feedback, {
      fallback: created?.id ? 'Ingredient saved' : 'Ingredient created',
      onConfirmPortions: () => {
        const id = created?.save_feedback?.menu_item_id;
        if (id) fetchMenuItem(id).then(goToMenuItem);
      },
    });
    return created;
  };

  const loadRecipeIngredientChoices = async () => {
    try {
      const [ings, packs] = await Promise.all([
        fetchAllIngredients({
          ordering: 'name',
          itemType: 'ingredient',
        }),
        fetchAllIngredients({
          ordering: 'name',
          itemType: 'packaging',
        }),
      ]);
      setRecipeIngredientChoices([...(ings.results || []), ...(packs.results || [])]);
    } catch {
      setRecipeIngredientChoices(Array.isArray(ingredients) ? ingredients : []);
    }
  };

  const emptyRecipeLine = () => ({
    ingredient_id: undefined,
    name: '',
    quantity: 1,
    unit: 'oz',
    is_confirmed: true,
  });

  const openCreateMenuItem = ({ keepReturnOrigin = false } = {}) => {
    if (!keepReturnOrigin) {
      editorReturnTabRef.current = null;
    }
    setEditingMenuItem(null);
    packagingTouchedRef.current = false;
    setNoPackagingRequired(false);
    setLioPackagingNote('');
    setMenuEditorTab('ingredients');
    menuForm.resetFields();
    menuForm.setFieldsValue({
      selling_price: undefined,
      confirm_zero_price: false,
      size_label: '',
      recipe_lines: [emptyRecipeLine()],
      packaging_lines: [],
    });
    setMenuModalOpen(true);
    loadRecipeIngredientChoices();
  };

  const openEditMenuItem = (record, { focusTab } = {}) => {
    setEditingMenuItem(record);
    packagingTouchedRef.current = true;
    setNoPackagingRequired(record?.packaging_status === 'none_required');
    setLioPackagingNote('');
    const nextTab =
      focusTab === 'packaging' ||
      (focusTab === 'auto' && record?.packaging_status === 'unreviewed')
        ? 'packaging'
        : focusTab === 'ingredients' || focusTab === 'packaging'
          ? focusTab
          : 'ingredients';
    setMenuEditorTab(nextTab);
    const lines =
      record?.current_recipe?.lines?.map((line) => ({
        ingredient_id: line.ingredient,
        name: line.ingredient_name,
        quantity: Number(line.quantity),
        unit: line.unit,
        is_confirmed: line.is_confirmed,
        notes: line.notes,
        line_role: line.line_role || 'ingredient',
      })) || [];
    const ingredientLines = lines.filter((line) => line.line_role !== 'packaging');
    const packagingLines = lines.filter((line) => line.line_role === 'packaging');
    const sellingPrice =
      record.selling_price != null && record.selling_price !== ''
        ? String(record.selling_price)
        : undefined;
    menuForm.setFieldsValue({
      name: record.name,
      category: record.category,
      size_label: record.size_label || '',
      selling_price: sellingPrice,
      confirm_zero_price: Number(sellingPrice) === 0,
      notes: record.notes,
      recipe_lines: ingredientLines.length ? ingredientLines : [emptyRecipeLine()],
      packaging_lines: packagingLines,
    });
    setMenuModalOpen(true);
    loadRecipeIngredientChoices();
  };

  const returnToEditorOrigin = useCallback(() => {
    const returnTab = editorReturnTabRef.current;
    editorReturnTabRef.current = null;
    if (!returnTab) return;
    setActiveTab(returnTab);
    loadTabData(returnTab);
    if (returnTab === 'dashboard') {
      refresh(['dashboard']);
      window.setTimeout(() => {
        document
          .getElementById('menu-intelligence-action-center')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }
  }, [loadTabData, refresh]);

  const closeMenuItemEditor = useCallback(
    ({ restoreOrigin = false } = {}) => {
      setMenuModalOpen(false);
      if (restoreOrigin || editorReturnTabRef.current) {
        returnToEditorOrigin();
      }
    },
    [returnToEditorOrigin]
  );

  const closeIngredientModalAndRestore = useCallback(() => {
    closeIngredientModal();
    if (editorReturnTabRef.current && !menuModalOpen) {
      returnToEditorOrigin();
    }
  }, [menuModalOpen, returnToEditorOrigin]);

  const goToMenuItem = (record, options = {}) => {
    if (!record) return;
    const { returnTo, ...editOptions } = options;
    editorReturnTabRef.current = returnTo || null;
    // Stay on the origin tab (e.g. Dashboard Action Center) so closing the
    // editor does not strand the user on Menu / Ingredients.
    if (!returnTo && activeTab !== 'menu') {
      setActiveTab('menu');
      loadTabData('menu');
    }
    openEditMenuItem(record, editOptions);
  };

  const clearHighImpactFilter = () => {
    highImpactRef.current = null;
    setHighImpactFilter(null);
    setMenuPage(1);
    loadTabData('menu', { page: 1, search: menuItemSearch, highImpact: null });
  };

  const handleIntelligenceAction = async (action, payload = {}) => {
    const menuItemId = payload.menu_item_id || payload.id;
    // Action Center lives on Dashboard — return there after the editor closes.
    const returnToDashboard = activeTab === 'dashboard' ? 'dashboard' : null;
    const focusTabForIssue = (issue) => {
      if (issue === 'packaging_unreviewed') return 'packaging';
      return 'ingredients';
    };
    const openItemById = async (id, { focusTab } = {}) => {
      if (!id) return false;
      try {
        const record = await fetchMenuItem(id);
        goToMenuItem(record, { focusTab, returnTo: returnToDashboard });
        return true;
      } catch {
        message.warning('Could not open that menu item. Showing the menu list instead.');
        editorReturnTabRef.current = null;
        setActiveTab('menu');
        loadTabData('menu');
        return false;
      }
    };

    switch (action) {
      case 'build_from_photo':
        setPhotoModalOpen(true);
        setDraftResult(null);
        setDraftLines([]);
        setPhotoFile(null);
        break;
      case 'upload_invoice':
        setActiveTab('invoices');
        loadTabData('invoices');
        await ensureModalData();
        invoiceForm.resetFields();
        setInvoiceFile(null);
        setExtractWithAi(true);
        setInvoiceModalOpen(true);
        break;
      case 'import_pos':
        setActiveTab('menu');
        loadTabData('menu');
        handleImportMenuFromSquare();
        break;
      case 'add_menu_item':
        if (returnToDashboard) editorReturnTabRef.current = returnToDashboard;
        openCreateMenuItem({ keepReturnOrigin: Boolean(returnToDashboard) });
        break;
      case 'view_menu':
      case 'start_top_sellers':
        highImpactRef.current = null;
        setHighImpactFilter(null);
        setActiveTab('menu');
        loadTabData('menu', { highImpact: null });
        break;
      case 'complete_high_impact': {
        const drivers = dashboard?.intelligence?.sales_drivers?.items || [];
        const ids = drivers.map((row) => row.menu_item_id).filter(Boolean);
        if (!ids.length) {
          message.info('No high-impact items found for this period yet.');
        }
        const share = Number(dashboard?.intelligence?.sales_drivers?.sales_share_pct);
        const filter = {
          ids,
          sharePct: Number.isFinite(share) && share > 0 ? share : null,
        };
        highImpactRef.current = filter;
        setHighImpactFilter(filter);
        setMenuSortBy('item');
        setMenuItemSearch('');
        setMenuPage(1);
        paginationRef.current = {
          ...paginationRef.current,
          menuSortBy: 'item',
          menuItemSearch: '',
          menuPage: 1,
        };
        setActiveTab('menu');
        loadTabData('menu', { page: 1, search: '', highImpact: filter });
        break;
      }
      case 'view_ingredients':
        setActiveTab('ingredients');
        loadTabData('ingredients');
        break;
      case 'view_simulator':
        setActiveTab('simulator');
        loadTabData('simulator');
        break;
      case 'edit_ingredient':
        if (payload.ingredient_id || payload.ingredient_name) {
          await openIngredientFromSuggestion({
            ...payload,
            focus:
              payload.focus ||
              (payload.issue === 'estimated_or_missing_cost' ? 'cost' : null),
            returnTo: returnToDashboard,
          });
          break;
        }
        if (menuItemId) {
          await openItemById(menuItemId, {
            focusTab: focusTabForIssue(payload.issue),
          });
          break;
        }
        setActiveTab('ingredients');
        loadTabData('ingredients');
        break;
      case 'confirm_unusual_cost':
        if (!menuItemId) break;
        await updateMenuItem(menuItemId, { confirm_unusual_cost: true });
        message.success('Saved. This check comes back only if the recipe or its prices change.');
        await refresh(['dashboard']);
        break;
      case 'edit_menu_item':
      case 'review_recipe':
      default:
        if (menuItemId) {
          await openItemById(menuItemId, {
            focusTab: focusTabForIssue(payload.issue),
          });
        } else if (payload.name) {
          // Fallback: open menu filtered by name when id is missing.
          setMenuItemSearch(payload.name);
          setActiveTab('menu');
          loadTabData('menu', { search: payload.name });
          message.info(`Find “${payload.name}” in the menu list to continue.`);
        } else {
          setActiveTab('menu');
          loadTabData('menu');
        }
        break;
    }
  };

  const handleIntelligenceDates = (from, to) => {
    intelDatesRef.current = { from, to };
    setIntelDateFrom(from);
    setIntelDateTo(to);
    loadTabData('dashboard', { dateFrom: from, dateTo: to });
  };

  const packagingSignature = (lines) =>
    (lines || [])
      .map(
        (line) =>
          `${line.ingredient_id || String(line.name || '').trim().toLowerCase()}|${Number(
            line.quantity
          )}|${line.unit}`
      )
      .sort()
      .join('||');

  const askPackagingChoice = (title, okText, cancelText) =>
    new Promise((resolve) => {
      Modal.confirm({
        title,
        okText,
        cancelText,
        onOk: () => resolve('ok'),
        onCancel: () => resolve('cancel'),
      });
    });

  const countValidRecipeIngredients = () => {
    const lines = menuForm.getFieldValue('recipe_lines') || [];
    return lines.filter((line) => line?.name || line?.ingredient_id).length;
  };

  const isZeroSellingPriceValue = (value) => {
    if (value === null || value === undefined || value === '') return false;
    const amount = Number(value);
    return Number.isFinite(amount) && amount === 0;
  };

  const goToPackagingStep = async () => {
    const fieldsToValidate = ['name', 'category', 'selling_price'];
    if (isZeroSellingPriceValue(menuForm.getFieldValue('selling_price'))) {
      fieldsToValidate.push('confirm_zero_price');
    }
    try {
      await menuForm.validateFields(fieldsToValidate);
    } catch {
      setMenuEditorTab('ingredients');
      return;
    }
    if (countValidRecipeIngredients() < 1) {
      message.error('Add at least one ingredient before continuing.');
      setMenuEditorTab('ingredients');
      return;
    }
    setMenuEditorTab('packaging');
  };

  const saveMenuItem = async () => {
    try {
      const values = await menuForm.validateFields();
      // Save is on the packaging step, which used to unmount the ingredient
      // list. validateFields only returns mounted fields, so read the full
      // form store and always send both lists.
      const stored = menuForm.getFieldsValue(true);
      const ingredientLines = (stored.recipe_lines || values.recipe_lines || [])
        .filter((line) => line?.name || line?.ingredient_id)
        .map((line) => ({ ...line, line_role: 'ingredient' }));
      if (ingredientLines.length < 1) {
        message.error('Add at least one ingredient before saving.');
        setMenuEditorTab('ingredients');
        return;
      }
      if (isZeroSellingPriceValue(values.selling_price) && !values.confirm_zero_price) {
        message.error('Confirm that this menu item is not charged ($0).');
        setMenuEditorTab('ingredients');
        return;
      }
      const packagingLines = noPackagingRequired
        ? []
        : (stored.packaging_lines || values.packaging_lines || [])
            .filter((line) => line?.name || line?.ingredient_id)
            .map((line) => ({ ...line, line_role: 'packaging' }));
      if (!noPackagingRequired && packagingLines.length === 0) {
        message.error('Add packaging or choose No packaging required.');
        setMenuEditorTab('packaging');
        return;
      }
      let standardAction = 'decline';
      if (!noPackagingRequired) {
        const category = String(values.category || '').trim();
        let standard = null;
        if (category) {
          try {
            const result = await fetchCurrentPackagingStandard({
              category,
              sizeLabel: values.size_label || '',
            });
            standard = result?.standard || null;
          } catch {
            standard = null;
          }
        }
        const same =
          standard &&
          packagingSignature(packagingLines) === packagingSignature(standard.lines);
        if (same && (!packagingTouchedRef.current || editingMenuItem?.packaging_status === 'standard')) {
          standardAction = 'keep';
        } else if (same) {
          standardAction = 'decline';
        } else if (standard) {
          const choice = await askPackagingChoice(
            'This packaging is different from the saved standard.',
            'Update category standard',
            'Only this item'
          );
          standardAction = choice === 'ok' ? 'update' : 'only_this_item';
        } else if (category) {
          const choice = await askPackagingChoice(
            'Save as packaging standard for this category?',
            'Save standard',
            'Only this item'
          );
          standardAction = choice === 'ok' ? 'save' : 'decline';
        }
      }
      const payload = {
        name: values.name,
        category: values.category || '',
        size_label: values.size_label || '',
        selling_price: values.selling_price,
        notes: values.notes || '',
        recipe_lines: [...ingredientLines, ...packagingLines],
        packaging_decision: noPackagingRequired ? 'none_required' : 'reviewed',
        standard_action: standardAction,
      };
      const saved = editingMenuItem
        ? await updateMenuItem(editingMenuItem.id, payload)
        : await createMenuItem(payload);
      const returningToOrigin = Boolean(editorReturnTabRef.current);
      closeMenuItemEditor({ restoreOrigin: true });
      if (!returningToOrigin) {
        refresh(['dashboard', 'menu']);
      }
      showConfidenceSaveFeedback(saved?.save_feedback, {
        fallback: editingMenuItem ? 'Menu item updated' : 'Menu item created',
        onConfirmPortions: () => {
          if (saved) openEditMenuItem(saved);
        },
      });
    } catch (error) {
      if (error?.errorFields) {
        const fields = error.errorFields.map((field) => field?.name?.[0]);
        if (fields.includes('recipe_lines')) {
          setMenuEditorTab('ingredients');
          message.error('Finish the ingredient lines before saving.');
        } else if (fields.includes('packaging_lines')) {
          setMenuEditorTab('packaging');
          message.error('Finish the packaging lines before saving.');
        }
        return;
      }
      message.error(error?.response?.data?.error || 'Failed to save menu item');
    }
  };

  const _stopSquareImportPoll = () => {
    if (squareImportPollRef.current) {
      clearInterval(squareImportPollRef.current);
      squareImportPollRef.current = null;
    }
  };

  const handleImportMenuFromSquare = async () => {
    if (importingMenuFromSquare) return;

    const promptConnectSquare = () => {
      Modal.confirm({
        title: 'Square POS not connected',
        content:
          'Connect Square POS first, then fetch menu items from your POS.',
        okText: 'Connect Square',
        cancelText: 'Close',
        onOk: () => navigate('/dashboard/pos-integrations'),
      });
    };

    if (dashboard?.intelligence && dashboard.intelligence.pos_connected === false) {
      promptConnectSquare();
      return;
    }

    try {
      setImportingMenuFromSquare(true);
      const result = await importSquareMenuItems();
      if (!result?.success) {
        const failText = result?.error || result?.message || '';
        if (/not connected|connect square/i.test(String(failText))) {
          promptConnectSquare();
        } else {
          message.error(failText || 'Failed to start Square import');
        }
        setImportingMenuFromSquare(false);
        return;
      }
      const jobId = result.job_id;
      setSquareImportJobId(jobId);
      message.loading({ content: 'Fetching menu from POS…', key: 'sq-import', duration: 0 });

      squareImportPollRef.current = setInterval(async () => {
        try {
          const poll = await pollSquareImportStatus(jobId);
          if (poll.status === 'done') {
            _stopSquareImportPoll();
            setImportingMenuFromSquare(false);
            setSquareImportJobId(null);
            const created = Number(poll.created_count || 0);
            const updated = Number(poll.updated_count || 0);
            message.success({
              content: `Square import complete: ${created} created, ${updated} updated.`,
              key: 'sq-import',
              duration: 4,
            });
            await refresh(['dashboard', 'menu']);
          } else if (poll.status === 'error') {
            _stopSquareImportPoll();
            setImportingMenuFromSquare(false);
            setSquareImportJobId(null);
            message.error({ content: poll.error || 'Square import failed', key: 'sq-import', duration: 5 });
          }
        } catch {
          // keep polling on transient network errors
        }
      }, 3000);
    } catch (error) {
      setImportingMenuFromSquare(false);
      setSquareImportJobId(null);
      const data = error?.response?.data;
      const failText = data?.error || data?.message || '';
      if (
        data?.code === 'square_not_connected' ||
        /not connected|connect square/i.test(String(failText))
      ) {
        promptConnectSquare();
      } else {
        message.error(failText || 'Failed to fetch menu from POS');
      }
    }
  };

  const handleBuildFromPhoto = async () => {
    if (!photoFile) {
      message.error('Please choose a photo first');
      return;
    }
    const sizeError = validateImageFileSize(photoFile);
    if (sizeError) {
      message.error(sizeError);
      return;
    }
    setBuildingDraft(true);
    try {
      const result = await createPhotoDraft({
        image: photoFile,
        menuItemName: photoMenuName,
      });
      setDraftResult(result);
      const lines = (result?.draft?.lines || []).map((line) => ({
        draft_line_id: line.id,
        name: line.name,
        quantity: Number(line.suggested_portion),
        unit: line.unit,
        is_confirmed: true,
        exclude: false,
        line_type: line.line_type,
        confidence: line.confidence,
        matched_ingredient_id: line.matched_ingredient_id,
        matched_ingredient_name: line.matched_ingredient_name,
        cost_per_standardized_unit: line.cost_per_standardized_unit,
        line_cost_estimate: line.line_cost_estimate,
        needs_pricing: line.needs_pricing,
      }));
      setDraftLines(lines);
      setDraftSellingPrice('0.00');
      message.success('LIO created a draft. Review before confirming.');
      handleTabChange('drafts');
      refresh(['dashboard']);
    } catch (error) {
      const data = error?.response?.data;
      if (isApiTimeoutError(error)) {
        setPhotoModalOpen(false);
        setPhotoFile(null);
        setPhotoMenuName('');
        handleSlowAiUpload('drafts');
        return;
      }
      message.error(data?.error || 'Failed to build recipe from photo');
      if (data?.upgrade_required || data?.limit_reached) {
        // keep modal open so user can see message
      }
    } finally {
      setBuildingDraft(false);
    }
  };

  const handleConfirmDraft = async () => {
    if (!draftResult?.draft?.id) return;
    setConfirmingDraft(true);
    try {
      const result = await confirmRecipeDraft(draftResult.draft.id, {
        selling_price: draftSellingPrice,
        lines: draftLines.map((line) => ({
          draft_line_id: line.draft_line_id,
          name: line.name,
          quantity: line.quantity,
          unit: line.unit,
          is_confirmed: line.is_confirmed,
          exclude: line.exclude,
        })),
      });
      const menuItem = result?.menu_item;
      setPhotoModalOpen(false);
      setPhotoFile(null);
      setDraftResult(null);
      setDraftLines([]);
      setPhotoMenuName('');
      setDraftSellingPrice('0.00');
      await refresh(['dashboard', 'menu', 'drafts']);
      showConfidenceSaveFeedback(result?.save_feedback || menuItem?.save_feedback, {
        fallback: 'Draft confirmed. Continue editing the recipe below.',
        onConfirmPortions: () => {
          if (menuItem) openEditMenuItem(menuItem);
        },
      });
      if (menuItem) {
        openEditMenuItem(menuItem);
      }
      handleTabChange('menu');
    } catch (error) {
      message.error(error?.response?.data?.error || 'Failed to confirm draft');
    } finally {
      setConfirmingDraft(false);
    }
  };

  const handleScanPrintedMenu = async () => {
    if (!menuScanFile) {
      message.error('Please choose a menu image or PDF first');
      return;
    }
    const sizeError = validateFileUploadSize(menuScanFile);
    if (sizeError) {
      message.error(sizeError);
      return;
    }
    setScanningPrintedMenu(true);
    try {
      const result = await scanPrintedMenu({ file: menuScanFile });
      setMenuScanResult(result);
      message.success(
        result?.message || `Imported ${result?.created_count || 0} menu item(s).`
      );
      await refresh(['dashboard', 'menu']);
    } catch (error) {
      const data = error?.response?.data;
      if (isApiTimeoutError(error)) {
        message.warning(
          'Menu scan is taking longer than usual. Refresh Menu Items shortly.'
        );
        setMenuScanModalOpen(false);
        setMenuScanFile(null);
        handleTabChange('menu');
        return;
      }
      message.error(data?.error || 'Failed to scan printed menu');
    } finally {
      setScanningPrintedMenu(false);
    }
  };

  if (planLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spin size="large" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <FoodCostingLiteGate restaurantId={restaurantId} planName={planName} navigate={navigate} />
    );
  }

  if (!restaurantId || !locationId) {
    return (
      <div className="p-4">
        <Alert
          type="warning"
          showIcon
          message="Select a restaurant and location first"
          description="Food Costing is location-scoped. Choose a location from the header, then reopen this page."
        />
      </div>
    );
  }

  const ingredientColumns = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
    },
    {
      title: 'Type',
      dataIndex: 'item_type',
      key: 'item_type',
      width: 140,
      render: (v) =>
        v === 'packaging' ? (
          <Tag color="purple">Packaging</Tag>
        ) : (
          <Tag color="green">Ingredient</Tag>
        ),
    },
    {
      title: 'Category',
      dataIndex: 'category',
      key: 'category',
      render: (v) => v || '—',
      sorter: (a, b) =>
        String(a.category || '').localeCompare(String(b.category || '')),
    },
    {
      title: 'Vendor',
      dataIndex: 'vendor',
      key: 'vendor',
      render: (vendorId) =>
        vendors.find((v) => v.id === vendorId)?.name || '—',
    },
    {
      title: 'Purchase',
      key: 'purchase',
      render: (_, r) => {
        // Packaging is purchase unit × contents only — never show leftover
        // ingredient-style inner packs (they double-count unit cost).
        const isPackaging = r.item_type === 'packaging';
        const inner =
          !isPackaging && r.purchase_inner_pack_qty && r.purchase_inner_pack_type
            ? `${r.purchase_inner_pack_qty} ${r.purchase_inner_pack_type}`
            : '';
        const contents = r.purchase_contents_qty
          ? `${r.purchase_contents_qty} ${r.purchase_contents_unit || ''}`.trim()
          : '';
        const pack = r.purchase_unit_label || 'case';
        if (inner && contents) return `${r.purchase_pack_qty || 1} ${pack} · ${inner} · ${contents}`;
        if (contents) return `${r.purchase_pack_qty || 1} ${pack} · ${contents}`;
        return r.purchase_unit_label || '—';
      },
    },
    { title: 'Unit', dataIndex: 'standardized_unit', key: 'unit', width: 90 },
    {
      title: 'Yield',
      key: 'yield',
      width: 110,
      render: (_, r) => {
        const source = r.yield_source;
        if (source === 'lio_estimate') return <Tag color="orange">LIO est.</Tag>;
        if (r.yield_percent != null && r.yield_percent !== '') {
          return `${Number(r.yield_percent).toFixed(1)}%`;
        }
        return '—';
      },
    },
    {
      title: 'Cost / unit',
      dataIndex: 'cost_per_standardized_unit',
      key: 'cost',
      render: (v) => `$${Number(v || 0).toFixed(4)}`,
      sorter: (a, b) =>
        Number(a.cost_per_standardized_unit || 0) -
        Number(b.cost_per_standardized_unit || 0),
    },
    {
      title: 'Catch weight',
      dataIndex: 'is_catch_weight',
      key: 'cw',
      render: (v) => (v ? <Tag color="blue">Yes</Tag> : <Tag>No</Tag>),
    },
    {
      title: 'Cost status',
      dataIndex: 'is_estimated_cost',
      key: 'est',
      render: (v) =>
        v ? <Tag color="orange">Estimated</Tag> : <Tag color="green">Confirmed</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => openEditIngredient(record)}>
            Edit
          </Button>
          <Popconfirm
            title="Delete this ingredient?"
            onConfirm={async () => {
              await deleteIngredient(record.id);
              message.success('Ingredient deleted');
              refresh(['dashboard', 'ingredients', 'menu']);
            }}
          >
            <Button size="small" danger>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const menuColumns = [
    {
      title: 'Item',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <button
          type="button"
          className="text-left font-medium text-[#FF8132] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            goToMenuItem(record);
          }}
        >
          {name}
        </button>
      ),
    },
    {
      title: 'Sell price',
      dataIndex: 'selling_price',
      key: 'price',
      render: (v) => `$${Number(v || 0).toFixed(2)}`,
    },
    {
      title: 'Plate cost',
      key: 'plate',
      render: (_, r) => {
        if (!r.current_recipe) return '—';
        if (r.cost_available === false && Number(r.current_recipe.plate_cost || 0) === 0) {
          return 'Cost unavailable';
        }
        return `$${Number(r.current_recipe.plate_cost || 0).toFixed(2)}`;
      },
    },
    {
      title: 'Food cost %',
      key: 'fc',
      render: (_, r) => {
        if (!r.current_recipe) return '—';
        if (r.cost_available === false && Number(r.current_recipe.plate_cost || 0) === 0) {
          return 'Cost unavailable';
        }
        if (r.current_recipe.food_cost_percent == null) return '—';
        return `${Number(r.current_recipe.food_cost_percent).toFixed(1)}%`;
      },
    },
    {
      title: <ConfidenceLabel>Confidence</ConfidenceLabel>,
      dataIndex: 'confidence_score',
      key: 'conf',
      render: (v) => confidenceTag(v),
    },
    {
      title: 'Source',
      dataIndex: 'source',
      key: 'source',
      render: (v) => <Tag>{v}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => openEditMenuItem(record)}>
            Edit
          </Button>
          <Popconfirm
            title="Delete this menu item permanently?"
            description="This cannot be undone."
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              try {
                await archiveMenuItem(record.id);
                message.success('Menu item deleted');
                refresh(['dashboard', 'menu']);
              } catch (err) {
                message.error(err?.response?.data?.error || 'Failed to delete menu item');
              }
            }}
          >
            <Button size="small" danger>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const dashboardSortField = dashboardMenuOrdering.replace(/^-/, '');
  const dashboardSortOrder = dashboardMenuOrdering.startsWith('-')
    ? 'descend'
    : 'ascend';

  const dashboardMenuColumns = [
    {
      title: 'Item',
      dataIndex: 'name',
      key: 'name',
      sorter: true,
      sortOrder: dashboardSortField === 'name' ? dashboardSortOrder : null,
      sortDirections: ['ascend', 'descend', 'ascend'],
      render: (name, record) => (
        <button
          type="button"
          className="text-left font-medium text-[#FF8132] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            goToMenuItem(record);
          }}
        >
          {name}
        </button>
      ),
    },
    {
      title: 'Selling price',
      dataIndex: 'selling_price',
      key: 'selling_price',
      sorter: true,
      sortOrder: dashboardSortField === 'selling_price' ? dashboardSortOrder : null,
      sortDirections: ['ascend', 'descend', 'ascend'],
      render: (v) => `$${Number(v || 0).toFixed(2)}`,
    },
    {
      title: 'Food cost %',
      key: 'food_cost_percent',
      sorter: true,
      sortOrder: dashboardSortField === 'food_cost_percent' ? dashboardSortOrder : null,
      sortDirections: ['ascend', 'descend', 'ascend'],
      render: (_, r) =>
        r.current_recipe?.food_cost_percent != null
          ? `${Number(r.current_recipe.food_cost_percent).toFixed(1)}%`
          : '—',
    },
    {
      title: <ConfidenceLabel>Confidence</ConfidenceLabel>,
      dataIndex: 'confidence_score',
      key: 'confidence_score',
      sorter: true,
      sortOrder: dashboardSortField === 'confidence_score' ? dashboardSortOrder : null,
      sortDirections: ['ascend', 'descend', 'ascend'],
      render: (v) => confidenceTag(v),
    },
    {
      title: 'Source',
      dataIndex: 'source',
      key: 'source',
      sorter: true,
      sortOrder: dashboardSortField === 'source' ? dashboardSortOrder : null,
      sortDirections: ['ascend', 'descend', 'ascend'],
      render: (v) => <Tag>{v}</Tag>,
    },
  ];

  const menuItemExpandable = {
    expandedRowRender: (record) => {
      const tips = record.improvement_suggestions || [];
      if (!tips.length) {
        return (
          <p className="text-sm text-gray-500 mb-0">
            No improvement suggestions — confidence looks solid.
          </p>
        );
      }
      return (
        <div className="space-y-2 py-1">
          <p className="text-sm text-gray-600 mb-2">
            Click a suggestion to jump to the fix (menu item, ingredient, or invoice):
          </p>
          {tips.map((tip, idx) => {
            const suggestion = normalizeConfidenceSuggestion(tip);
            return (
              <div
                key={`${record.id}-tip-${idx}`}
                className="rounded-lg border border-orange-100 bg-orange-50/60 px-3 py-2"
              >
                <button
                  type="button"
                  className="w-full text-left text-sm text-gray-800 hover:text-[#FF8132] bg-transparent border-0 p-0 cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleConfidenceSuggestionClick(record, tip);
                  }}
                >
                  <span className="text-[#FF8132] font-medium mr-2">Fix →</span>
                  {suggestion.text}
                </button>
                {suggestion.secondary_action === 'upload_invoice' ? (
                  <button
                    type="button"
                    className="mt-1 text-xs text-[#FF8132] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleConfidenceSuggestionClick(record, {
                        ...suggestion,
                        action: 'upload_invoice',
                      });
                    }}
                  >
                    Or upload a vendor invoice instead
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      );
    },
  };

  const categoryColumns = [
    { title: 'Category', dataIndex: 'category', key: 'category' },
    {
      title: 'Items',
      dataIndex: 'count',
      key: 'count',
      width: 120,
    },
  ];

  return (
    <div className="p-2 md:p-4">
      <PageHeaderSection
        title="Menu Intelligence"
        description="Understand your menu. Improve your margins. Grow your profits."
        right={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                refresh(['dashboard']);
                loadTabData(activeTab);
              }}
              loading={loading}
            >
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<CameraOutlined />}
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={() => {
                setPhotoModalOpen(true);
                setDraftResult(null);
                setDraftLines([]);
                setPhotoFile(null);
              }}
            >
              Build from Photo with LIO
            </Button>
            <Button
              icon={<UploadOutlined />}
              onClick={async () => {
                await ensureModalData();
                invoiceForm.resetFields();
                setInvoiceFile(null);
                setExtractWithAi(true);
                setInvoiceModalOpen(true);
              }}
            >
              Upload invoice
            </Button>
          </Space>
        }
      />

      <FranchiseFoodCostPackagesPanel
        restaurantId={restaurantId}
        locationId={locationId}
        packages={sharedPackages}
        onImported={() => {
          reloadSharedPackages();
          refresh(['dashboard', 'menu', 'ingredients']);
          loadTabData(activeTab);
        }}
      />

      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        destroyInactiveTabPane
        items={[
          {
            key: 'dashboard',
            label: 'Dashboard',
            children: (
              <MenuIntelligenceDashboard
                loading={loading}
                dashboard={dashboard}
                dateFrom={intelDateFrom}
                dateTo={intelDateTo}
                onDateChange={handleIntelligenceDates}
                onRefresh={() => {
                  refresh(['dashboard']);
                  loadTabData('dashboard');
                }}
                onAction={(action, payload) => {
                  if (action === 'import_shared') {
                    const pending = sharedPackages.find(
                      (row) =>
                        row.allowed_mode === 'copy_customize' && !row.already_copied
                    );
                    if (!pending) {
                      message.info(
                        'No shared food costing is ready to import. Use Shared Food Costing above to view packages.'
                      );
                      return;
                    }
                    importSharedPackage({
                      row: pending,
                      restaurantId,
                      locationId,
                      onSuccess: () => {
                        reloadSharedPackages();
                        refresh(['dashboard', 'menu', 'ingredients']);
                        loadTabData('dashboard');
                      },
                    });
                    return;
                  }
                  handleIntelligenceAction(action, payload || {});
                }}
                hasSharedPackages={hasSharedPackages}
              />
            ),
          },
          {
            key: 'drafts',
            label: `Drafts${
              (dashboard?.pending_drafts ?? draftTotal)
                ? ` (${dashboard?.pending_drafts ?? draftTotal})`
                : ''
            }`,
            children: (
              <Card
                className="shadow-sm"
                title="Pending LIO drafts"
                extra={
                  <Button
                    type="primary"
                    icon={<CameraOutlined />}
                    className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                    onClick={() => {
                      setPhotoModalOpen(true);
                      setDraftResult(null);
                      setDraftLines([]);
                      setPhotoFile(null);
                    }}
                  >
                    Build from Photo
                  </Button>
                }
              >
                <Alert
                  className="mb-4"
                  type="info"
                  showIcon
                  message="Drafts from Food Costing photo builds and Lio chat appear here until you confirm or discard them."
                />
                <Table
                  rowKey="id"
                  loading={loading}
                  dataSource={drafts}
                  pagination={{
                    current: draftPage,
                    pageSize: 20,
                    total: draftTotal,
                    showSizeChanger: false,
                    onChange: (page) => loadTabData('drafts', { page }),
                  }}
                  locale={{
                    emptyText:
                      'No pending drafts. Build from a photo here or attach a plate photo in Lio chat.',
                  }}
                  expandable={{
                    expandedRowRender: (record) => (
                      <Table
                        size="small"
                        pagination={false}
                        rowKey="id"
                        dataSource={record.lines || []}
                        columns={[
                          { title: 'Ingredient', dataIndex: 'name', key: 'name' },
                          {
                            title: 'Portion',
                            key: 'portion',
                            render: (_, line) =>
                              `${line.suggested_portion} ${line.unit}`,
                          },
                          {
                            title: 'Type',
                            dataIndex: 'line_type',
                            key: 'type',
                            render: (v) => <Tag>{v}</Tag>,
                          },
                          {
                            title: <ConfidenceLabel>Confidence</ConfidenceLabel>,
                            dataIndex: 'confidence',
                            key: 'conf',
                          },
                        ]}
                      />
                    ),
                  }}
                  columns={[
                    {
                      title: 'Menu item',
                      dataIndex: 'menu_item_name_guess',
                      key: 'name',
                      render: (v) => v || 'Untitled draft',
                    },
                    {
                      title: 'Source',
                      dataIndex: 'source',
                      key: 'source',
                      width: 120,
                      render: (v) => (
                        <Tag color={v === 'lio' ? 'purple' : 'blue'}>
                          {v === 'lio' ? 'Lio chat' : 'Photo build'}
                        </Tag>
                      ),
                    },
                    {
                      title: 'Ingredients',
                      key: 'lines',
                      width: 110,
                      render: (_, r) => (r.lines || []).length,
                    },
                    {
                      title: <ConfidenceLabel>Confidence</ConfidenceLabel>,
                      dataIndex: 'starting_confidence_score',
                      key: 'conf',
                      render: (v) => confidenceTag(v),
                    },
                    {
                      title: 'Created',
                      dataIndex: 'created_at',
                      key: 'created',
                      render: (v) =>
                        v ? new Date(v).toLocaleString() : '—',
                    },
                    {
                      title: 'Actions',
                      key: 'actions',
                      render: (_, record) => (
                        <Space wrap>
                          <Button
                            size="small"
                            type="primary"
                            className="!bg-[#FF8132] border-none"
                            onClick={() => openDraftReview(record)}
                          >
                            Review & confirm
                          </Button>
                          <Popconfirm
                            title="Discard this draft?"
                            onConfirm={() => handleDiscardDraft(record.id)}
                          >
                            <Button size="small" danger>
                              Discard
                            </Button>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'menu',
            label: 'Menu Items',
            children: (
              <Card
                className="shadow-sm"
                extra={
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      className="w-36 [&_.ant-select-selector]:!h-8 [&_.ant-select-selector]:flex [&_.ant-select-selector]:items-center"
                      value={menuSortBy}
                      onChange={handleMenuSortByChange}
                      options={[
                        { value: 'item', label: 'Menu item' },
                        { value: 'category', label: 'Category' },
                      ]}
                    />
                    <AutoComplete
                      className="w-56 sm:w-64 [&_.ant-select-selector]:!h-8 [&_.ant-select-selector]:!py-0 [&_.ant-select-selector]:flex [&_.ant-select-selector]:items-center"
                      options={menuItemSearchOptions}
                      value={menuItemSearch}
                      onChange={setMenuItemSearch}
                      onSelect={setMenuItemSearch}
                      allowClear
                    >
                      <Input.Search
                        allowClear
                        placeholder="Search menu items…"
                        className="h-8"
                      />
                    </AutoComplete>
                    <Button
                      className="h-8"
                      icon={<CameraOutlined />}
                      loading={scanningPrintedMenu}
                      onClick={() => {
                        setMenuScanFile(null);
                        setMenuScanResult(null);
                        setMenuScanModalOpen(true);
                      }}
                    >
                      Scan printed menu with LIO
                    </Button>
                    <Button
                      className="h-8"
                      icon={<ReloadOutlined />}
                      loading={importingMenuFromSquare}
                      onClick={handleImportMenuFromSquare}
                    >
                      Fetch from POS
                    </Button>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      className="h-8 !bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                      onClick={openCreateMenuItem}
                    >
                      Add menu item
                    </Button>
                  </div>
                }
              >
                {highImpactFilter?.ids?.length ? (
                  <Alert
                    className="mb-4"
                    type="info"
                    showIcon
                    message="High-impact items"
                    description={
                      highImpactFilter.sharePct
                        ? `These ${highImpactFilter.ids.length} items make up about ${Math.round(highImpactFilter.sharePct)}% of sales. Finish these before the rest of the menu.`
                        : `These ${highImpactFilter.ids.length} items drive most of your sales. Finish these before the rest of the menu.`
                    }
                    action={
                      <Button size="small" onClick={clearHighImpactFilter}>
                        Show all menu items
                      </Button>
                    }
                  />
                ) : null}
                {menuSortBy === 'category' ? (
                  <Table
                    rowKey="key"
                    loading={loading || loadingCategoryMenu}
                    dataSource={paginatedCategoryGroups}
                    columns={categoryColumns}
                    pagination={{
                      current: categoryPage,
                      pageSize: categoryPageSize,
                      total: menuItemsByCategory.length,
                      showSizeChanger: true,
                      pageSizeOptions: ['5', '10', '20', '50'],
                      onChange: (page, pageSize) => {
                        setCategoryPage(page);
                        if (pageSize) setCategoryPageSize(pageSize);
                      },
                    }}
                    expandable={{
                      expandedRowRender: (group) => (
                        <Table
                          rowKey="id"
                          size="small"
                          dataSource={group.items}
                          columns={menuColumns}
                          pagination={false}
                          expandable={menuItemExpandable}
                        />
                      ),
                    }}
                  />
                ) : (
                  <Table
                    rowKey="id"
                    loading={loading}
                    dataSource={filteredMenuItems}
                    columns={menuColumns}
                    pagination={{
                      current: menuPage,
                      pageSize: menuPageSize,
                      total: menuTotal,
                      showSizeChanger: true,
                      onChange: handleMenuPageChange,
                    }}
                    expandable={menuItemExpandable}
                  />
                )}
              </Card>
            ),
          },
          {
            key: 'vendors',
            label: `Vendors${vendors.length ? ` (${vendors.length})` : ''}`,
            children: (
              <Card
                className="shadow-sm"
                title="Vendors"
                extra={
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                    onClick={openCreateVendor}
                  >
                    Add vendor
                  </Button>
                }
              >
                <Alert
                  className="mb-4"
                  type="info"
                  showIcon
                  message="Vendors are used on ingredients and invoices (Sysco, US Foods, local suppliers, etc.)."
                />
                <Table
                  rowKey="id"
                  loading={loading}
                  dataSource={vendors}
                  pagination={{ pageSize: 10 }}
                  locale={{ emptyText: 'No vendors yet. Add your suppliers here.' }}
                  columns={[
                    { title: 'Name', dataIndex: 'name', key: 'name' },
                    {
                      title: 'Ingredients',
                      key: 'ings',
                      width: 120,
                      render: (_, record) =>
                        ingredients.filter((ing) => ing.vendor === record.id).length,
                    },
                    {
                      title: 'Invoices',
                      key: 'inv',
                      width: 100,
                      render: (_, record) =>
                        invoices.filter((inv) => inv.vendor === record.id).length,
                    },
                    {
                      title: 'Created',
                      dataIndex: 'created_at',
                      key: 'created',
                      render: (v) => (v ? new Date(v).toLocaleString() : '—'),
                    },
                    {
                      title: 'Actions',
                      key: 'actions',
                      render: (_, record) => (
                        <Space>
                          <Button size="small" onClick={() => openEditVendor(record)}>
                            Edit
                          </Button>
                          <Popconfirm
                            title="Archive this vendor?"
                            onConfirm={async () => {
                              await archiveVendor(record.id);
                              message.success('Vendor archived');
                              refresh(['vendors']);
                            }}
                          >
                            <Button size="small" danger>
                              Archive
                            </Button>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'invoices',
            label: `Invoices${
              invoices.filter((i) =>
                ['pending_review', 'partially_matched'].includes(i.status)
              ).length
                ? ` (${
                    invoices.filter((i) =>
                      ['pending_review', 'partially_matched'].includes(i.status)
                    ).length
                  })`
                : ''
            }`,
            children: (
              <Card
                className="shadow-sm"
                title="Vendor invoices"
                extra={
                  <Button
                    type="primary"
                    icon={<UploadOutlined />}
                    className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                    onClick={() => {
                      invoiceForm.resetFields();
                      setInvoiceFile(null);
                      setExtractWithAi(true);
                      setInvoiceModalOpen(true);
                    }}
                  >
                    Upload invoice
                  </Button>
                }
              >
                <Alert
                  className="mb-4"
                  type="info"
                  showIcon
                  message="Upload a vendor invoice photo (LIO can extract lines) or enter lines manually. After you apply prices, Growlio shows what changed and what still needs review."
                />
                <Table
                  rowKey="id"
                  loading={loading}
                  dataSource={invoices}
                  pagination={{
                    current: invoicePage,
                    pageSize: 20,
                    total: invoiceTotal,
                    showSizeChanger: false,
                    onChange: (page) => loadTabData('invoices', { page }),
                  }}
                  locale={{ emptyText: 'No invoices yet. Upload one to update ingredient costs.' }}
                  expandable={{
                    expandedRowRender: (record) => (
                      <Table
                        size="small"
                        pagination={false}
                        rowKey="id"
                        dataSource={record.lines || []}
                        columns={[
                          { title: 'Line item', dataIndex: 'raw_name', key: 'raw' },
                          {
                            title: 'Matched ingredient',
                            dataIndex: 'ingredient_name',
                            key: 'ing',
                            render: (v) => v || <Tag color="orange">Unmatched</Tag>,
                          },
                          {
                            title: 'Weight',
                            key: 'wt',
                            render: (_, line) =>
                              line.is_catch_weight && line.actual_weight != null
                                ? `${line.actual_weight} ${line.actual_weight_unit || ''}`
                                : '—',
                          },
                          {
                            title: 'Total',
                            dataIndex: 'total_cost',
                            key: 'cost',
                            render: (v) => `$${Number(v || 0).toFixed(2)}`,
                          },
                          {
                            title: 'Review',
                            dataIndex: 'needs_review',
                            key: 'rev',
                            render: (v) =>
                              v ? <Tag color="orange">Needs review</Tag> : <Tag color="green">OK</Tag>,
                          },
                        ]}
                      />
                    ),
                  }}
                  columns={[
                    {
                      title: 'Invoice #',
                      dataIndex: 'invoice_number',
                      key: 'num',
                      render: (v) => v || '—',
                    },
                    {
                      title: 'Vendor',
                      dataIndex: 'vendor_name',
                      key: 'vendor',
                      render: (v) => v || '—',
                    },
                    {
                      title: 'Date',
                      dataIndex: 'invoice_date',
                      key: 'date',
                      render: (v) => v || '—',
                    },
                    {
                      title: 'Lines',
                      key: 'lines',
                      width: 80,
                      render: (_, r) => (r.lines || []).length,
                    },
                    {
                      title: 'Status',
                      dataIndex: 'status',
                      key: 'status',
                      render: (v) => {
                        const color =
                          v === 'matched'
                            ? 'green'
                            : v === 'partially_matched'
                              ? 'orange'
                              : 'blue';
                        return <Tag color={color}>{String(v || '').replaceAll('_', ' ')}</Tag>;
                      },
                    },
                    {
                      title: 'Created',
                      dataIndex: 'created_at',
                      key: 'created',
                      render: (v) => (v ? new Date(v).toLocaleString() : '—'),
                    },
                    {
                      title: 'Actions',
                      key: 'actions',
                      render: (_, record) => (
                        <Space wrap>
                          <Button
                            size="small"
                            type="primary"
                            className="!bg-[#FF8132] border-none"
                            onClick={() => openInvoiceReview(record)}
                          >
                            Review & apply
                          </Button>
                          <Popconfirm
                            title="Discard this invoice?"
                            onConfirm={async () => {
                              await discardInvoice(record.id);
                              message.success('Invoice discarded');
                              refresh(['dashboard', 'invoices']);
                            }}
                          >
                            <Button size="small" danger>
                              Discard
                            </Button>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'ingredients',
            label: 'Ingredients & Packaging',
            children: (
              <Card
                className="shadow-sm"
                extra={
                  <Space wrap>
                    <Button
                      icon={<PlusOutlined />}
                      className="!border-[#FF8132] !text-[#FF8132]"
                      onClick={openCreateIngredient}
                    >
                      Add Ingredient
                    </Button>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                      onClick={() => openCreatePackaging()}
                    >
                      Add Packaging
                    </Button>
                  </Space>
                }
              >
                <div className="mb-4 flex flex-wrap gap-3">
                  <Space.Compact>
                    {[
                      { key: 'all', label: 'All Items' },
                      { key: 'ingredient', label: 'Ingredients' },
                      { key: 'packaging', label: 'Packaging & Disposables' },
                    ].map((opt) => (
                      <Button
                        key={opt.key}
                        type={ingredientTypeFilter === opt.key ? 'primary' : 'default'}
                        className={
                          ingredientTypeFilter === opt.key
                            ? '!bg-[#FF8132] border-none'
                            : undefined
                        }
                        onClick={() => {
                          setIngredientTypeFilter(opt.key);
                          setIngredientPage(1);
                        }}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </Space.Compact>
                  <Input.Search
                    allowClear
                    placeholder="Search items…"
                    className="max-w-xs"
                    value={ingredientSearch}
                    onChange={(e) => setIngredientSearch(e.target.value)}
                  />
                  <Select
                    allowClear
                    placeholder="Category"
                    className="min-w-[160px]"
                    value={ingredientCategory || undefined}
                    onChange={(v) => setIngredientCategory(v || '')}
                    options={[
                      ...Array.from(
                        new Set(
                          ingredients
                            .map((i) => i.category)
                            .filter(Boolean)
                        )
                      ),
                    ].map((c) => ({ value: c, label: c }))}
                  />
                  <Select
                    className="min-w-[180px]"
                    value={ingredientOrdering}
                    onChange={setIngredientOrdering}
                    options={[
                      { value: 'name', label: 'Sort: Name A–Z' },
                      { value: '-name', label: 'Sort: Name Z–A' },
                      { value: 'category', label: 'Sort: Category A–Z' },
                      { value: '-category', label: 'Sort: Category Z–A' },
                      {
                        value: 'cost_per_standardized_unit',
                        label: 'Sort: Cost low→high',
                      },
                      {
                        value: '-cost_per_standardized_unit',
                        label: 'Sort: Cost high→low',
                      },
                    ]}
                  />
                </div>
                <Table
                  rowKey="id"
                  loading={loading}
                  dataSource={ingredients}
                  columns={ingredientColumns}
                  pagination={{
                    current: ingredientPage,
                    pageSize: ingredientPageSize,
                    total: ingredientTotal || ingredients.length,
                    showSizeChanger: true,
                    pageSizeOptions: ['25', '50', '100', '500'],
                    showTotal: (total) => `${total} items`,
                    onChange: handleIngredientPageChange,
                  }}
                />
              </Card>
            ),
          },
          {
            key: 'simulator',
            label: 'Simulator',
            children:
              activeTab === 'simulator' ? <MenuProfitabilitySimulator /> : null,
          },
        ]}
      />

      <IngredientEntryModal
        open={ingredientModalOpen}
        editingIngredient={editingIngredient}
        ingredients={ingredients}
        vendors={vendors}
        focus={ingredientModalFocus}
        prefill={ingredientPrefill}
        allowAddAnother={
          !editingIngredient &&
          invoiceLineAddingIndex == null &&
          menuLineAttach == null
        }
        onCancel={closeIngredientModalAndRestore}
        saveIngredient={persistIngredient}
        onVendorsChanged={() => refresh(['vendors'])}
        onSaved={(result, options = {}) => {
          const saved = result?.useExisting || result;
          const lineIndex = invoiceLineAddingIndex;
          const menuAttach = menuLineAttach;
          if (result?.useExisting && lineIndex == null && !menuAttach) {
            setEditingIngredient(result.useExisting);
            return;
          }
          if (menuAttach) {
            attachCatalogItemToMenuLine(
              menuAttach.listName,
              menuAttach.lineIndex,
              { ...saved, item_type: saved?.item_type || 'ingredient' }
            );
          } else if (lineIndex != null) {
            attachIngredientToInvoiceLine(lineIndex, {
              ...saved,
              item_type: saved?.item_type || 'ingredient',
            });
          }
          setIngredientTypeFilter('all');
          setIngredientPage(1);
          refresh(['dashboard', 'menu', 'ingredients']);
          if (options.addAnother) {
            setEditingIngredient(null);
            setIngredientPrefill(null);
            setIngredientModalFocus(null);
            return;
          }
          closeIngredientModalAndRestore();
        }}
      />

      <PackagingEntryModal
        open={packagingModalOpen}
        editingItem={editingPackaging}
        vendors={vendors}
        prefill={packagingPrefill}
        allowAddAnother={
          !editingPackaging &&
          invoiceLineAddingIndex == null &&
          menuLineAttach == null
        }
        onCancel={() => {
          setPackagingModalOpen(false);
          setEditingPackaging(null);
          setPackagingPrefill(null);
          setInvoiceLineAddingIndex(null);
          setMenuLineAttach(null);
          // Standalone packaging edit from Action Center → return to dashboard.
          if (editorReturnTabRef.current && !menuModalOpen) {
            returnToEditorOrigin();
          }
        }}
        saveIngredient={persistIngredient}
        onVendorsChanged={() => refresh(['vendors'])}
        onSaved={(result, options = {}) => {
          const lineIndex = invoiceLineAddingIndex;
          const menuAttach = menuLineAttach;
          const saved = { ...result, item_type: 'packaging' };
          if (menuAttach) {
            attachCatalogItemToMenuLine(
              menuAttach.listName,
              menuAttach.lineIndex,
              saved
            );
          } else if (lineIndex != null) {
            attachIngredientToInvoiceLine(lineIndex, saved);
            setInvoiceLines((prev) => {
              const next = [...prev];
              if (!next[lineIndex]) return prev;
              next[lineIndex] = {
                ...next[lineIndex],
                item_classification: 'packaging',
                is_non_food: false,
              };
              return next;
            });
          }
          setIngredientTypeFilter('all');
          setIngredientPage(1);
          setIngredients((prev) => {
            if (!saved?.id) return prev;
            const rest = prev.filter((row) => String(row.id) !== String(saved.id));
            return [saved, ...rest];
          });
          refresh(['dashboard', 'menu', 'ingredients']);
          if (options.addAnother) {
            setEditingPackaging(null);
            setPackagingPrefill(null);
            return;
          }
          setPackagingModalOpen(false);
          setEditingPackaging(null);
          setPackagingPrefill(null);
          setInvoiceLineAddingIndex(null);
          setMenuLineAttach(null);
          // Keep Action Center return when packaging was attached inside the menu editor.
          if (editorReturnTabRef.current && !menuModalOpen && !menuAttach) {
            returnToEditorOrigin();
          }
        }}
      />

      {/* Menu item modal */}
      <Modal
        title={editingMenuItem ? 'Edit menu item' : 'Add menu item'}
        open={menuModalOpen}
        onCancel={() => closeMenuItemEditor({ restoreOrigin: true })}
        footer={null}
        centered
        destroyOnClose
        width="min(860px, calc(100vw - 32px))"
        className="menu-item-editor-modal"
        styles={{
          content: {
            maxHeight: 'calc(100vh - 24px)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            padding: 0,
          },
          header: {
            margin: 0,
            padding: '16px 20px 12px',
            flexShrink: 0,
          },
          body: {
            flex: 1,
            minHeight: 0,
            overflowX: 'hidden',
            overflowY: 'auto',
            padding: '4px 20px 0',
          },
        }}
      >
        <p className="mb-4 text-sm text-gray-500">
          {menuEditorTab === 'ingredients'
            ? 'Step 1 of 2. Enter the menu details and ingredients.'
            : 'Step 2 of 2. Add the packaging, or say this item does not need any.'}
        </p>
        <Form
          form={menuForm}
          layout="vertical"
          className="min-w-0"
          onValuesChange={(changed) => {
            if (changed.packaging_lines && !applyingStandardRef.current) {
              packagingTouchedRef.current = true;
              setLioPackagingNote('');
            }
            if (Object.prototype.hasOwnProperty.call(changed, 'selling_price')) {
              if (!isZeroSellingPriceValue(changed.selling_price)) {
                menuForm.setFieldsValue({ confirm_zero_price: false });
              }
            }
          }}
        >
          <Form.Item
            name="name"
            label="Menu item name"
            rules={[{ required: true, message: 'Name is required' }]}
          >
            <Input placeholder="Margherita Pizza" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item
                name="category"
                label="Category"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: 'Category is required',
                  },
                ]}
              >
                <Input placeholder="Pizza" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="size_label" label="Size">
                <Input placeholder="14 inch" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="selling_price"
                label="Selling price"
                rules={[
                  { required: true, message: 'Selling price is required' },
                  {
                    validator: (_, value) => {
                      if (value === null || value === undefined || value === '') {
                        return Promise.reject(new Error('Selling price is required'));
                      }
                      const amount = Number(value);
                      if (!Number.isFinite(amount) || amount < 0) {
                        return Promise.reject(new Error('Enter a valid selling price'));
                      }
                      return Promise.resolve();
                    },
                  },
                ]}
              >
                <InputNumber
                  className="w-full"
                  min={0}
                  step={0.01}
                  precision={2}
                  stringMode
                  placeholder="0.00"
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item
            noStyle
            shouldUpdate={(prev, cur) => prev.selling_price !== cur.selling_price}
          >
            {() => {
              if (!isZeroSellingPriceValue(menuForm.getFieldValue('selling_price'))) {
                return null;
              }
              return (
                <Form.Item
                  name="confirm_zero_price"
                  valuePropName="checked"
                  className="mb-4"
                  rules={[
                    {
                      validator: (_, value) =>
                        value
                          ? Promise.resolve()
                          : Promise.reject(
                              new Error(
                                'Confirm that this menu item is not charged ($0)'
                              )
                            ),
                    },
                  ]}
                >
                  <Checkbox>
                    I confirm this menu item is not charged (selling price is $0)
                  </Checkbox>
                </Form.Item>
              );
            }}
          </Form.Item>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={2} />
          </Form.Item>
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setMenuEditorTab('ingredients')}
              className={`rounded-md px-3 py-2 text-sm font-semibold ${
                menuEditorTab === 'ingredients'
                  ? 'bg-[#FF8132] text-white'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Ingredients
            </button>
            <button
              type="button"
              onClick={goToPackagingStep}
              className={`rounded-md px-3 py-2 text-sm font-semibold ${
                menuEditorTab === 'packaging'
                  ? 'bg-[#FF8132] text-white'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Packaging & Disposables
            </button>
          </div>
          <div className={menuEditorTab === 'ingredients' ? undefined : 'hidden'}>
            <MenuLineList
              listName="recipe_lines"
              title="Recipe ingredients"
              addLabel="Add ingredient"
              moveLabel="Move"
              moveTo="packaging_lines"
              menuForm={menuForm}
              ingredients={catalogByType.food}
              recipeIngredientChoices={catalogByType.food}
              recipeIngredientSelectOptions={recipeIngredientSelectOptions}
              onCreateMissing={openCreateMissingFromMenu}
              onMove={(fromList, toList, index) => {
                const source = [...(menuForm.getFieldValue(fromList) || [])];
                const line = source[index];
                if (!line) return;
                source.splice(index, 1);
                const dest = [...(menuForm.getFieldValue(toList) || [])];
                dest.push(line);
                packagingTouchedRef.current = true;
                if (toList === 'packaging_lines') setNoPackagingRequired(false);
                menuForm.setFieldsValue({ [fromList]: source, [toList]: dest });
              }}
            />
            <div className="mt-4 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3">
              <p className="m-0 text-sm font-semibold text-orange-700">Next step: Add packaging</p>
              <p className="mb-0 mt-1 text-sm text-gray-600">
                Do not add boxes, bags, napkins, utensils, or other disposables on this tab.
              </p>
            </div>
          </div>
          <div className={menuEditorTab === 'packaging' ? 'space-y-3' : 'hidden'}>
              {lioPackagingNote ? (
                <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                  {lioPackagingNote}
                </div>
              ) : null}
              {editingMenuItem?.packaging_status === 'unreviewed' ? (
                <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-gray-700">
                  Packaging has not been reviewed. Add it here, move a line from Ingredients, or choose no packaging. This existing item does not get a saved standard added on its own.
                </div>
              ) : (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-gray-700">
                  Include the boxes, bags, napkins, utensils, and cups used to serve this item, for takeout, delivery, or in the restaurant.
                </div>
              )}
              <MenuLineList
                listName="packaging_lines"
                title="Packaging & disposables"
                addLabel="Add packaging item"
                moveLabel="Move"
                moveTo="recipe_lines"
                disabled={noPackagingRequired}
                menuForm={menuForm}
                ingredients={catalogByType.packaging}
                recipeIngredientChoices={catalogByType.packaging}
                recipeIngredientSelectOptions={recipePackagingSelectOptions}
                onCreateMissing={openCreateMissingFromMenu}
                onMove={(fromList, toList, index) => {
                  const source = [...(menuForm.getFieldValue(fromList) || [])];
                  const line = source[index];
                  if (!line) return;
                  source.splice(index, 1);
                  const dest = [...(menuForm.getFieldValue(toList) || [])];
                  dest.push(line);
                  packagingTouchedRef.current = true;
                  menuForm.setFieldsValue({ [fromList]: source, [toList]: dest });
                }}
              />
              <Checkbox
                checked={noPackagingRequired}
                onChange={(event) => {
                  packagingTouchedRef.current = true;
                  setNoPackagingRequired(event.target.checked);
                  setLioPackagingNote('');
                  if (event.target.checked) {
                    menuForm.setFieldsValue({ packaging_lines: [] });
                  }
                }}
              >
                No packaging required for this item
              </Checkbox>
              <p className="!mt-1 text-xs text-gray-500">
                Check this only when the item never uses packaging or disposables.
              </p>
            </div>
          <Form.Item shouldUpdate noStyle>
            {() => {
              const costOf = (listName) =>
                (menuForm.getFieldValue(listName) || []).reduce((sum, line) => {
                  const match = menuIngredientMatch(
                    line,
                    recipeIngredientChoices,
                    ingredients
                  );
                  return sum + (menuLineAmounts(line, match).total || 0);
                }, 0);
              const ingredientCost = costOf('recipe_lines');
              const packagingCost = noPackagingRequired ? 0 : costOf('packaging_lines');
              const shownCost = menuEditorTab === 'ingredients' ? ingredientCost : packagingCost;
              const totalLabel =
                menuEditorTab === 'ingredients' ? 'Ingredients total' : 'Packaging total';
              return (
                <div className="sticky bottom-0 z-[1] -mx-5 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-white px-5 py-4">
                  <div className="min-w-0">
                    <p className="m-0 text-sm text-gray-700">
                      {totalLabel}: ${shownCost.toFixed(2)}
                    </p>
                    <p className="m-0 text-xs text-gray-500">
                      Combined ${(ingredientCost + packagingCost).toFixed(2)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {menuEditorTab === 'ingredients' ? (
                      <>
                        <Button onClick={() => setMenuModalOpen(false)}>Cancel</Button>
                        <Button
                          type="primary"
                          className="!bg-[#FF8132] border-none"
                          onClick={goToPackagingStep}
                        >
                          Next: Packaging
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button onClick={() => setMenuEditorTab('ingredients')}>
                          Back: Ingredients
                        </Button>
                        <Button
                          type="primary"
                          className="!bg-[#FF8132] border-none"
                          onClick={saveMenuItem}
                        >
                          Save menu item
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            }}
          </Form.Item>
        </Form>
      </Modal>

      {/* Photo draft modal */}
      <Modal
        title="Build from Photo with LIO"
        open={photoModalOpen}
        onCancel={() => setPhotoModalOpen(false)}
        footer={
          draftResult ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                onClick={() => {
                  setDraftResult(null);
                  setDraftLines([]);
                }}
              >
                Analyze another photo
              </Button>
              <Popconfirm
                title="Discard this draft?"
                onConfirm={() => handleDiscardDraft(draftResult.draft.id)}
              >
                <Button danger>Discard draft</Button>
              </Popconfirm>
              <Button
                type="primary"
                loading={confirmingDraft}
                className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                onClick={handleConfirmDraft}
              >
                Confirm & save recipe
              </Button>
            </div>
          ) : null
        }
        width="min(1120px, 96vw)"
        centered
        destroyOnClose
        styles={{
          body: {
            maxHeight: 'calc(100vh - 180px)',
            overflowY: 'auto',
            paddingTop: 12,
          },
        }}
      >
        <Alert
          className="mb-4"
          type="info"
          showIcon
          message="LIO builds a draft only. Confirm before it becomes official costing data."
        />
        {!draftResult ? (
          <div className="space-y-4">
            <Input
              placeholder="Optional menu item name hint"
              value={photoMenuName}
              onChange={(e) => setPhotoMenuName(e.target.value)}
            />
            <Upload
              beforeUpload={(file) => handleImageFileSelect(file, setPhotoFile)}
              maxCount={1}
              accept="image/*"
              onRemove={() => setPhotoFile(null)}
            >
              <Button icon={<UploadOutlined />}>Upload or take photo</Button>
            </Upload>
            <p className="text-xs text-gray-500 m-0">
              Max file size: {MAX_IMAGE_UPLOAD_MB} MB
            </p>
            {photoFile ? (
              <p className="text-sm text-gray-600">Selected: {photoFile.name}</p>
            ) : null}
            <Button
              type="primary"
              loading={buildingDraft}
              icon={<CameraOutlined />}
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={handleBuildFromPhoto}
            >
              Analyze with LIO
            </Button>
          </div>
        ) : (
          <div className="space-y-4 min-w-0">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-lg m-0 break-words">
                  {draftResult.draft?.menu_item_name_guess || 'Draft recipe'}
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-500 mt-1">
                  <span>
                    <ConfidenceLabel>Starting confidence</ConfidenceLabel>:{' '}
                    {draftResult.draft?.starting_confidence_score}%
                  </span>
                  <span>
                    AI builds {draftResult.ai_builds_used}/
                    {draftResult.ai_builds_limit}
                  </span>
                  <span>
                    Est. plate cost: $
                    {Number(
                      draftResult.draft?.estimated_plate_cost ??
                        draftLines.reduce(
                          (sum, line) =>
                            sum +
                            (line.exclude
                              ? 0
                              : Number(line.line_cost_estimate || 0)),
                          0
                        )
                    ).toFixed(2)}
                  </span>
                  <span>
                    {
                      draftLines.filter(
                        (line) => !line.exclude && line.needs_pricing
                      ).length
                    }{' '}
                    ingredient(s) need pricing
                  </span>
                </div>
              </div>
              <Tag icon={<CheckCircleOutlined />} color="processing" className="shrink-0">
                Draft pending review
              </Tag>
            </div>

            <div className="max-w-[200px]">
              <p className="text-sm font-medium mb-1">Selling price</p>
              <InputNumber
                className="w-full"
                min={0}
                step={0.01}
                precision={2}
                stringMode
                value={draftSellingPrice}
                onChange={(v) => setDraftSellingPrice(v ?? '0.00')}
              />
            </div>

            {(draftResult.draft?.questions_for_user || []).length > 0 ? (
              <Alert
                type="warning"
                showIcon
                message="Questions from LIO"
                description={
                  <ul className="mb-0 pl-4">
                    {(draftResult.draft.questions_for_user || []).map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                }
              />
            ) : null}

            <div className="rounded-lg border border-gray-200 overflow-hidden">
              <Table
                rowKey="draft_line_id"
                size="small"
                pagination={false}
                dataSource={draftLines}
                scroll={{ x: 980 }}
                tableLayout="fixed"
                columns={[
                  {
                    title: 'Ingredient',
                    dataIndex: 'name',
                    width: 180,
                    ellipsis: true,
                    render: (value, record, index) => (
                      <Input
                        size="small"
                        title={value}
                        value={value}
                        onChange={(e) => {
                          const next = [...draftLines];
                          next[index] = { ...record, name: e.target.value };
                          setDraftLines(next);
                        }}
                      />
                    ),
                  },
                  {
                    title: 'Portion',
                    dataIndex: 'quantity',
                    width: 88,
                    render: (value, record, index) => (
                      <InputNumber
                        size="small"
                        className="w-full"
                        min={0}
                        step={0.1}
                        value={value}
                        onChange={(val) => {
                          const next = [...draftLines];
                          next[index] = { ...record, quantity: val };
                          setDraftLines(next);
                        }}
                      />
                    ),
                  },
                  {
                    title: 'Unit',
                    dataIndex: 'unit',
                    width: 88,
                    render: (value, record, index) => (
                      <Select
                        size="small"
                        className="w-full"
                        value={value}
                        options={UNIT_OPTIONS}
                        onChange={(val) => {
                          const next = [...draftLines];
                          next[index] = { ...record, unit: val };
                          setDraftLines(next);
                        }}
                      />
                    ),
                  },
                  {
                    title: 'Type',
                    dataIndex: 'line_type',
                    width: 84,
                    render: (v) => (
                      <Tag className="!m-0 !text-[11px]">{v}</Tag>
                    ),
                  },
                  {
                    title: 'Match',
                    key: 'match',
                    width: 160,
                    ellipsis: true,
                    render: (_, record) =>
                      record.matched_ingredient_name ? (
                        <span
                          className="block truncate text-xs text-blue-700"
                          title={record.matched_ingredient_name}
                        >
                          {record.matched_ingredient_name}
                        </span>
                      ) : (
                        <Tag color="orange" className="!m-0">New</Tag>
                      ),
                  },
                  {
                    title: 'Unit cost',
                    key: 'unit_cost',
                    width: 96,
                    align: 'right',
                    render: (_, record) =>
                      record.cost_per_standardized_unit != null
                        ? `$${Number(record.cost_per_standardized_unit).toFixed(4)}`
                        : '—',
                  },
                  {
                    title: 'Est. cost',
                    key: 'est_cost',
                    width: 88,
                    align: 'right',
                    render: (_, record) =>
                      record.line_cost_estimate != null
                        ? `$${Number(record.line_cost_estimate).toFixed(2)}`
                        : '—',
                  },
                  {
                    title: 'Pricing',
                    key: 'pricing',
                    width: 108,
                    render: (_, record) =>
                      record.needs_pricing ? (
                        <Tag color="orange" className="!m-0 !text-[11px]">Needs pricing</Tag>
                      ) : (
                        <Tag color="green" className="!m-0 !text-[11px]">Priced</Tag>
                      ),
                  },
                  {
                    title: 'Keep',
                    dataIndex: 'exclude',
                    width: 76,
                    fixed: 'right',
                    render: (value, record, index) => (
                      <Select
                        size="small"
                        className="w-full"
                        value={!value}
                        options={[
                          { value: true, label: 'Yes' },
                          { value: false, label: 'No' },
                        ]}
                        onChange={(keep) => {
                          const next = [...draftLines];
                          next[index] = { ...record, exclude: !keep };
                          setDraftLines(next);
                        }}
                      />
                    ),
                  },
                ]}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Vendor modal */}
      <Modal
        title={editingVendor ? 'Edit vendor' : 'Add vendor'}
        open={vendorModalOpen}
        onCancel={() => setVendorModalOpen(false)}
        onOk={saveVendor}
        okText="Save"
        confirmLoading={savingVendor}
        okButtonProps={{ className: '!bg-[#FF8132] border-none' }}
        destroyOnClose
      >
        <Form form={vendorForm} layout="vertical" className="mt-4">
          <Form.Item
            name="name"
            label="Vendor name"
            rules={[{ required: true, message: 'Vendor name is required' }]}
          >
            <Input placeholder="Sysco / US Foods / Local butcher" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Upload invoice modal */}
      <Modal
        title="Upload vendor invoice"
        open={invoiceModalOpen}
        onCancel={() => setInvoiceModalOpen(false)}
        onOk={handleCreateInvoice}
        okText="Save invoice"
        confirmLoading={savingInvoice}
        okButtonProps={{ className: '!bg-[#FF8132] border-none' }}
        width={720}
        destroyOnClose
      >
        <Alert
          className="mb-4"
          type="info"
          showIcon
          message="LIO can read invoice photos, detect invoice # and date, and create draft line items. After the photo, review matches, then apply. Growlio will tell you what changed and what still needs a decision."
        />
        <Form
          form={invoiceForm}
          layout="vertical"
          initialValues={{
            lines: [{ raw_name: '', total_cost: 0, actual_weight_unit: 'lb' }],
          }}
        >
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="vendor_id" label="Existing vendor">
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select vendor"
                  options={vendors.map((v) => ({ value: v.id, label: v.name }))}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="vendor_name" label="Or new vendor name">
                <Input placeholder="Sysco / US Foods / Local" />
              </Form.Item>
            </Col>
          </Row>
          {!(invoiceFile && extractWithAi) ? (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="invoice_number" label="Invoice #">
                  <Input placeholder="Optional" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="invoice_date" label="Invoice date (YYYY-MM-DD)">
                  <Input placeholder="2026-07-23" />
                </Form.Item>
              </Col>
            </Row>
          ) : (
            <Alert
              className="mb-4"
              type="success"
              showIcon
              message="LIO will detect invoice # and date from your upload. Confirm them on Review & apply."
            />
          )}
          <div className="mb-4 space-y-2">
            <Upload
              beforeUpload={(file) => handleFileSelect(file, setInvoiceFile)}
              maxCount={1}
              accept={ACCEPT_IMAGE_OR_PDF}
              onRemove={() => setInvoiceFile(null)}
            >
              <Button icon={<UploadOutlined />}>Upload invoice photo or PDF</Button>
            </Upload>
            <p className="text-xs text-gray-500 m-0">
              Max file size: {MAX_FILE_UPLOAD_MB} MB · PNG, JPG, or PDF
            </p>
            {invoiceFile ? (
              <p className="text-sm text-gray-600 m-0">Selected: {invoiceFile.name}</p>
            ) : null}
            <Select
              className="w-full"
              value={extractWithAi}
              onChange={setExtractWithAi}
              options={[
                {
                  value: true,
                  label: 'Extract lines with LIO (recommended for photos/PDFs)',
                },
                { value: false, label: 'Do not extract — use manual lines only' },
              ]}
            />
          </div>
          <Form.List name="lines">
            {(fields, { add, remove }) => (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-medium m-0">Manual lines (optional if using AI extract)</p>
                  <Button size="small" onClick={() => add({ actual_weight_unit: 'lb', total_cost: 0 })}>
                    Add line
                  </Button>
                </div>
                {fields.map((field) => {
                  const { key, ...fieldProps } = field;
                  return (
                  <Row gutter={8} key={key} align="middle">
                    <Col span={10}>
                      <Form.Item {...fieldProps} name={[field.name, 'raw_name']} className="mb-2">
                        <Input placeholder="Item name" />
                      </Form.Item>
                    </Col>
                    <Col span={5}>
                      <Form.Item {...fieldProps} name={[field.name, 'actual_weight']} className="mb-2">
                        <InputNumber className="w-full" min={0} placeholder="Weight" />
                      </Form.Item>
                    </Col>
                    <Col span={4}>
                      <Form.Item
                        {...fieldProps}
                        name={[field.name, 'actual_weight_unit']}
                        className="mb-2"
                      >
                        <Select
                          options={[
                            { value: 'lb', label: 'lb' },
                            { value: 'oz', label: 'oz' },
                            { value: 'kg', label: 'kg' },
                            { value: 'each', label: 'each' },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={4}>
                      <Form.Item {...fieldProps} name={[field.name, 'total_cost']} className="mb-2">
                        <InputNumber className="w-full" min={0} step={0.01} placeholder="Cost" />
                      </Form.Item>
                    </Col>
                    <Col span={1}>
                      <Button type="link" danger onClick={() => remove(field.name)}>
                        ×
                      </Button>
                    </Col>
                  </Row>
                  );
                })}
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>

      {/* Invoice review modal */}
      <Modal
        title={
          invoiceReviewPhase === 'result'
            ? invoiceApplySnapshot?.savedOnly
              ? 'Matches saved'
              : invoiceApplySnapshot?.remaining?.length
                ? 'Prices updated'
                : 'Invoice complete'
            : selectedInvoice
              ? `Review invoice ${selectedInvoice.invoice_number || `#${selectedInvoice.id}`}`
              : 'Review invoice'
        }
        open={invoiceReviewOpen}
        onCancel={() => closeInvoiceReview(false)}
        width={1100}
        footer={null}
        destroyOnClose
      >
        {selectedInvoice && invoiceReviewPhase === 'result' ? (
          <InvoiceReviewOutcome
            snapshot={invoiceApplySnapshot}
            remaining={invoiceApplySnapshot?.remaining || []}
            onReviewRemaining={() => setInvoiceReviewPhase('review')}
            onDone={() => closeInvoiceReview(true)}
          />
        ) : selectedInvoice ? (
          <div className="space-y-4">
            {(() => {
              const groups = invoiceReviewGroups(invoiceLines);
              return (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <p className="m-0 text-sm font-semibold text-emerald-900">
                    LIO found {groups.matchedCount} {groups.matchedCount === 1 ? 'match' : 'matches'}
                    {groups.unmatchedCount
                      ? ` · ${groups.unmatchedCount} ${groups.unmatchedCount === 1 ? 'needs' : 'need'} review`
                      : ''}
                  </p>
                  <p className="mt-1 mb-0 text-xs text-emerald-700">
                    {groups.total} {groups.total === 1 ? 'item' : 'items'}
                    {groups.matchedCount ? ` · ${groups.matchedCount} matched` : ''}
                    {groups.unmatchedCount ? ` · ${groups.unmatchedCount} needs review` : ''}
                  </p>
                  <p className="mt-1 mb-0 text-sm text-emerald-800">
                    {groups.unmatchedCount
                      ? `${groups.unmatchedCount === 1 ? 'One item needs' : `${groups.unmatchedCount} items need`} your decision. Matched prices can be applied now. Unmatched items stay until you match or create them.`
                      : 'Review the matches, then update prices. LIO does not create ingredients unless you choose Apply + create.'}
                  </p>
                </div>
              );
            })()}
            <Row gutter={12}>
              <Col span={12}>
                <div className="mb-1 text-sm font-medium text-gray-700">Invoice #</div>
                <Input
                  value={reviewInvoiceNumber}
                  placeholder="Confirm invoice number"
                  onChange={(e) => setReviewInvoiceNumber(e.target.value)}
                />
                {selectedInvoice?.raw_extraction?.invoice_number &&
                String(selectedInvoice.raw_extraction.invoice_number).trim() !==
                  String(reviewInvoiceNumber || '').trim() ? (
                  <p className="m-0 mt-1 text-xs text-amber-700">
                    LIO detected:{' '}
                    {String(selectedInvoice.raw_extraction.invoice_number).trim()}
                  </p>
                ) : null}
              </Col>
              <Col span={12}>
                <div className="mb-1 text-sm font-medium text-gray-700">
                  Invoice date (YYYY-MM-DD)
                </div>
                <Input
                  value={reviewInvoiceDate}
                  placeholder="2026-07-23"
                  onChange={(e) => setReviewInvoiceDate(e.target.value)}
                />
                {selectedInvoice?.raw_extraction?.invoice_date &&
                String(selectedInvoice.raw_extraction.invoice_date)
                  .trim()
                  .slice(0, 10) !== String(reviewInvoiceDate || '').trim() ? (
                  <p className="m-0 mt-1 text-xs text-amber-700">
                    LIO detected:{' '}
                    {String(selectedInvoice.raw_extraction.invoice_date)
                      .trim()
                      .slice(0, 10)}
                  </p>
                ) : null}
              </Col>
            </Row>
            {(() => {
              const groups = invoiceReviewGroups(invoiceLines);
              return (
                <>
                  {groups.matchedCount ? (
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Matched items
                      </p>
                      <div className="space-y-2">
                        {groups.matched.map((line) => (
                          <div
                            key={line.id || line.raw_name}
                            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                          >
                            <div>
                              <p className="m-0 font-medium text-slate-800">{line.raw_name || 'Unnamed item'}</p>
                              <p className="m-0 text-xs text-slate-500">
                                {line.pack_size_label || '—'}
                                {line.total_cost != null ? ` · ${formatMoney(line.total_cost)}` : ''}
                              </p>
                            </div>
                            <Tag color="green">Matched</Tag>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {groups.unmatchedCount ? (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
                      <p className="m-0 font-semibold text-orange-900">
                        Needs review · {groups.unmatchedCount} {groups.unmatchedCount === 1 ? 'item' : 'items'}
                      </p>
                      <p className="mt-1 mb-3 text-sm text-orange-800">
                        No match found. Choose an existing ingredient or create one. LIO will not add it until you confirm.
                      </p>
                      <div className="space-y-3">
                        {groups.unmatched.map((line) => {
                          const index = invoiceLines.findIndex(
                            (row) => (row.id && row.id === line.id) || row === line
                          );
                          return (
                            <div
                              key={line.id || line.raw_name}
                              className="rounded-lg border border-orange-200 bg-white px-3 py-3"
                            >
                              <p className="m-0 font-medium text-slate-800">{line.raw_name || 'Unnamed item'}</p>
                              <p className="mb-2 mt-0 text-xs text-slate-500">
                                {line.pack_size_label || '—'}
                                {line.total_cost != null ? ` · ${formatMoney(line.total_cost)}` : ''}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <Select
                                  allowClear
                                  showSearch
                                  placeholder="Match existing"
                                  className="min-w-[220px] flex-1"
                                  optionFilterProp="label"
                                  options={invoiceMatchOptionsFor(line)}
                                  value={line.ingredient_id || undefined}
                                  onChange={(val) => assignInvoiceLineMatch(index, val || null)}
                                />
                                <Button
                                  type="primary"
                                  className="!bg-[#16a34a] hover:!bg-[#15803d] border-none"
                                  onClick={() => openAddIngredientFromInvoiceLine(line, index)}
                                >
                                  Create ingredient
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </>
              );
            })()}
            <Collapse
              defaultActiveKey={[]}
              items={[
                {
                  key: 'details',
                  label: 'Edit quantities, units, and all line details',
                  children: (
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={invoiceLines}
              scroll={{ x: 1320 }}
              columns={[
                {
                  title: 'Invoice item',
                  dataIndex: 'raw_name',
                  width: 180,
                  render: (value, record, index) => (
                    <Input
                      value={value}
                      onChange={(e) => {
                        const next = [...invoiceLines];
                        next[index] = { ...record, raw_name: e.target.value };
                        setInvoiceLines(next);
                      }}
                    />
                  ),
                },
                {
                  title: 'Type',
                  dataIndex: 'item_classification',
                  width: 130,
                  render: (value, record, index) => (
                    <Select
                      className="w-full"
                      value={
                        value ||
                        (record.is_non_food ? 'non_food' : 'ingredient')
                      }
                      options={[
                        { value: 'ingredient', label: 'Ingredient' },
                        { value: 'packaging', label: 'Packaging' },
                        { value: 'non_food', label: 'Non-food' },
                      ]}
                      onChange={(val) => {
                        const next = [...invoiceLines];
                        const matched = findIngredientById(record.ingredient_id);
                        const mismatch =
                          matched &&
                          ((val === 'packaging' &&
                            matched.item_type !== 'packaging') ||
                            (val === 'ingredient' &&
                              matched.item_type === 'packaging') ||
                            val === 'non_food');
                        const cleared = mismatch
                          ? withMatchedIngredientFields(record, null, null)
                          : record;
                        next[index] = {
                          ...cleared,
                          item_classification: val,
                          is_non_food: val === 'non_food',
                        };
                        setInvoiceLines(next);
                      }}
                    />
                  ),
                },
                {
                  title: 'Match to',
                  dataIndex: 'ingredient_id',
                  width: 220,
                  render: (value, record, index) => {
                    const classification = lineClassification(record);
                    if (classification === 'non_food') {
                      return (
                        <span className="text-xs text-gray-400">Skipped</span>
                      );
                    }
                    const isPackaging = classification === 'packaging';
                    return (
                      <div className="flex flex-col gap-1">
                        <Select
                          allowClear
                          showSearch
                          className="w-full"
                          placeholder={
                            isPackaging
                              ? 'Select packaging'
                              : 'Select ingredient'
                          }
                          optionFilterProp="label"
                          value={value || undefined}
                          options={invoiceMatchOptionsFor(record)}
                          onChange={(val) => {
                            const matched = findIngredientById(val);
                            const next = [...invoiceLines];
                            let updated = withMatchedIngredientFields(
                              record,
                              matched,
                              val || null
                            );
                            if (matched?.item_type === 'packaging') {
                              updated = {
                                ...updated,
                                item_classification: 'packaging',
                                is_non_food: false,
                              };
                            } else if (matched) {
                              updated = {
                                ...updated,
                                item_classification: 'ingredient',
                                is_non_food: false,
                              };
                            } else {
                              updated = {
                                ...updated,
                                item_classification: classification,
                                is_non_food: false,
                              };
                            }
                            next[index] = updated;
                            setInvoiceLines(next);
                          }}
                        />
                        {!value ? (
                          <Button
                            type="link"
                            size="small"
                            icon={<PlusOutlined />}
                            className="!px-0 !h-auto !text-[#FF8132]"
                            onClick={() =>
                              openAddIngredientFromInvoiceLine(record, index)
                            }
                          >
                            {isPackaging ? 'Add packaging' : 'Add ingredient'}
                          </Button>
                        ) : null}
                      </div>
                    );
                  },
                },
                {
                  title: (
                    <span>
                      Package size
                      <TooltipIcon text="What the vendor wrote on the invoice for one pack, like 64 lb bag or 6 x 5 lb. This is a label, not how many packs you bought." />
                    </span>
                  ),
                  dataIndex: 'pack_size_label',
                  width: 120,
                  render: (value, record, index) =>
                    lineNeedsPurchaseBasis(record) ? (
                      <Input
                        value={value || ''}
                        placeholder="e.g. 6 lb"
                        onChange={(e) => {
                          const next = [...invoiceLines];
                          next[index] = {
                            ...record,
                            pack_size_label: e.target.value,
                          };
                          setInvoiceLines(next);
                        }}
                      />
                    ) : (
                      '—'
                    ),
                },
                {
                  title: (
                    <span>
                      Qty / pkg
                      <TooltipIcon text="How much usable product is inside one package. Example: a case of 6 lb bags → 6. This is not the same as Package size or Total qty." />
                    </span>
                  ),
                  dataIndex: 'contents_qty',
                  width: 90,
                  render: (value, record, index) =>
                    lineNeedsPurchaseBasis(record) ? (
                      <InputNumber
                        className="w-full"
                        controls={false}
                        min={0}
                        value={Number(value) > 0 ? Number(value) : null}
                        onChange={(val) => {
                          const next = [...invoiceLines];
                          next[index] = {
                            ...record,
                            contents_qty: val,
                          };
                          setInvoiceLines(next);
                        }}
                      />
                    ) : (
                      '—'
                    ),
                },
                {
                  title: (
                    <span>
                      Total qty
                      <TooltipIcon text="How many units you bought on this invoice. Unit cost uses this number plus Unit: Total $ ÷ Total qty." />
                    </span>
                  ),
                  dataIndex: 'actual_weight',
                  width: 90,
                  render: (value, record, index) =>
                    lineNeedsPurchaseBasis(record) ? (
                      <InputNumber
                        className="w-full"
                        controls={false}
                        min={0}
                        value={Number(value) > 0 ? Number(value) : null}
                        onChange={(val) => {
                          const next = [...invoiceLines];
                          next[index] = {
                            ...record,
                            actual_weight: val,
                            actual_weight_unit:
                              record.actual_weight_unit ||
                              record.contents_unit ||
                              'lb',
                          };
                          setInvoiceLines(next);
                        }}
                      />
                    ) : (
                      '—'
                    ),
                },
                {
                  title: (
                    <span>
                      Unit
                      <TooltipIcon text="The unit for Total qty. Example: 2 each, 2 g, or 4 kg. Unit cost is Total $ divided by this amount." />
                    </span>
                  ),
                  dataIndex: 'actual_weight_unit',
                  width: 100,
                  render: (value, record, index) =>
                    lineNeedsPurchaseBasis(record) ? (
                      <Select
                        className="w-full"
                        value={
                          value ||
                          record.contents_unit ||
                          'lb'
                        }
                        options={PURCHASE_UNIT_OPTIONS}
                        onChange={(val) => {
                          const next = [...invoiceLines];
                          next[index] = {
                            ...record,
                            actual_weight_unit: val,
                          };
                          setInvoiceLines(next);
                        }}
                      />
                    ) : (
                      '—'
                    ),
                },
                {
                  title: 'Total $',
                  dataIndex: 'total_cost',
                  width: 110,
                  render: (value, record, index) => (
                    <InputNumber
                      className="w-full"
                      controls={false}
                      min={0}
                      step={0.01}
                      precision={2}
                      value={value}
                      onChange={(val) => {
                        const next = [...invoiceLines];
                        next[index] = { ...record, total_cost: val };
                        setInvoiceLines(next);
                      }}
                    />
                  ),
                },
                {
                  title: (
                    <span>
                      Unit cost
                      <TooltipIcon text="Invoice price per unit: Total $ ÷ Total qty. Shows in the Unit you picked. If that unit can convert to the ingredient’s recipe unit, it shows that instead." />
                    </span>
                  ),
                  dataIndex: 'cost_per_oz',
                  width: 110,
                  render: (_, record) => {
                    const derived = invoiceLineDerivedCost(record);
                    return derived
                      ? formatUnitCost(derived.unitCost, derived.unitLabel)
                      : '—';
                  },
                },
                {
                  title: 'Matched cost',
                  dataIndex: 'matched_unit_cost',
                  width: 120,
                  render: (v) =>
                    v != null ? `$${Number(v).toFixed(4)}` : '—',
                },
              ]}
            />
                  ),
                },
              ]}
            />
            {(() => {
              const groups = invoiceReviewGroups(invoiceLines);
              return (
            <Space wrap className="w-full">
              <Button
                type="primary"
                loading={applyingInvoice}
                className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
                onClick={() => openApplyConfirm(false)}
                disabled={!groups.matchedCount}
              >
                Update {groups.matchedCount} matched {groups.matchedCount === 1 ? 'price' : 'prices'}
              </Button>
              <Button loading={applyingInvoice} onClick={() => openApplyConfirm(true)}>
                Apply + create missing items
              </Button>
              <Button loading={savingInvoice} onClick={handleSaveInvoiceLines}>
                Save matches for later · No price changes
              </Button>
            </Space>
              );
            })()}
          </div>
        ) : null}
      </Modal>

      <Modal
        title={
          applyConfirmCreateMissing
            ? applyConfirmRows.filter((row) => row.willCreate).length === 1
              ? 'Confirm new ingredient'
              : 'Confirm new ingredients'
            : 'Confirm price updates'
        }
        open={applyConfirmOpen}
        onCancel={() => setApplyConfirmOpen(false)}
        width={560}
        destroyOnClose
        footer={null}
        styles={{ body: { paddingTop: 12 } }}
      >
        <InvoiceApplyConfirm
          createMissing={applyConfirmCreateMissing}
          rows={applyConfirmRows}
          applying={applyingInvoice}
          onPatch={patchApplyConfirmRow}
          onBack={() => setApplyConfirmOpen(false)}
          onConfirm={confirmApplyFromModal}
        />
      </Modal>

      {/* Printed menu scan modal */}
      <Modal
        title="Scan printed menu with LIO"
        open={menuScanModalOpen}
        onCancel={() => {
          setMenuScanModalOpen(false);
          setMenuScanFile(null);
          setMenuScanResult(null);
        }}
        footer={null}
        width={720}
        destroyOnClose
      >
        <Alert
          className="mb-4"
          type="info"
          showIcon
          message="Upload a photo or PDF of a printed menu. LIO imports item names, prices, and categories — recipes are not invented."
        />
        {!menuScanResult ? (
          <div className="space-y-4">
            <Upload
              beforeUpload={(file) => handleFileSelect(file, setMenuScanFile)}
              maxCount={1}
              accept={ACCEPT_IMAGE_OR_PDF}
              onRemove={() => setMenuScanFile(null)}
            >
              <Button icon={<UploadOutlined />}>Upload menu photo or PDF</Button>
            </Upload>
            <p className="text-xs text-gray-500 m-0">
              Max file size: {MAX_FILE_UPLOAD_MB} MB · PNG, JPG, or PDF
            </p>
            {menuScanFile ? (
              <p className="text-sm text-gray-600">Selected: {menuScanFile.name}</p>
            ) : null}
            <Button
              type="primary"
              loading={scanningPrintedMenu}
              icon={<CameraOutlined />}
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={handleScanPrintedMenu}
            >
              Scan with LIO
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Alert
              type="success"
              showIcon
              message={
                menuScanResult.message ||
                `Imported ${menuScanResult.created_count || 0} item(s).`
              }
            />
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={menuScanResult.items || []}
              columns={[
                { title: 'Item', dataIndex: 'name', key: 'name' },
                {
                  title: 'Category',
                  dataIndex: 'category',
                  key: 'category',
                  render: (v) => v || '—',
                },
                {
                  title: 'Price',
                  dataIndex: 'selling_price',
                  key: 'price',
                  render: (v) => `$${Number(v || 0).toFixed(2)}`,
                },
                {
                  title: 'Actions',
                  key: 'actions',
                  render: (_, record) => (
                    <Button
                      size="small"
                      type="primary"
                      className="!bg-[#FF8132] border-none"
                      onClick={() => {
                        setMenuScanModalOpen(false);
                        setMenuScanResult(null);
                        setMenuScanFile(null);
                        openEditMenuItem(record);
                      }}
                    >
                      Edit recipe
                    </Button>
                  ),
                },
              ]}
            />
            <Button
              onClick={() => {
                setMenuScanModalOpen(false);
                setMenuScanResult(null);
                setMenuScanFile(null);
                handleTabChange('menu');
              }}
            >
              Done
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default FoodCostingPage;
