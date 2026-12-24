import React, { useEffect } from 'react';
import { Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import useStore from '../../store/store';

const GeniusPosDataGuard = ({ children }) => {
  const navigate = useNavigate();
  const geniusStatus = useStore((state) => state.geniusStatus);
  const geniusLoading = useStore((state) => state.geniusLoading);
  const geniusConnectionData = useStore((state) => state.geniusConnectionData);
  const checkGeniusStatus = useStore((state) => state.checkGeniusStatus);

  const restaurantId = localStorage.getItem('restaurant_id');
  const geniusConnected =
    geniusStatus === 'connected' || Boolean(geniusConnectionData?.connected);

  useEffect(() => {
    if (!restaurantId) return;
    checkGeniusStatus?.(restaurantId);
  }, [restaurantId, checkGeniusStatus]);

  useEffect(() => {
    if (!restaurantId) {
      navigate('/dashboard/pos-integrations', { replace: true });
      return;
    }
    if (geniusLoading || geniusStatus == null) return;
    if (geniusConnected) return;
    navigate('/dashboard/pos-integrations', { replace: true });
  }, [restaurantId, geniusLoading, geniusStatus, geniusConnected, navigate]);

  if (!geniusConnected) {
    return (
      <div className="flex min-h-[220px] items-center justify-center p-6">
        <Spin size="large" tip="Checking Genius connection..." />
      </div>
    );
  }

  return children;
};

export default GeniusPosDataGuard;
