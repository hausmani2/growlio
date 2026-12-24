import React, { useEffect } from 'react';
import { Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import useStore from '../../store/store';
import { getDisconnectedSquareRedirect } from '../../utils/posProviderRouting';

const SquarePosDataGuard = ({ children }) => {
  const navigate = useNavigate();
  const squareStatus = useStore((state) => state.squareStatus);
  const squareLoading = useStore((state) => state.squareLoading);
  const squareConnectionData = useStore((state) => state.squareConnectionData);
  const toastStatus = useStore((state) => state.toastStatus);
  const toastConnectionData = useStore((state) => state.toastConnectionData);
  const geniusStatus = useStore((state) => state.geniusStatus);
  const geniusConnectionData = useStore((state) => state.geniusConnectionData);
  const checkSquareStatus = useStore((state) => state.checkSquareStatus);
  const checkToastStatus = useStore((state) => state.checkToastStatus);
  const checkGeniusStatus = useStore((state) => state.checkGeniusStatus);

  const restaurantId = localStorage.getItem('restaurant_id');
  const squareConnected =
    squareStatus === 'connected' || squareConnectionData?.connected === true;
  const toastConnected =
    toastStatus === 'connected' || Boolean(toastConnectionData?.connected);
  const geniusConnected =
    geniusStatus === 'connected' || Boolean(geniusConnectionData?.connected);

  useEffect(() => {
    if (!restaurantId) return;
    checkSquareStatus?.(restaurantId);
    checkToastStatus?.(restaurantId);
    checkGeniusStatus?.(restaurantId);
  }, [restaurantId, checkSquareStatus, checkToastStatus, checkGeniusStatus]);

  useEffect(() => {
    if (!restaurantId) {
      navigate('/dashboard/pos-integrations', { replace: true });
      return;
    }
    if (squareLoading || squareStatus == null) return;
    if (squareConnected) return;
    navigate(getDisconnectedSquareRedirect({ toastConnected, geniusConnected }), {
      replace: true,
    });
  }, [
    restaurantId,
    squareLoading,
    squareStatus,
    squareConnected,
    toastConnected,
    geniusConnected,
    navigate,
  ]);

  if (!squareConnected) {
    return (
      <div className="flex min-h-[220px] items-center justify-center p-6">
        <Spin size="large" tip="Checking Square connection..." />
      </div>
    );
  }

  return children;
};

export default SquarePosDataGuard;
