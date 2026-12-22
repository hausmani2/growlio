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

const GeniusStatusPanel = ({
  status,
  canManage,
  onRotate,
  onDisconnect,
  onSync,
  rotating = false,
  disconnecting = false,
  syncing = false,
}) => {
  const connected = Boolean(status?.connected);
  const lastSync = status?.last_sync_at || status?.mapped_location?.last_sync_at;
  const mappedCount = (status?.locations || []).filter((row) => row.growlio_location_id).length;
  const locationName =
    status?.mapped_location?.name ||
    (status?.locations || []).find((row) => row.growlio_location_id)?.name;

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-lg md:p-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-gray-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-orange-50 p-2 text-orange-600">
            <SafetyCertificateOutlined className="text-xl" />
          </div>
          <div>
            <h2 className="mb-0 text-xl font-bold text-gray-900">Genius connection</h2>
            <p className="mb-0 text-sm text-gray-500">Client ID and Location API Key status</p>
          </div>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button type="primary" onClick={onSync} loading={syncing} disabled={!connected}>
              Sync now
            </Button>
            <Button onClick={onRotate} loading={rotating} disabled={!connected}>
              Rotate secret
            </Button>
            <Popconfirm
              title="Disconnect Genius?"
              description="This will disconnect Genius for this restaurant."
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
                ? 'Genius is connected. Growlio uses the saved keys to fetch sales and labor.'
                : 'Genius is not connected. Enter the Client ID and Client Secret to start.'}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">Client ID</p>
          <p className="mb-0 font-semibold text-gray-900">
            Ending {status?.client_id_last4 || '----'}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">Genius location</p>
          <p className="mb-0 font-semibold text-gray-900">{locationName || 'Not mapped'}</p>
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

export default GeniusStatusPanel;
