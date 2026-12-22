import React from 'react';
import { Button, Popconfirm } from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';

const formatLastSync = (value) => {
  if (!value) return 'Never synced';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
};

const ToastStatusPanel = ({
  status,
  canManage,
  onRotate,
  onDisconnect,
  rotating = false,
  disconnecting = false,
}) => {
  const connected = Boolean(status?.connected);
  const lastSync = status?.last_sync_at || status?.mapped_location?.last_sync_at;
  const mappedCount = (status?.locations || []).filter((row) => row.growlio_location_id).length;

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-lg md:p-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-gray-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-orange-50 p-2 text-orange-600">
            <SafetyCertificateOutlined className="text-xl" />
          </div>
          <div>
            <h2 className="mb-0 text-xl font-bold text-gray-900">Toast connection</h2>
            <p className="mb-0 text-sm text-gray-500">Standard API credential status</p>
          </div>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={onRotate} loading={rotating} disabled={!connected}>
              Rotate secret
            </Button>
            <Popconfirm
              title="Disconnect Toast?"
              description="This will disconnect Toast for this restaurant."
              okText="Disconnect"
              cancelText="Cancel"
              okButtonProps={{ danger: true }}
              onConfirm={onDisconnect}
            >
              <Button danger loading={disconnecting} disabled={!connected}>
                Disconnect
              </Button>
            </Popconfirm>
          </div>
        ) : null}
      </div>

      <div
        className={`rounded-xl border-2 p-6 ${
          connected
            ? 'border-green-200 bg-gradient-to-r from-green-50 to-emerald-50'
            : 'border-gray-200 bg-gradient-to-r from-gray-50 to-slate-50'
        }`}
      >
        <div className="flex items-start gap-4">
          <div className={connected ? 'text-green-500' : 'text-gray-400'}>
            {connected ? (
              <CheckCircleOutlined className="text-3xl" />
            ) : (
              <CloseCircleOutlined className="text-3xl" />
            )}
          </div>
          <div>
            <span
              className={`mb-3 inline-flex rounded-full px-4 py-1.5 text-sm font-semibold text-white shadow-sm ${
                connected
                  ? 'bg-gradient-to-r from-green-500 to-emerald-500'
                  : 'bg-gradient-to-r from-gray-400 to-slate-400'
              }`}
            >
              {connected ? 'Connected' : 'Not connected'}
            </span>
            <p className="mb-0 leading-relaxed text-gray-700">
              {connected
                ? 'Toast is connected. Map locations and sync sales and labor from Close Day.'
                : 'Toast is not connected. Enter Standard API credentials to start syncing.'}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">Client ID</p>
          <p className="mb-0 font-semibold text-gray-900">
            Ending {status?.client_id_last4 || '----'}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">Mapped locations</p>
          <p className="mb-0 font-semibold text-gray-900">{mappedCount}</p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">Last sync</p>
          <p className="mb-0 font-semibold text-gray-900">{formatLastSync(lastSync)}</p>
        </div>
      </div>
    </div>
  );
};

export default ToastStatusPanel;
