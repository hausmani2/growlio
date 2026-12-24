import React, { useEffect, useMemo } from 'react';
import { Card } from 'antd';
import useStore from '../../../store/store';
import GenericDataTable from '../../common/GenericDataTable';
import PageHeaderSection from '../../common/PageHeaderSection';

const formatApiDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-US');
};

const ToastLocations = () => {
  const fetchToastLocations = useStore((s) => s.fetchToastLocations);
  const loading = useStore((s) => s.toastLocationsLoading);
  const error = useStore((s) => s.toastLocationsError);
  const locations = useStore((s) => s.toastLocations);
  const selectedLocationId = useStore((s) => s.selectedLocationId);

  useEffect(() => {
    fetchToastLocations?.({ silent: true });
  }, [fetchToastLocations, selectedLocationId]);

  const columns = useMemo(
    () => [
      { title: 'Name', dataIndex: 'name', key: 'name', width: 220 },
      { title: 'Restaurant GUID', dataIndex: 'account_number', key: 'account_number', width: 220 },
      { title: 'Timezone', dataIndex: 'timezone', key: 'timezone', width: 180 },
      {
        title: 'Mapped',
        key: 'growlio_location_id',
        width: 120,
        render: (_, r) => (r?.growlio_location_id ? 'Yes' : 'No'),
      },
      {
        title: 'Sync',
        key: 'sync_enabled',
        width: 120,
        render: (_, r) => (r?.sync_enabled ? 'Enabled' : 'Disabled'),
      },
      {
        title: 'Last Orders Sync',
        dataIndex: 'last_orders_synced_at',
        key: 'last_orders_synced_at',
        width: 200,
        render: formatApiDateTime,
      },
      {
        title: 'Last Labor Sync',
        dataIndex: 'last_labor_synced_at',
        key: 'last_labor_synced_at',
        width: 200,
        render: formatApiDateTime,
      },
    ],
    []
  );

  return (
    <div className="w-full">
      <PageHeaderSection title="Toast Locations" description="Toast locations connected to this restaurant." />
      <Card className="shadow-lg border border-gray-100" bodyStyle={{ padding: 16 }}>
        <GenericDataTable
          rowKey={(r) => r?.id ?? r?.account_number}
          columns={columns}
          dataSource={locations || []}
          loading={loading}
          error={error}
          pagination={false}
        />
      </Card>
    </div>
  );
};

export default ToastLocations;
