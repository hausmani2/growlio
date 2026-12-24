import React, { useEffect, useMemo, useState } from 'react';
import { Card, Typography } from 'antd';
import useStore from '../../../store/store';
import GenericDataTable from '../../common/GenericDataTable';
import PageHeaderSection from '../../common/PageHeaderSection';

const { Text } = Typography;

const currency = (amount) => {
  if (amount === null || amount === undefined || amount === '') return '-';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(amount));
  } catch {
    return `${amount}`;
  }
};

const GeniusOrders = () => {
  const fetchGeniusOrders = useStore((s) => s.fetchGeniusOrders);
  const loading = useStore((s) => s.geniusOrdersLoading);
  const error = useStore((s) => s.geniusOrdersError);
  const orders = useStore((s) => s.geniusOrders);
  const pagination = useStore((s) => s.geniusOrdersPagination);
  const selectedLocationId = useStore((s) => s.selectedLocationId);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    fetchGeniusOrders?.({ pageNumber: page, pageSize, silent: true });
  }, [fetchGeniusOrders, page, pageSize, selectedLocationId]);

  const columns = useMemo(
    () => [
      { title: 'Ticket', dataIndex: 'ticket_number', key: 'ticket_number', width: 120 },
      { title: 'Order ID', dataIndex: 'order_id', key: 'order_id', width: 220 },
      { title: 'Location', dataIndex: 'location_name', key: 'location_name', width: 180 },
      { title: 'State', dataIndex: 'state', key: 'state', width: 120 },
      {
        title: 'Opened',
        dataIndex: 'created_at',
        key: 'created_at',
        width: 200,
        render: (v) => (v ? new Date(v).toLocaleString() : '-'),
      },
      {
        title: 'Net Sales',
        key: 'net_sales',
        width: 130,
        render: (_, r) => currency(r?.net_sales),
      },
      {
        title: 'Line Items',
        key: 'line_items',
        render: (_, r) => {
          const items = Array.isArray(r?.line_items) ? r.line_items : [];
          if (!items.length) return '-';
          return (
            <div className="min-w-[260px]">
              {items.slice(0, 3).map((li, idx) => (
                <div key={`${r?.order_id || r?.id}-${idx}`} className="text-xs text-gray-700">
                  <Text strong>{li?.name || 'Item'}</Text> · qty {li?.quantity || '-'} ·{' '}
                  {currency(li?.total_price)}
                </div>
              ))}
              {items.length > 3 ? <div className="text-xs text-gray-500">+{items.length - 3} more</div> : null}
            </div>
          );
        },
      },
    ],
    []
  );

  return (
    <div className="w-full">
      <PageHeaderSection title="Genius Orders" description="Orders synced from Genius." />
      <Card className="shadow-lg border border-gray-100" bodyStyle={{ padding: 16 }}>
        <GenericDataTable
          rowKey={(r) => r?.id ?? r?.order_id}
          columns={columns}
          dataSource={orders || []}
          loading={loading}
          error={error}
          pagination={{
            current: pagination?.current_page || page,
            pageSize: pagination?.page_size || pageSize,
            total: pagination?.total_count || 0,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
        />
      </Card>
    </div>
  );
};

export default GeniusOrders;
