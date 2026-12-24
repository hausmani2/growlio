import React, { useEffect } from 'react';
import { Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import useStore from '../../store/store';

const ToastPosDataGuard = ({ children }) => {
  const navigate = useNavigate();
  const toastStatus = useStore((state) => state.toastStatus);
  const toastLoading = useStore((state) => state.toastLoading);
  const toastConnectionData = useStore((state) => state.toastConnectionData);
  const checkToastStatus = useStore((state) => state.checkToastStatus);

  const restaurantId = localStorage.getItem('restaurant_id');
  const toastConnected =
    toastStatus === 'connected' || Boolean(toastConnectionData?.connected);

  useEffect(() => {
    if (!restaurantId) return;
    checkToastStatus?.(restaurantId);
  }, [restaurantId, checkToastStatus]);

  useEffect(() => {
    if (!restaurantId) {
      navigate('/dashboard/pos-integrations', { replace: true });
      return;
    }
    if (toastLoading || toastStatus == null) return;
    if (toastConnected) return;
    navigate('/dashboard/pos-integrations', { replace: true });
  }, [restaurantId, toastLoading, toastStatus, toastConnected, navigate]);

  if (!toastConnected) {
    return (
      <div className="flex min-h-[220px] items-center justify-center p-6">
        <Spin size="large" tip="Checking Toast connection..." />
      </div>
    );
  }

  return children;
};

export default ToastPosDataGuard;
