import React, { useMemo, useState, useEffect } from "react";
import {
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { InfoCircleOutlined, ArrowRightOutlined } from "@ant-design/icons";
import { DatePicker, Button, Dropdown, Modal } from "antd";
import { DownOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import {
  getOnboardingProgress,
  ONBOARDING_ROUTES,
  RESTAURANT_STATUS_KEYS,
  setAutoZeroProfitabilityFromSimulation,
} from "../../utils/onboardingUtils";
import useStore from "../../store/store";
import TooltipIcon from "../common/TooltipIcon";
import useTooltips from "../../utils/useTooltips";
import {
  costResultIsComplete,
  finiteNumber,
  targetStatusChipClass,
  targetStatusForCostPercent,
  targetStatusLabel,
} from "../../utils/performanceStatus";

const { RangePicker } = DatePicker;

export const getColor = (value, goal) => {
  if (value > goal) return "#dc2626"; // red
  if (value < goal) return "#16a34a"; // green
  return "#facc15"; // yellow
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const formatCurrency = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "$0";
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
};

const getProfitColorClass = (profit) => {
  const v = Number(profit);
  if (!Number.isFinite(v)) return "text-gray-900";
  if (v < 0) return "text-red-500";
  if (v > 0) return "text-green-500";
  return "text-gray-900";
};

const formatCompactCurrency = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1000) {
    const k = v / 1000;
    const decimals = Math.abs(k) >= 10 ? 0 : 1;
    return `$${k.toFixed(decimals)}K`.replace(".0K", "K");
  }
  return formatCurrency(v);
};

const getGrade = (score) => {
  const s = clamp(Number(score) || 0, 0, 100);
  if (s >= 90) return "A";
  if (s >= 80) return "B";
  if (s >= 70) return "C";
  if (s >= 60) return "D";
  return "F";
};

// Get grade color classes based on grade letter
const getGradeColorClasses = (grade) => {
  const gradeLetter = grade?.toUpperCase() || '';
  switch (gradeLetter) {
    case 'A':
      return {
        bg: 'bg-green-100',
        text: 'text-green-800',
        border: 'border-green-300'
      };
    case 'B':
      return {
        bg: 'bg-blue-100',
        text: 'text-blue-800',
        border: 'border-blue-300'
      };
    case 'C':
      return {
        bg: 'bg-yellow-100',
        text: 'text-yellow-800',
        border: 'border-yellow-300'
      };
    case 'D':
      return {
        bg: 'bg-orange-100',
        text: 'text-orange-800',
        border: 'border-orange-300'
      };
    case 'F':
      return {
        bg: 'bg-red-100',
        text: 'text-red-800',
        border: 'border-red-300'
      };
    default:
      return {
        bg: 'bg-gray-100',
        text: 'text-gray-500',
        border: 'border-gray-200'
      };
  }
};

const SCORE_COLORS = [
  "#7f1d1d",
  "#b91c1c",
  "#dc2626",
  "#ea580c",
  "#f59e0b",
  "#facc15",
  "#a3e635",
  "#84cc16",
  "#22c55e",
  "#16a34a",
];

const buildScoreSegments = (score) => {
  const totalSegments = 20;
  const per = 100 / totalSegments; // 5
  const filled = clamp(Math.round((Number(score) || 0) / per), 0, totalSegments);

  return Array.from({ length: totalSegments }, (_, i) => {
    // gradient from red -> green across the arc
    const t = totalSegments <= 1 ? 1 : i / (totalSegments - 1);
    const colorIdx = Math.round(t * (SCORE_COLORS.length - 1));
    const fill = i < filled ? SCORE_COLORS[colorIdx] : "#e5e7eb";
    return { name: `seg-${i}`, value: per, fill, isFilled: i < filled };
  });
};

const ScoreDonut = ({ score = 0, size = 200, gradeLabel = null, grade = null }) => {
  const s = clamp(Number(score) || 0, 0, 100);
  const segments = useMemo(() => buildScoreSegments(s), [s]);
  const calculatedGrade = useMemo(() => grade || getGrade(s), [grade, s]);
  const gradeColors = useMemo(() => getGradeColorClasses(calculatedGrade), [calculatedGrade]);

  // Calculate inner radius to leave proper space for text
  const innerRadius = Math.round(size * 0.40); // Increased from 0.33 to 0.40 for more text space
  const outerRadius = Math.round(size * 0.50);
  const centerY = size / 2;

  return (
    <div className="relative w-fit mx-auto" style={{ width: size, height: size }}>
      {/* Segmented arc with gaps (matches screenshot style better than stacked radial bars) */}
      <PieChart width={size} height={size}>
        <Pie
          data={segments}
          dataKey="value"
          cx="50%"
          cy="50%"
          innerRadius={innerRadius}
          outerRadius={outerRadius}
          startAngle={240}
          endAngle={-60}
          paddingAngle={2}
          stroke="transparent"
          isAnimationActive={false}
        >
          {segments.map((entry) => (
            <Cell key={entry.name} fill={entry.fill} />
          ))}
        </Pie>
      </PieChart>

      {/* Text overlay - positioned to fit within inner circle */}
      <div 
        className="absolute flex flex-col items-center justify-center"
        style={{
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          width: `${innerRadius * 2}px`,
          height: `${innerRadius * 2}px`,
          pointerEvents: 'none'
        }}
      >
        {/* Grade - Large and bold at top */}
        <div className="text-4xl font-bold text-gray-900 leading-none mb-0.5">
          {calculatedGrade}
        </div>
        {gradeLabel && (
          <div className={`text-sm font-semibold leading-none mb-0.5 border ${gradeColors.border} ${gradeColors.bg} ${gradeColors.text} px-2 py-1 rounded-md`}>
            {gradeLabel}
          </div>
        )}
        {/* Score - Very large and prominent */}
        <div className="text-3xl font-extrabold text-gray-900 leading-none tabular-nums">
          {Math.round(s)}
        </div>
      </div>
    </div>
  );
};

const normalizeMetricKey = (raw) => {
  const v = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');

  if (!v) return null;
  if (v === 'cog' || v === 'cogs' || v === 'co_gs' || v === 'coGs') return 'cogs';
  if (v === 'labor' || v === 'labour') return 'labor';
  return v;
};

const getMetricTooltipText = (tooltipsMap, metricKey) => {
  const key = normalizeMetricKey(metricKey);
  if (!key) return tooltipsMap?.goal;

  // Prefer metric-specific keys, but keep backward-compatible fallbacks.
  return (
    tooltipsMap?.[`${key}_goal`] ||
    tooltipsMap?.[`${key}_goals`] ||
    tooltipsMap?.[`${key}_target`] ||
    tooltipsMap?.[`${key}`] ||
    tooltipsMap?.goal
  );
};

const MiniGauge = ({ label, metricKey, tooltipsMap, goal, value, amount, deltaPct, percentage, sales }) => {
  // percentage prop is actually the score value
  const scoreValue = percentage !== undefined && percentage !== null 
    ? clamp(Number(percentage) || 0, 0, 100)
    : null;
  
  // deltaPct prop is actually the percentage value
  const rawPercentage = finiteNumber(deltaPct !== undefined && deltaPct !== null ? deltaPct : value);
  const percentageValue = rawPercentage === null ? 0 : clamp(rawPercentage, 0, 100);
  const complete = costResultIsComplete({
    sales,
    actual: amount,
    metric: metricKey || label,
    score: scoreValue,
  }) && rawPercentage !== null;
  
  const g = clamp(Number(goal) || 0, 0, 100);
  const color = complete ? getColor(percentageValue, g) : "#9ca3af";

  const varianceChip = useMemo(() => {
    const status = targetStatusForCostPercent(rawPercentage, g, metricKey || label, {
      sales,
      amount,
      score: scoreValue,
      tolerance: 0.05,
    });
    return {
      text: targetStatusLabel(status),
      cls: targetStatusChipClass(status),
    };
  }, [amount, g, label, metricKey, rawPercentage, sales, scoreValue]);

  // Use percentage for the progress bar visualization
  const data = useMemo(() => [{ name: label, value: percentageValue, fill: color }], [label, percentageValue, color]);

  return (
    <div className="flex flex-col items-center rounded-xl border border-gray-100 bg-gray-50/60 px-2 py-3 w-[150px] sm:w-[160px]">
      <div className="text-sm font-bold text-gray-900 text-center leading-tight">{label}</div>
      <div className="text-xs font-medium text-gray-500 flex items-center gap-1 mt-0.5">
        Target: {g}%
        <TooltipIcon text={getMetricTooltipText(tooltipsMap, metricKey || label)} />
      </div>

      <div className="relative mt-1">
        <RadialBarChart
          width={128}
          height={128}
          innerRadius="84%"
          outerRadius="100%"
          data={data}
          startAngle={210}
          endAngle={-30}
        >
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar background dataKey="value" cornerRadius={10} />
        </RadialBarChart>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {/* Center: actual % of sales */}
          <div className="text-3xl font-extrabold text-gray-900 tabular-nums leading-none">
            {complete ? Math.round(percentageValue) : "—"}<span className="text-sm text-gray-500 font-semibold">{complete ? "%" : ""}</span>
          </div>
          {/* Dollar amount for the period */}
          <div className="text-xs text-gray-700 font-semibold mt-1">
            {formatCurrency(amount || 0)}
          </div>
          {/* Metric score (feeds the overall profitability score) */}
          {scoreValue !== null && (
            <div className="text-[11px] text-gray-500 leading-none mt-0.5" title="Score for this cost">
              Score {Math.round(scoreValue)}
            </div>
          )}
        </div>
      </div>

      <span
        className={`mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${varianceChip.cls}`}
      >
        {varianceChip.text}
      </span>
    </div>
  );
};

const formatMarginPct = (sales, profit) => {
  const s = Number(sales);
  const p = Number(profit);
  if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(p)) return null;
  return (p / s) * 100;
};

const ReportCard = ({
  title = "Report Card",
  dateLabel = "Last 30 Days (10/30/25 - Present)",
  score = 0,
  goals = { labor: 30, cogs: 32, rent: 10, operatingExpenses: 15 },
  metrics = {
    labor: { value: 38, amount: 15000, deltaPct: 13 },
    cogs: { value: 31, amount: 12000, deltaPct: 6 },
    rent: { value: 18, amount: 7000, deltaPct: -2 },
    operatingExpenses: { value: 8, amount: 3000, deltaPct: -1 },
  },
  summary = { sales: 40000, profit: 6000 },
  dateRange: controlledDateRange = null,
  quickSelectLabel: controlledQuickSelectLabel = null,
  onDateRangeChange,
  onQuickSelectLabelChange,
  loading = false,
  gradeDetails = null,
  showNextSteps = false,
  restaurantOnboardingData = null,
  showSetupCompletePopup = false,
  freeScoreMode = false,
}) => {
  const navigate = useNavigate();
  const tooltips = useTooltips('report-card');
  const [isNextStepsModalOpen, setIsNextStepsModalOpen] = useState(false);
  const [isReportCardInfoModalOpen, setIsReportCardInfoModalOpen] = useState(false);
  const [isSetupCompleteModalOpen, setIsSetupCompleteModalOpen] = useState(false);
  const nextSetupItem = useMemo(() => {
    if (!restaurantOnboardingData) return null;
    const progress = getOnboardingProgress(restaurantOnboardingData);
    const items = Array.isArray(progress?.items) ? progress.items : [];
    // Exclude the "Go to your budget" pseudo-step (key === null)
    const actionable = items.filter((it) => it?.key !== null);
    return actionable.find((it) => it?.isCompleted === false && !!it?.route) || null;
  }, [restaurantOnboardingData]);
  const nextSetupRoute = nextSetupItem?.route || "/dashboard/expense";
  const nextSetupLabel = nextSetupItem?.label
    ? `Complete ${nextSetupItem.label}`
    : "Complete setup";
  
  // Auto-open modal when showNextSteps is true.
  // Incomplete-setup free-score mode uses the on-page guide card instead.
  useEffect(() => {
    if (showNextSteps && !freeScoreMode) {
      setIsNextStepsModalOpen(true);
    }
  }, [showNextSteps, freeScoreMode]);

  const displayTitle = freeScoreMode
    ? "Your Free Profitability Score"
    : title;
  const scoreHeading = freeScoreMode
    ? "Free Profitability Score"
    : "Profitability Score";

  // Setup complete modal: show once after onboarding is fully complete.
  useEffect(() => {
    if (!showSetupCompletePopup) return;
    const storageKey = 'growlio_setup_complete_modal_shown_v1';
    try {
      if (sessionStorage.getItem(storageKey) === 'true') return;
      sessionStorage.setItem(storageKey, 'true');
    } catch (_) {
      // if storage fails, still show once per mount
    }
    setIsSetupCompleteModalOpen(true);
  }, [showSetupCompletePopup]);
  
  // Extract grade letter from label or calculate from score
  const gradeFromLabel = gradeDetails?.label 
    ? gradeDetails.label.match(/Grade\s+([A-F])/i)?.[1]?.toUpperCase() 
    : null;
  const currentGrade = gradeFromLabel || getGrade(score);
  // Profit margin derived from the existing sales / profit figures (no new calculation).
  const profitMarginPct = useMemo(
    () => formatMarginPct(summary?.sales, summary?.profit),
    [summary?.sales, summary?.profit]
  );
  // Prefer parent-controlled range (Report Card page owns fetches). Free-score
  // mode defaults to last month because that is where signup data is seeded.
  const [internalDateRange, setInternalDateRange] = useState(() =>
    freeScoreMode
      ? [
          dayjs().subtract(1, 'month').startOf('month'),
          dayjs().subtract(1, 'month').endOf('month'),
        ]
      : [dayjs().startOf('week'), dayjs().endOf('week')]
  );
  const [internalQuickSelectLabel, setInternalQuickSelectLabel] = useState(
    freeScoreMode ? 'Last Month' : 'Current Week'
  );
  const dateRange = controlledDateRange || internalDateRange;
  const quickSelectLabel = controlledQuickSelectLabel ?? internalQuickSelectLabel;

  const setDateRange = (dates) => {
    if (!controlledDateRange) setInternalDateRange(dates);
    onDateRangeChange?.(dates);
  };
  const setQuickSelectLabel = (label) => {
    if (controlledQuickSelectLabel == null) setInternalQuickSelectLabel(label);
    onQuickSelectLabelChange?.(label);
  };

  // Keep local picker in sync when parent falls back (e.g. Current Week → Last Month)
  useEffect(() => {
    if (!controlledDateRange?.[0] || !controlledDateRange?.[1]) return;
    setInternalDateRange(controlledDateRange);
  }, [controlledDateRange]);

  useEffect(() => {
    if (controlledQuickSelectLabel == null) return;
    setInternalQuickSelectLabel(controlledQuickSelectLabel);
  }, [controlledQuickSelectLabel]);

  // Format date label based on selected range
  const formattedDateLabel = useMemo(() => {
    if (dateRange && dateRange[0] && dateRange[1]) {
      const start = dateRange[0].format('MMM D, YYYY');
      const end = dateRange[1].format('MMM D, YYYY');
      return `${start} - ${end}`;
    }
    return dateLabel;
  }, [dateRange, dateLabel]);

  // Handle date range change
  const handleDateChange = (dates) => {
    if (dates && dates[0] && dates[1]) {
      setDateRange(dates);
      // Update quick select label based on selection
      const today = dayjs();
      const currentWeekStart = today.startOf('week');
      const currentWeekEnd = today.endOf('week');
      const lastWeekStart = today.subtract(1, 'week').startOf('week');
      const lastWeekEnd = today.subtract(1, 'week').endOf('week');
      const lastMonthStart = today.subtract(1, 'month').startOf('month');
      const lastMonthEnd = today.subtract(1, 'month').endOf('month');
      const last3MonthsStart = today.subtract(3, 'month').startOf('month');
      const last6MonthsStart = today.subtract(6, 'month').startOf('month');
      const lastYearStart = today.subtract(1, 'year').startOf('year');
      const lastYearEnd = today.subtract(1, 'year').endOf('year');
      const currentMonthStart = today.startOf('month');
      const currentMonthEnd = today.endOf('month');

      if (dates[0].isSame(currentWeekStart, 'day') && dates[1].isSame(currentWeekEnd, 'day')) {
        setQuickSelectLabel('Current Week');
      } else if (dates[0].isSame(lastWeekStart, 'day') && dates[1].isSame(lastWeekEnd, 'day')) {
        setQuickSelectLabel('Last Week');
      } else if (dates[0].isSame(currentMonthStart, 'day') && dates[1].isSame(currentMonthEnd, 'day')) {
        setQuickSelectLabel('Current Month');
      } else if (dates[0].isSame(lastMonthStart, 'day') && dates[1].isSame(lastMonthEnd, 'day')) {
        setQuickSelectLabel('Last Month');
      } else if (dates[0].isSame(last3MonthsStart, 'day') && dates[1].isSame(currentMonthEnd, 'day')) {
        setQuickSelectLabel('Last 3 Months');
      } else if (dates[0].isSame(last6MonthsStart, 'day') && dates[1].isSame(currentMonthEnd, 'day')) {
        setQuickSelectLabel('Last 6 Months');
      } else if (dates[0].isSame(lastYearStart, 'day') && dates[1].isSame(lastYearEnd, 'day')) {
        setQuickSelectLabel('Last Year');
      } else {
        setQuickSelectLabel('Custom');
      }
    }
  };

  // Quick select handlers
  const handleQuickSelect = (option) => {
    let newDates = null;
    switch (option) {
      case 'current_week':
        newDates = [dayjs().startOf('week'), dayjs().endOf('week')];
        setQuickSelectLabel('Current Week');
        break;
      case 'last_week':
        newDates = [
          dayjs().subtract(1, 'week').startOf('week'),
          dayjs().subtract(1, 'week').endOf('week'),
        ];
        setQuickSelectLabel('Last Week');
        break;
      case 'current_month':
        newDates = [dayjs().startOf('month'), dayjs().endOf('month')];
        setQuickSelectLabel('Current Month');
        break;
      case 'last_month':
        newDates = [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')];
        setQuickSelectLabel('Last Month');
        break;
      case 'last_3_months':
        newDates = [dayjs().subtract(3, 'month').startOf('month'), dayjs().endOf('month')];
        setQuickSelectLabel('Last 3 Months');
        break;
      case 'last_6_months':
        newDates = [dayjs().subtract(6, 'month').startOf('month'), dayjs().endOf('month')];
        setQuickSelectLabel('Last 6 Months');
        break;
      case 'last_year':
        newDates = [dayjs().subtract(1, 'year').startOf('year'), dayjs().subtract(1, 'year').endOf('year')];
        setQuickSelectLabel('Last Year');
        break;
      case 'custom':
        setQuickSelectLabel('Custom');
        return; // Let user select custom range
      default:
        return;
    }
    if (newDates) {
      handleDateChange(newDates);
    }
  };

  const quickSelectMenu = {
    items: [
      { key: 'current_week', label: 'Current Week' },
      { key: 'last_week', label: 'Last Week' },
      { key: 'current_month', label: 'Current Month' },
      { key: 'last_month', label: 'Last Month' },
      { key: 'last_3_months', label: 'Last 3 Months' },
      { key: 'last_6_months', label: 'Last 6 Months' },
      { key: 'last_year', label: 'Last Year' },
      { key: 'custom', label: 'Custom' },
    ],
    onClick: ({ key }) => handleQuickSelect(key),
  };

  // Responsive popup style for mobile
  const [popupStyle, setPopupStyle] = useState({
    zIndex: 9999,
  });

  useEffect(() => {
    const updatePopupStyle = () => {
      const isMobile = window.innerWidth < 640;
      setPopupStyle({
        zIndex: 9999,
        ...(isMobile && {
          maxWidth: 'calc(100vw - 32px)',
        }),
      });
    };

    updatePopupStyle();
    window.addEventListener('resize', updatePopupStyle);
    return () => window.removeEventListener('resize', updatePopupStyle);
  }, []);

  return (
    <>
      <style>{`
        .responsive-date-picker-popup {
          z-index: 9999 !important;
        }
        @media (max-width: 640px) {
          .responsive-date-picker-popup {
            max-width: calc(100vw - 32px) !important;
            left: 16px !important;
            right: 16px !important;
          }
          .responsive-date-picker-popup .ant-picker-panels {
            flex-direction: column !important;
          }
          .responsive-date-picker-popup .ant-picker-panel {
            width: 100% !important;
            max-width: 100% !important;
          }
          .responsive-date-picker-popup .ant-picker-panel-container {
            flex-direction: column !important;
          }
        }
        .next-steps-modal-top .ant-modal {
          top: 20px !important;
          margin: 0 auto;
        }
        .next-steps-modal-top .ant-modal-content {
          border-radius: 12px;
        }
      `}</style>
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_20px_60px_rgba(0,0,0,0.08)] p-3 sm:p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 sm:gap-4 flex-wrap">
        <div className="flex flex-col gap-2 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="text-xl sm:text-2xl font-bold text-gray-900">{displayTitle}</div>
            <button
              type="button"
              onClick={() => setIsReportCardInfoModalOpen(true)}
              className="text-gray-400 hover:text-gray-700 transition-colors"
              aria-label="Report card help"
              title="What is this page?"
              data-guidance="info_icon_help"
            >
              <InfoCircleOutlined />
            </button>
          </div>
          {freeScoreMode ? (
            <>
              <p className="text-sm text-gray-600 m-0 max-w-2xl">
                Here&apos;s a snapshot of your restaurant&apos;s financial health based on your current information.
              </p>
              <div className="inline-flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 max-w-2xl">
                <span className="font-bold leading-5">✓</span>
                <span>
                  This is just the beginning. Complete your setup to unlock your full dashboard, daily tracking, and AI insights.
                </span>
              </div>
            </>
          ) : null}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
          <div className="text-xs font-semibold text-gray-900 hidden sm:block lg:block text-center sm:text-left">{formattedDateLabel}</div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {/* Quick Select Dropdown */}
            <Dropdown
              menu={quickSelectMenu}
              trigger={['click']}
              disabled={loading}
            >
              <Button
                style={{
                  borderRadius: '6px',
                  height: '40px',
                  minWidth: '120px'
                }}
                disabled={loading}
                className="w-full sm:w-auto"
              >
                {quickSelectLabel} <DownOutlined />
              </Button>
            </Dropdown>
            
            {/* Date Range Picker */}
            <RangePicker
              value={dateRange}
              onChange={handleDateChange}
              format="MMM D, YYYY"
              placeholder={['Start Date', 'End Date']}
              disabled={loading}
              style={{
                borderRadius: '6px',
                width: '100%',
                minWidth: '280px',
                height: '40px',
                cursor: 'pointer'
              }}
              allowClear={false}
              size="middle"
              separator=" to "
              showTime={false}
              inputReadOnly={true}
              showToday={true}
              popupStyle={popupStyle}
              popupClassName="responsive-date-picker-popup"
              placement="bottomLeft"
              disabledDate={() => false}
              panelRender={(panelNode) => (
                <div className="mobile-calendar-wrapper">
                  {panelNode}
                </div>
              )}
            />
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 xl:grid-cols-[minmax(0,420px)_1fr] gap-6 items-start">
        {/* Left: Profitability summary (score + sales / profit / margin) */}
        <div className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4">
          <div className="text-base font-bold text-gray-900 text-center mb-1">{scoreHeading}</div>
          <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-3 sm:gap-5 xl:gap-3">
            <ScoreDonut
              score={score}
              size={180}
              gradeLabel={gradeDetails?.label || null}
              grade={currentGrade}
            />
            <dl className="w-full max-w-xs m-0 divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white text-sm">
              <div className="flex items-center justify-between px-3 py-2">
                <dt className="text-gray-600 font-medium m-0">Total Sales</dt>
                <dd className="m-0 font-bold text-gray-900 tabular-nums">
                  {formatCurrency(summary?.sales || 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <dt className="text-gray-600 font-medium m-0">Total Profit</dt>
                <dd className={`m-0 font-bold tabular-nums ${getProfitColorClass(summary?.profit)}`}>
                  {formatCurrency(summary?.profit || 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <dt className="text-gray-600 font-medium m-0">Profit Margin</dt>
                <dd className={`m-0 font-bold tabular-nums ${getProfitColorClass(summary?.profit)}`}>
                  {profitMarginPct === null ? "—" : `${profitMarginPct.toFixed(1)}%`}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right: Cost gauges */}
        <div className="flex flex-col gap-3">
          <h3 className="text-base sm:text-lg font-bold text-gray-900 m-0 text-center xl:text-left">
            Your Costs vs. Targets{" "}
            <span className="text-sm sm:text-base font-medium text-orange-600">
              (as a percentage of sales)
            </span>
          </h3>
          <div className="flex flex-wrap items-stretch justify-center xl:justify-start gap-2 sm:gap-3">
            <MiniGauge
              label="Labor"
              metricKey="labor"
              tooltipsMap={tooltips}
              goal={goals.labor}
              value={metrics.labor?.value}
              percentage={metrics.labor?.percentage}
              amount={metrics.labor?.amount}
              deltaPct={metrics.labor?.deltaPct}
              sales={summary?.sales}
            />
            <MiniGauge
              label="COGS"
              metricKey="cogs"
              tooltipsMap={tooltips}
              goal={goals.cogs}
              value={metrics.cogs?.value}
              percentage={metrics.cogs?.percentage}
              amount={metrics.cogs?.amount}
              deltaPct={metrics.cogs?.deltaPct}
              sales={summary?.sales}
            />
            <MiniGauge
              label="Rent"
              metricKey="rent"
              tooltipsMap={tooltips}
              goal={goals.rent}
              value={metrics.rent?.value}
              percentage={metrics.rent?.percentage}
              amount={metrics.rent?.amount}
              deltaPct={metrics.rent?.deltaPct}
              sales={summary?.sales}
            />
            <MiniGauge
              label="Operating Expenses"
              metricKey="operating_expenses"
              tooltipsMap={tooltips}
              goal={goals.operatingExpenses}
              value={metrics.operatingExpenses?.value}
              percentage={metrics.operatingExpenses?.percentage}
              amount={metrics.operatingExpenses?.amount}
              deltaPct={metrics.operatingExpenses?.deltaPct}
              sales={summary?.sales}
            />
          </div>

          {(gradeDetails?.message || gradeDetails?.what_can_you_be_doing) && (
            <div className="rounded-xl border border-gray-100 bg-white p-3 text-sm">
              {gradeDetails?.message && (
                <p className="text-gray-700 m-0 whitespace-pre-line">{gradeDetails.message}</p>
              )}
              {gradeDetails?.what_can_you_be_doing && (
                <p className="text-gray-600 m-0 mt-2">
                  <span className="font-semibold text-gray-800">What you can be doing: </span>
                  {gradeDetails.what_can_you_be_doing}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      
      {/* Next Steps Modal - Auto-opens for new users */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center">
              <span className="text-orange-600 font-bold text-sm">ℹ️</span>
            </div>
            <span>About your Report Card</span>
          </div>
        }
        open={isReportCardInfoModalOpen}
        onCancel={() => setIsReportCardInfoModalOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setIsReportCardInfoModalOpen(false)} className="bg-orange-500 hover:bg-orange-600 border-0">
            Got it
          </Button>,
        ]}
        width={560}
        centered
        destroyOnClose
      >
        <div className="py-1">
          <p className="text-base text-gray-700 leading-relaxed mb-3">
            This page summarizes your profitability performance for the selected date range and highlights the biggest drivers (Labor, COGS, Rent, and Operating Expenses).
          </p>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <p className="text-sm text-gray-700 m-0">
              <span className="font-semibold">Tip:</span> Look for the “i” icon throughout Growlio—click it anytime for helpful tips and guidance.
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        title={
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center">
              <span className="text-orange-600 font-bold text-sm">💡</span>
            </div>
            <span>Next Steps</span>
          </div>
        }
        open={isNextStepsModalOpen}
        onCancel={() => setIsNextStepsModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setIsNextStepsModalOpen(false)}>
            Close
          </Button>,
          <Button
            key="expenses"
            type="primary"
            onClick={() => {
              setIsNextStepsModalOpen(false);
              const isSalesStep =
                nextSetupItem?.key === RESTAURANT_STATUS_KEYS.ONE_MONTH_SALES_INFO;
              const targetRoute = isSalesStep
                ? ONBOARDING_ROUTES.SCORE
                : nextSetupRoute;
              if (isSalesStep) {
                // Former simulator: finish score with zeros instead of showing the form
                if (localStorage.getItem('simulation_restaurant_id')) {
                  setAutoZeroProfitabilityFromSimulation();
                }
                useStore.setState({
                  salesInformationData: null,
                  salesInformationLoading: false,
                  salesInformationError: null,
                });
              }
              navigate(targetRoute);
            }}
            className="bg-orange-500 hover:bg-orange-600 border-0"
            icon={<ArrowRightOutlined />}
          >
            {nextSetupLabel}
          </Button>
        ]}
        width={500}
        maskClosable={false}
        style={{
          top: '20px',
          paddingBottom: 0,
        }}
        className="next-steps-modal-top"
      >
        <div className="py-2">
          <p className="text-base text-gray-700 leading-relaxed mb-4">
            Complete your setup below, then open the Budget on your dashboard to start building your budget. Growlio will guide your next actions.
          </p>
        </div>
      </Modal>

      {/* Setup Complete Modal - shown after onboarding is fully complete */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
              <span className="text-green-700 font-bold text-sm">✅</span>
            </div>
            <span>Your setup is complete</span>
          </div>
        }
        open={isSetupCompleteModalOpen}
        onCancel={() => setIsSetupCompleteModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setIsSetupCompleteModalOpen(false)}>
            Close
          </Button>,
          <Button
            key="budget"
            type="primary"
            onClick={() => {
              setIsSetupCompleteModalOpen(false);
              navigate('/dashboard/budget');
            }}
            className="bg-orange-500 hover:bg-orange-600 border-0"
            icon={<ArrowRightOutlined />}
          >
            Start my daily budget
          </Button>,
        ]}
        width={560}
        centered
        destroyOnClose
      >
        <div className="py-1">
          <p className="text-base text-gray-700 leading-relaxed mb-3">
            Great work—your restaurant setup is complete. You can now build and track your daily budget in Growlio.
          </p>
          <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 mb-3">
            <p className="text-sm text-gray-700 m-0">
              <span className="font-semibold">Helpful tip:</span> Look for the "i" icon throughout Growlio - click it anytime for helpful tips and guidance.
            </p>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <p className="text-sm text-gray-700 m-0">
              Head to <span className="font-semibold">Budget</span> to enter your week, add daily numbers, and see how your choices impact profitability.
            </p>
          </div>
        </div>
      </Modal>
      </div>
    </>
  );
};

export default ReportCard;


