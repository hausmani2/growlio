import React from 'react';
import { Alert, Button, Spin } from 'antd';
import { ArrowLeftOutlined, CheckOutlined } from '@ant-design/icons';

export const POS_CONNECT_STEPS = ['Instructions', 'Credentials', 'Map locations', 'Status'];

export const PosConnectPage = ({ children }) => (
  <div className="p-4 pb-36 md:p-6 md:pb-32">{children}</div>
);

export const PosConnectHeader = ({
  title,
  description,
  onBack,
  backLabel = 'Back to POS integrations',
}) => (
  <div className="mb-4 rounded-xl border border-gray-100 bg-white p-5 shadow-lg md:p-6">
    <div className="flex flex-col gap-4 border-b border-gray-200 pb-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex-1">
        <h1 className="mb-2 text-2xl font-bold text-orange-600 md:text-3xl">{title}</h1>
        {description ? <p className="text-base text-gray-600 md:text-lg">{description}</p> : null}
      </div>
      {onBack ? (
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={onBack}
          className="border-gray-300 hover:!border-orange-400 hover:!text-orange-500"
        >
          {backLabel}
        </Button>
      ) : null}
    </div>
  </div>
);

const stepCircleClass = (active, done) =>
  `flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
    active
      ? 'bg-[#FF6900] text-white shadow-[0_6px_16px_rgba(255,105,0,0.24)]'
      : done
        ? 'bg-orange-100 text-orange-700'
        : 'bg-gray-100 text-gray-500'
  }`;

export const PosConnectStepper = ({ current, items = POS_CONNECT_STEPS }) => (
  <div className="mb-4 rounded-xl border border-gray-100 bg-white p-4 shadow-lg md:p-5">
    <div className="md:hidden">
      <div className="flex items-center gap-2">
        {items.map((item, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <React.Fragment key={item}>
              <div className={stepCircleClass(active, done)}>
                {done ? <CheckOutlined /> : index + 1}
              </div>
              {index < items.length - 1 ? (
                <div className={`h-px flex-1 ${done ? 'bg-orange-200' : 'bg-gray-200'}`} />
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
      <p className="mb-0 mt-3 text-sm font-semibold text-gray-900">
        Step {current + 1} of {items.length}: {items[current]}
      </p>
    </div>
    <div className="hidden md:flex md:flex-row md:items-center md:justify-between md:gap-4">
      {items.map((item, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <div key={item} className="flex flex-1 items-center gap-3">
            <div className={stepCircleClass(active, done)}>
              {done ? <CheckOutlined /> : index + 1}
            </div>
            <div className="min-w-0">
              <p className={`mb-0 text-sm ${active ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>
                {item}
              </p>
            </div>
            {index < items.length - 1 ? (
              <div className={`ml-auto h-px flex-1 ${done ? 'bg-orange-200' : 'bg-gray-200'}`} />
            ) : null}
          </div>
        );
      })}
    </div>
  </div>
);

export const PosConnectCard = ({ title, description, children, footer }) => (
  <div className="mb-20 rounded-xl border border-gray-100 bg-white p-5 shadow-lg md:p-6">
    {title ? <h2 className="mb-2 text-xl font-semibold text-gray-900">{title}</h2> : null}
    {description ? <p className="mb-5 text-gray-600">{description}</p> : null}
    {children}
    {footer ? (
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end [&_.ant-btn]:w-full sm:[&_.ant-btn]:w-auto">
        {footer}
      </div>
    ) : null}
  </div>
);

export const PosInstructionList = ({ items }) => (
  <ol className="space-y-3">
    {items.map((item, index) => (
      <li
        key={item}
        className="flex gap-3 rounded-xl border border-orange-100 bg-orange-50/60 p-4"
      >
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#FF6900] text-sm font-semibold text-white">
          {index + 1}
        </span>
        <p className="mb-0 pt-1 text-sm leading-6 text-gray-700">{item}</p>
      </li>
    ))}
  </ol>
);

export const PosField = ({ label, hint, children }) => (
  <label className="mb-3 block">
    <span className="mb-1 block text-sm font-semibold text-gray-800">{label}</span>
    {children}
    {hint ? <span className="mt-1.5 block text-xs text-gray-500">{hint}</span> : null}
  </label>
);

export const PosConnectAlerts = ({ error, success }) => (
  <>
    {error ? <Alert className="mb-4 rounded-lg" type="error" showIcon message={error} /> : null}
    {success ? <Alert className="mb-4 rounded-lg" type="success" showIcon message={success} /> : null}
  </>
);

export const PosProcessingCard = ({ title, message, detail }) => (
  <div className="mb-20 rounded-xl border border-orange-100 bg-white p-8 text-center shadow-lg md:p-10">
    <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-orange-50">
      <Spin size="large" className="[&_.ant-spin-dot-item]:bg-[#FF6900]" />
    </div>
    <h2 className="mb-2 text-xl font-semibold text-gray-900">{title}</h2>
    <p className="mx-auto mb-3 max-w-xl text-base leading-7 text-gray-600">{message}</p>
    {detail ? <p className="mx-auto mb-0 max-w-xl text-sm leading-6 text-gray-500">{detail}</p> : null}
  </div>
);

export const PosUpgradeCard = ({ onUpgrade }) => (
  <div className="rounded-xl border border-orange-100 bg-white p-6 shadow-lg">
    <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="mb-2 text-xl font-semibold text-gray-900">Upgrade Required</h2>
        <p className="mb-0 max-w-3xl leading-6 text-gray-600">
          This feature is not available on the Lite plan. Upgrade to the Grow or Pro plans
          to unlock POS integrations.
        </p>
      </div>
      <Button type="primary" size="large" onClick={onUpgrade}>
        Upgrade My Plan
      </Button>
    </div>
  </div>
);
