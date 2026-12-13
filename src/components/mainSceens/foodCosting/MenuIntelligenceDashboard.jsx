import React, { useMemo, useState } from 'react';
import { Button, Card, DatePicker, Dropdown, Progress, Segmented, Spin, Table, Tag } from 'antd';
import {
  CameraOutlined,
  CheckCircleOutlined,
  DownOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import lioMascot from '../../../assets/pngs/lio-mascot.png';

const missingNumber = (value) => value === null || value === undefined || value === '';

const money = (value) => {
  if (missingNumber(value)) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `$${num.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
};

const moneyExact = (value) => {
  if (missingNumber(value)) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `$${num.toFixed(2)}`;
};

const pct = (value, digits = 1) => {
  if (missingNumber(value)) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${num.toFixed(digits)}%`;
};

const pts = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const prefix = num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(1)} pts`;
};

const quarterBounds = (ref = dayjs()) => {
  const quarterIndex = Math.floor(ref.month() / 3);
  const start = ref.month(quarterIndex * 3).startOf('month');
  const end = ref.month(quarterIndex * 3 + 2).endOf('month');
  return [start, end];
};

const resolveQuickSelectRange = (option) => {
  const today = dayjs();
  switch (option) {
    case 'current_week':
      return [today.startOf('week'), today.endOf('week')];
    case 'last_week': {
      const lastWeek = today.subtract(1, 'week');
      return [lastWeek.startOf('week'), lastWeek.endOf('week')];
    }
    case 'current_month':
      return [today.startOf('month'), today.endOf('month')];
    case 'last_month': {
      const lastMonth = today.subtract(1, 'month');
      return [lastMonth.startOf('month'), lastMonth.endOf('month')];
    }
    case 'current_quarter':
      return quarterBounds(today);
    case 'last_quarter':
      return quarterBounds(today.subtract(3, 'month'));
    case 'current_year':
      return [today.startOf('year'), today.endOf('year')];
    default:
      return null;
  }
};

const QUICK_SELECT_OPTIONS = [
  { key: 'current_week', label: 'Current Week' },
  { key: 'last_week', label: 'Last Week' },
  { key: 'current_month', label: 'Current Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'current_quarter', label: 'Current Quarter' },
  { key: 'last_quarter', label: 'Last Quarter' },
  { key: 'current_year', label: 'Current Year' },
  { key: 'custom', label: 'Custom' },
];

const matchQuickSelectLabel = (from, to) => {
  if (!from || !to) return 'Quick Select';
  const start = dayjs(from).startOf('day');
  const end = dayjs(to).startOf('day');
  for (const option of QUICK_SELECT_OPTIONS) {
    if (option.key === 'custom') continue;
    const range = resolveQuickSelectRange(option.key);
    if (!range) continue;
    if (start.isSame(range[0], 'day') && end.isSame(range[1], 'day')) {
      return option.label;
    }
  }
  return 'Custom';
};

const profitabilityTag = (status) => {
  if (status === 'Good') return <Tag color="green">Good</Tag>;
  if (status === 'Watch') return <Tag color="orange">Watch</Tag>;
  if (status === 'Poor') return <Tag color="red">Poor</Tag>;
  if (status === 'Unrated') return <Tag>Not rated</Tag>;
  return <Tag>Unknown</Tag>;
};

const Donut = ({ percent, label }) => {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  return (
    <div className="flex items-center gap-4">
      <div
        className="relative h-24 w-24 shrink-0 rounded-full"
        style={{
          background: `conic-gradient(#16a34a 0 ${value}%, #e5e7eb ${value}% 100%)`,
        }}
      >
        <div className="absolute inset-2 flex flex-col items-center justify-center rounded-full bg-white text-center">
          <span className="text-lg font-semibold text-gray-900">{Math.round(value)}%</span>
        </div>
      </div>
      <p className="text-sm text-gray-600">{label}</p>
    </div>
  );
};

const KpiCard = ({ title, value, hint, valueClassName, footer }) => (
  <Card className="h-full shadow-sm border border-gray-100">
    <p className="mb-1 text-sm text-gray-500">{title}</p>
    <p className={`text-2xl font-semibold ${valueClassName || 'text-gray-900'}`}>{value}</p>
    {hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
    {footer}
  </Card>
);

const trendTag = (trend) => {
  const direction = trend?.direction;
  const label = trend?.label || '—';
  if (direction === 'up') return <span className="font-medium text-emerald-600">↑ {label}</span>;
  if (direction === 'down') return <span className="font-medium text-red-600">↓ {label}</span>;
  if (direction === 'new') return <span className="text-gray-500">New</span>;
  return <span className="text-gray-500">{label}</span>;
};

const DriverListCard = ({ title, subtitle, sharePct, shareLabel, items, extra }) => (
  <Card
    className="shadow-sm border border-gray-100 h-full"
    title={title}
    extra={extra}
  >
    <p className="mb-4 text-sm text-gray-500">{subtitle}</p>
    <div className="mb-4">
      <Donut percent={sharePct} label={shareLabel} />
    </div>
    <Table
      size="small"
      rowKey="menu_item_id"
      pagination={false}
      dataSource={items || []}
      columns={[
        { title: 'Item', dataIndex: 'name', key: 'name' },
        {
          title: '% of Sales',
          dataIndex: 'sales_share_percent',
          key: 's',
          render: (v) => pct(v),
        },
        {
          title: 'Food Cost %',
          dataIndex: 'food_cost_percent',
          key: 'fc',
          render: (v, row) => (row.cost_available === false ? 'Cost unavailable' : pct(v)),
        },
        { title: 'Sell Price', dataIndex: 'selling_price', key: 'm', render: (v) => moneyExact(v) },
        {
          title: <span className="whitespace-nowrap">Total Contribution</span>,
          dataIndex: 'period_profit',
          key: 'p',
          width: 140,
          render: (v, row) => (row.cost_available === false ? 'Unknown' : moneyExact(v)),
        },
      ]}
    />
  </Card>
);

const MenuIntelligenceEmptyState = ({ empty, posConnected, onAction, hasSharedPackages }) => {
  const type = empty?.type;

  if (hasSharedPackages) {
    return (
      <div className="space-y-6">
        <Card className="shadow-sm border border-gray-100">
          <h2 className="text-2xl font-semibold text-gray-900">Let&apos;s build your menu</h2>
          <p className="mt-2 max-w-3xl text-gray-600">
            Your organization has already shared food costing with you. Import their food costing to
            get a head start, or build your own menu from scratch.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="primary"
              size="large"
              className="!bg-[#FF8132] hover:!bg-[#EB5B00] border-none"
              onClick={() => onAction('import_shared')}
            >
              Import Shared Food Costing
            </Button>
            <Button size="large" onClick={() => onAction('build_from_photo')}>
              Build My Own Menu
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="shadow-sm border border-gray-100">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <img src={lioMascot} alt="LIO" className="mx-auto h-40 w-auto object-contain lg:mx-0" />
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-semibold text-gray-900">
              {empty?.title || "Let's Build Your Menu Intelligence"}
            </h2>
            <p className="mt-2 text-gray-600">{empty?.message}</p>
            <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Once we have more information, you&apos;ll see true food costs, menu margins,
              biggest profit opportunities, and which items have the greatest impact on your business.
            </div>
          </div>
          <div className="w-full max-w-xs rounded-xl border border-gray-100 bg-gray-50 p-4">
            <p className="mb-2 font-medium text-gray-800">What you&apos;ll get</p>
            <ul className="space-y-1 text-sm text-gray-600">
              <li>Sales-weighted food cost vs actual</li>
              <li>Menu margins and contribution</li>
              <li>Items that drive your business</li>
              <li>LIO opportunities with dollar impact</li>
              <li>Accuracy and confidence insights</li>
            </ul>
            {posConnected ? (
              <p className="mt-3 text-sm font-medium text-emerald-700">POS connected · Square</p>
            ) : null}
          </div>
        </div>
      </Card>

      <div>
        <p className="mb-3 text-sm font-medium text-gray-700">How would you like to get started?</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Button
            type="primary"
            size="large"
            icon={<CameraOutlined />}
            className="!h-auto !whitespace-normal !bg-[#FF8132] !py-3"
            onClick={() => onAction('build_from_photo')}
          >
            {empty?.primary_label || 'Build from Menu or Photo with LIO'}
          </Button>
          <Button size="large" className="!h-auto !whitespace-normal !py-3" onClick={() => onAction('import_pos')}>
            Import Menu from POS
          </Button>
          <Button
            size="large"
            icon={<PlusOutlined />}
            className="!h-auto !whitespace-normal !py-3"
            onClick={() => onAction('add_menu_item')}
          >
            Add a Menu Item Manually
          </Button>
          <Button
            size="large"
            icon={<UploadOutlined />}
            className="!h-auto !whitespace-normal !py-3"
            onClick={() => onAction('upload_invoice')}
          >
            Upload an Invoice
          </Button>
        </div>
      </div>

      {type === 'pos_uncosted' || type === 'missing_costs' || type === 'partial' ? (
        <div className="flex flex-wrap gap-3">
          <Button type="primary" className="!bg-[#16a34a] border-none" onClick={() => onAction(empty.primary_action)}>
            {empty.primary_label}
          </Button>
          {empty.secondary_action ? (
            <Button onClick={() => onAction(empty.secondary_action)}>{empty.secondary_label}</Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const MenuIntelligenceDashboard = ({
  loading,
  dashboard,
  dateFrom,
  dateTo,
  onDateChange,
  onRefresh,
  onAction,
  hasSharedPackages = false,
}) => {
  const navigate = useNavigate();
  const [performanceFilter, setPerformanceFilter] = useState('all');
  const [quickSelectLabel, setQuickSelectLabel] = useState(() =>
    matchQuickSelectLabel(dateFrom, dateTo)
  );
  const intel = dashboard?.intelligence;
  const empty = intel?.empty_state;
  const showEmptyOnly = empty?.type === 'no_menu' || empty?.type === 'pos_uncosted';

  const kpi = intel?.kpis || {};
  const salesDrivers = intel?.sales_drivers || {};
  const profitDrivers = intel?.profit_drivers || {};
  const insights = intel?.insights || [];
  const accuracyActions = intel?.accuracy_actions || [];
  const performance = intel?.performance || [];

  const filteredPerformance = useMemo(() => {
    if (performanceFilter === 'review') {
      return performance.filter((row) => row.needs_review);
    }
    return performance;
  }, [performance, performanceFilter]);

  const performanceColumns = useMemo(
    () => [
      {
        title: 'Menu Item',
        dataIndex: 'name',
        key: 'name',
        fixed: 'left',
        width: 180,
        render: (name, record) => (
          <button
            type="button"
            className="bg-transparent p-0 text-left font-medium text-[#FF8132] hover:underline"
            onClick={() => onAction('edit_menu_item', record)}
          >
            {name}
          </button>
        ),
      },
      {
        title: 'Sales $',
        dataIndex: 'sales_dollars',
        key: 'sales',
        render: (v) => money(v),
        sorter: (a, b) => Number(a.sales_dollars || 0) - Number(b.sales_dollars || 0),
      },
      {
        title: '% of Sales',
        dataIndex: 'sales_share_percent',
        key: 'share',
        render: (v) => pct(v),
        sorter: (a, b) => Number(a.sales_share_percent || 0) - Number(b.sales_share_percent || 0),
      },
      {
        title: 'Theo. FC%',
        dataIndex: 'theoretical_fc_pct',
        key: 'theo',
        render: (v, row) => (row.cost_available === false ? 'Cost unavailable' : pct(v)),
      },
      {
        title: 'Margin %',
        dataIndex: 'margin_pct',
        key: 'marginPct',
        render: (v, row) => (row.cost_available === false ? 'Unknown' : pct(v)),
      },
      {
        title: 'Sell Price',
        dataIndex: 'selling_price',
        key: 'price',
        render: (v) => moneyExact(v),
        sorter: (a, b) => Number(a.selling_price || 0) - Number(b.selling_price || 0),
      },
      {
        title: <span className="whitespace-nowrap">Total Contribution</span>,
        dataIndex: 'period_profit',
        key: 'contrib',
        width: 150,
        render: (v, row) => (row.cost_available === false ? 'Unknown' : moneyExact(v)),
      },
      {
        title: 'Trend',
        dataIndex: 'trend',
        key: 'trend',
        render: trendTag,
      },
      {
        title: 'Profitability',
        dataIndex: 'profitability',
        key: 'profit',
        render: profitabilityTag,
      },
      {
        title: 'Recipe confidence',
        dataIndex: 'recipe_confidence',
        key: 'conf',
        render: (v) => pct(v, 0),
      },
    ],
    [onAction]
  );

  if (!intel) {
    if (hasSharedPackages) {
      return (
        <Spin spinning={loading}>
          <MenuIntelligenceEmptyState
            empty={empty}
            posConnected={false}
            onAction={onAction}
            hasSharedPackages
          />
        </Spin>
      );
    }
    return (
      <Spin spinning={loading}>
        <Card className="shadow-sm border border-gray-100">
          <p className="text-gray-600">
            {loading
              ? 'Building Menu Intelligence…'
              : 'Menu Intelligence could not be calculated yet. Refresh, or add recipes and costs in Menu Items.'}
          </p>
        </Card>
      </Spin>
    );
  }

  if (showEmptyOnly) {
    return (
      <Spin spinning={loading}>
        <MenuIntelligenceEmptyState
          empty={empty}
          posConnected={intel?.pos_connected}
          onAction={onAction}
          hasSharedPackages={hasSharedPackages}
        />
      </Spin>
    );
  }

  const pricing = kpi.pricing_confidence || {};
  const coverage = kpi.menu_costing_coverage_pct;
  const varianceShown = kpi.food_cost_variance_status === 'shown';
  const varianceClass = varianceShown
    ? Number(kpi.food_cost_variance_pts) > 0
      ? 'text-red-600'
      : 'text-emerald-600'
    : 'text-gray-900';

  const applyDateRange = (start, end, label) => {
    if (!start || !end) return;
    if (label) setQuickSelectLabel(label);
    onDateChange?.(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'));
  };

  const handleQuickSelect = (key) => {
    if (key === 'custom') {
      setQuickSelectLabel('Custom');
      return;
    }
    const option = QUICK_SELECT_OPTIONS.find((item) => item.key === key);
    const range = resolveQuickSelectRange(key);
    if (!range || !option) return;
    applyDateRange(range[0], range[1], option.label);
  };

  const quickSelectMenu = {
    items: QUICK_SELECT_OPTIONS,
    onClick: ({ key }) => handleQuickSelect(key),
  };

  return (
    <Spin spinning={loading}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">
            {intel?.date_from && intel?.date_to
              ? `Showing ${dayjs(intel.date_from).format('MMM D')} – ${dayjs(intel.date_to).format('MMM D, YYYY')}`
              : 'Last 28 days'}
            {intel?.sales_source === 'square' ? ' · POS sales mix' : ' · Estimated sales mix'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown menu={quickSelectMenu} trigger={['click']} disabled={loading}>
              <Button disabled={loading} className="min-w-[140px]">
                {quickSelectLabel} <DownOutlined />
              </Button>
            </Dropdown>
            <DatePicker.RangePicker
              allowClear={false}
              value={
                dateFrom && dateTo ? [dayjs(dateFrom), dayjs(dateTo)] : intel?.date_from
                  ? [dayjs(intel.date_from), dayjs(intel.date_to)]
                  : null
              }
              onChange={(range) => {
                if (!range?.[0] || !range?.[1]) return;
                applyDateRange(range[0], range[1], matchQuickSelectLabel(range[0], range[1]));
              }}
            />
            <Button icon={<ReloadOutlined />} onClick={onRefresh}>
              Refresh
            </Button>
          </div>
        </div>

        {empty?.message ? (
          <Card className="border border-emerald-100 bg-emerald-50 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium text-gray-900">{empty.title}</p>
                <p className="text-sm text-gray-600">{empty.message}</p>
              </div>
              {empty.primary_label ? (
                <Button type="primary" className="!bg-[#16a34a] border-none" onClick={() => onAction(empty.primary_action)}>
                  {empty.primary_label}
                </Button>
              ) : null}
            </div>
          </Card>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <Card className="shadow-sm border border-gray-100">
            <p className="text-sm text-gray-500">Menu costing coverage</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">
              {coverage == null ? '—' : pct(coverage, 0)}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              Share of sales with a complete recipe. This is separate from recipe confidence and pricing.
            </p>
          </Card>
          <Card className="shadow-sm border border-gray-100">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500">Pricing confidence</p>
                <p className="mt-1 text-2xl font-semibold text-gray-900">
                  {pricing.ingredient_count
                    ? `${pricing.current_count || 0} of ${pricing.ingredient_count}`
                    : '—'}
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  Confirmed prices from the last 30 days. Estimated prices and missing dates are not counted.
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Estimated {pricing.estimated_count || 0}. Missing date {pricing.missing_date_count || 0}. Older than 30 days {pricing.stale_count || 0}.
                </p>
              </div>
              <Button icon={<UploadOutlined />} onClick={() => onAction('upload_invoice')}>
                Update prices
              </Button>
            </div>
          </Card>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard
            title="Sales-Weighted Food Cost"
            value={pct(kpi.sales_weighted_food_cost_pct)}
            hint={coverage == null ? 'No costed sales in this period' : `Based on ${pct(coverage, 0)} of your sales`}
            valueClassName="text-emerald-600"
          />
          <KpiCard
            title="Actual Food Cost"
            value={pct(kpi.actual_food_cost_pct)}
            hint="Close Out COGS for this period. Not what the recipes used."
            valueClassName="text-[#FF8132]"
          />
          <KpiCard
            title="Food Cost Variance"
            value={varianceShown ? pts(kpi.food_cost_variance_pts) : 'Insufficient data'}
            hint={kpi.food_cost_variance_summary || 'Not comparable yet'}
            valueClassName={varianceClass}
          />
          <KpiCard
            title="Average Menu Margin"
            value={pct(kpi.average_menu_margin_pct)}
            hint="Menu margin on costed items, not net profit"
          />
          <KpiCard
            title="Menu Accuracy"
            value={pct(kpi.menu_accuracy_pct, 0)}
            hint={`Recipe confidence, weighted by sales. ${kpi.items_needing_attention || 0} items need attention.`}
            footer={
              <Progress
                percent={Math.round(Number(kpi.menu_accuracy_pct) || 0)}
                showInfo={false}
                strokeColor="#16a34a"
                className="mt-2"
              />
            }
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <DriverListCard
            title={
              salesDrivers.item_count
                ? `Sales Drivers · ${salesDrivers.item_count} items`
                : 'Sales Drivers'
            }
            subtitle={`What guests buy. These items represent ${pct(salesDrivers.sales_share_pct, 0)} of sales.`}
            sharePct={salesDrivers.sales_share_pct}
            shareLabel={`${pct(salesDrivers.sales_share_pct, 0)} of sales from ${salesDrivers.item_count || 0} items`}
            items={salesDrivers.items}
            extra={
              <Button type="link" onClick={() => onAction('view_menu')}>
                View all menu items
              </Button>
            }
          />
          <DriverListCard
            title={
              profitDrivers.item_count
                ? `Profit Drivers · ${profitDrivers.item_count} items`
                : 'Profit Drivers'
            }
            subtitle={`What makes contribution $. These items represent ${pct(profitDrivers.contribution_share_pct, 0)} of contribution.`}
            sharePct={profitDrivers.contribution_share_pct}
            shareLabel={`${pct(profitDrivers.contribution_share_pct, 0)} of contribution from ${profitDrivers.item_count || 0} items`}
            items={profitDrivers.items}
          />
        </div>

        <Card className="shadow-sm border border-gray-100" title="LIO Menu Insights">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <img src={lioMascot} alt="LIO" className="h-16 w-auto object-contain" />
            <div className="space-y-2">
              {insights.length ? (
                insights.map((insight) => (
                  <div key={insight.type || insight.title}>
                    <p className="font-medium text-gray-900">{insight.title}</p>
                    <p className="text-sm text-gray-600">{insight.message}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-600">
                  LIO will point you to the Action Center when a recipe or price needs a check.
                </p>
              )}
            </div>
          </div>
        </Card>

        <div className="grid gap-4 xl:grid-cols-5">
          <Card
            className="shadow-sm border border-gray-100 xl:col-span-2"
            title="Accuracy & Action Center"
            extra={
              <span className="text-sm text-gray-500">{accuracyActions.length} items</span>
            }
          >
            <p className="mb-3 text-sm text-gray-500">
              Improve the accuracy of your data to get the best Menu Intelligence. High-impact items
              come first — not only the lowest confidence scores.
            </p>
            <div className="space-y-2">
              {accuracyActions.length ? (
                accuracyActions.map((row) => (
                  <div
                    key={`${row.menu_item_id}-${row.message}`}
                    className="flex flex-col gap-2 rounded-xl border border-gray-100 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-medium text-gray-900">{row.name}</p>
                      <p className="text-sm text-gray-600">{row.message}</p>
                      <p className="mt-1 text-xs text-gray-500">
                        Recipe confidence {pct(row.recipe_confidence, 0)} · {row.impact_label}
                      </p>
                    </div>
                    <Button
                      size="small"
                      onClick={() =>
                        onAction(row.action || 'edit_menu_item', {
                          menu_item_id: row.menu_item_id,
                          name: row.name,
                          ingredient_id: row.ingredient_id,
                          ingredient_name: row.ingredient_name,
                          issue: row.issue,
                          message: row.message,
                          action_label: row.action_label,
                        })
                      }
                    >
                      {row.action_label || 'Review'}
                    </Button>
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-500">No high-impact accuracy gaps right now.</p>
              )}
            </div>
          </Card>

          <Card
            className="shadow-sm border border-gray-100 xl:col-span-3"
            title="Menu Item Performance"
            extra={
              <Segmented
                size="small"
                value={performanceFilter}
                onChange={setPerformanceFilter}
                options={[
                  { label: 'All', value: 'all' },
                  { label: 'Needs review', value: 'review' },
                ]}
              />
            }
          >
            <Table
              size="small"
              rowKey="menu_item_id"
              dataSource={filteredPerformance}
              columns={performanceColumns}
              scroll={{ x: 1280 }}
              pagination={{ pageSize: 8, showSizeChanger: false }}
            />
          </Card>
        </div>

        <Card className="border border-emerald-100 bg-emerald-50 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <CheckCircleOutlined className="text-lg text-emerald-700" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900">LIO is here to help</p>
              <p className="text-sm text-gray-600">
                Ask LIO anything about your menu: costs, margins, pricing, portions, or opportunities.
              </p>
            </div>
            <Button type="primary" className="!bg-[#16a34a] border-none" onClick={() => navigate('/dashboard/chat')}>
              Ask LIO
            </Button>
          </div>
        </Card>
      </div>
    </Spin>
  );
};

export default MenuIntelligenceDashboard;
