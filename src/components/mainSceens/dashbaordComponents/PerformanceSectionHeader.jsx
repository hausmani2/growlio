import React, { useState } from 'react';
import { Button, Empty } from 'antd';

const cardTone = {
  default: 'bg-slate-50 border-slate-200',
  emphasis: 'bg-orange-50 border-orange-200',
  good: 'bg-emerald-50 border-emerald-200',
  alert: 'bg-red-50 border-red-200',
};

const valueTone = {
  default: 'text-slate-900',
  emphasis: 'text-orange-600',
  good: 'text-emerald-700',
  alert: 'text-red-700',
};

const PerformanceSectionHeader = ({
  title,
  subtitle,
  weekLabel,
  daysEntered = 0,
  daysClosed = 0,
  daysTotal = 7,
  extraBadge,
  editButton,
  cards = [],
  progress,
  totalsTitle = 'Weekly totals',
  totals = [],
  totalsEmpty = false,
  emptyTotalsMessage,
  defaultTotalsOpen = false,
  defaultActualOpen = false,
  children,
}) => {
  const fill = Math.max(0, Math.min(100, Number(progress?.percent) || 0));
  const over = Boolean(progress?.over);
  const [totalsOpen, setTotalsOpen] = useState(defaultTotalsOpen);
  const [actualOpen, setActualOpen] = useState(defaultActualOpen);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-4">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-4">
        <div>
          <h2 className="text-lg font-bold text-orange-600 m-0">{title}</h2>
          {subtitle ? <p className="text-xs text-slate-500 mt-1 mb-0">{subtitle}</p> : null}
          {weekLabel ? <p className="text-xs text-orange-600 font-semibold mt-1 mb-0">{weekLabel}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold bg-slate-100 text-slate-600 rounded-md px-2.5 py-1.5">
            {daysEntered} of {daysTotal} days entered
          </span>
          {daysClosed > 0 ? (
            <span className="text-xs font-semibold bg-emerald-50 text-emerald-700 rounded-md px-2.5 py-1.5">
              {daysClosed} of {daysTotal} reviewed
            </span>
          ) : null}
          {extraBadge}
          {editButton}
        </div>
      </div>

      {cards.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {cards.map((card) => {
            const tone = card.tone || 'default';
            return (
              <div
                key={card.label}
                className={`rounded-xl border p-4 min-h-[106px] ${cardTone[tone] || cardTone.default}`}
              >
                <div className="text-[11px] font-extrabold tracking-wider uppercase text-slate-500">
                  {card.label}
                </div>
                <div className={`text-[28px] font-extrabold tracking-tight mt-2 leading-none ${valueTone[tone] || valueTone.default}`}>
                  {card.value}
                </div>
                {card.hint ? <div className="text-xs text-slate-500 mt-2">{card.hint}</div> : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {progress ? (
        <div className="flex items-center gap-3 mt-3 text-xs text-slate-500">
          <span className={`font-bold whitespace-nowrap ${over ? 'text-red-600' : 'text-slate-600'}`}>
            {progress.label}
          </span>
          <div className="h-2 flex-1 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${over ? 'bg-red-500' : 'bg-emerald-600'}`}
              style={{ width: `${over ? 100 : fill}%` }}
            />
          </div>
          {progress.rightLabel ? <span className="whitespace-nowrap">{progress.rightLabel}</span> : null}
        </div>
      ) : null}

      <details
        className="mt-3 border-t border-slate-100 group"
        open={totalsOpen}
        onToggle={(event) => setTotalsOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer list-none flex items-center justify-between text-orange-600 font-semibold text-sm py-3 [&::-webkit-details-marker]:hidden">
          <span>View totals</span>
          <span className="text-lg leading-none group-open:rotate-180 transition-transform">⌄</span>
        </summary>
        <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 mb-2">
          <h3 className="text-[15px] font-semibold text-slate-800 mt-0 mb-4">{totalsTitle}</h3>
          {totalsEmpty ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyTotalsMessage || 'No totals yet.'} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {totals.map((item) => (
                <div key={item.label} className="bg-white border border-slate-200 rounded-lg p-3 min-h-[77px]">
                  <div className="text-[11px] text-slate-500 font-semibold leading-snug">{item.label}</div>
                  <div className={`block text-lg font-bold mt-2 ${item.negative ? 'text-red-600' : 'text-slate-900'}`}>
                    {item.value}
                  </div>
                  {item.hint ? <div className="text-[10px] text-slate-400 mt-1">{item.hint}</div> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </details>

      <details
        className="border-t border-slate-100 group"
        open={actualOpen}
        onToggle={(event) => setActualOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer list-none flex items-center justify-between text-orange-600 font-semibold text-sm py-3 [&::-webkit-details-marker]:hidden">
          <span>View actual</span>
          <span className="text-lg leading-none group-open:rotate-180 transition-transform">⌄</span>
        </summary>
        <div className="pb-1">{children}</div>
      </details>
    </section>
  );
};

export const EditActualButton = ({ empty, emptyLabel, label, onClick, disabled, loading, guidance }) => (
  <Button
    type="default"
    onClick={onClick}
    disabled={disabled}
    loading={loading}
    data-guidance={guidance}
    className="!bg-emerald-300 !border-emerald-400 !text-slate-900 font-semibold"
  >
    {empty ? emptyLabel : label}
  </Button>
);

export default PerformanceSectionHeader;
