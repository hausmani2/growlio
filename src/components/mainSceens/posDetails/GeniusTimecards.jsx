import React, { useEffect, useMemo, useState } from 'react';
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

const GeniusTimecards = () => {
  const fetchGeniusTimecards = useStore((s) => s.fetchGeniusTimecards);
  const loading = useStore((s) => s.geniusTimecardsLoading);
  const error = useStore((s) => s.geniusTimecardsError);
  const timecards = useStore((s) => s.geniusTimecards);
  const pagination = useStore((s) => s.geniusTimecardsPagination);
  const selectedLocationId = useStore((s) => s.selectedLocationId);
  const [page, setPage] = useState(1);

  useEffect(() => {
    fetchGeniusTimecards?.({ pageNumber: page, silent: true });
  }, [fetchGeniusTimecards, page, selectedLocationId]);

  const columns = useMemo(
    () => [
      { title: 'Timecard ID', dataIndex: 'timecard_id', key: 'timecard_id', width: 180 },
      { title: 'Location', dataIndex: 'location_name', key: 'location_name', width: 180 },
      { title: 'Team Member', dataIndex: 'team_member_id', key: 'team_member_id', width: 160 },
      { title: 'Status', dataIndex: 'status', key: 'status', width: 120 },
      { title: 'Start', dataIndex: 'start_at', key: 'start_at', width: 200, render: formatApiDateTime },
      { title: 'End', dataIndex: 'end_at', key: 'end_at', width: 200, render: formatApiDateTime },
      { title: 'Hours', dataIndex: 'hours', key: 'hours', width: 100 },
      {
        title: 'Labor Cost',
        key: 'labor_cost',
        width: 140,
        render: (_, r) => `${r?.labor_cost ?? 0} ${r?.currency || ''}`.trim(),
      },
    ],
    []
  );

  return (
    <div className="w-full">
      <PageHeaderSection title="Genius Timecards" description="Labor time punches synced from Genius." />
      <Card className="shadow-lg border border-gray-100" bodyStyle={{ padding: 16 }}>
        <GenericDataTable
          rowKey={(r) => r?.timecard_id}
          columns={columns}
          dataSource={timecards || []}
          loading={loading}
          error={error}
          pagination={{
            current: pagination?.current_page || page,
            pageSize: pagination?.page_size || 10,
            total: pagination?.total_count || 0,
            showSizeChanger: false,
            onChange: (p) => setPage(p),
          }}
        />
      </Card>
    </div>
  );
};

export default GeniusTimecards;
