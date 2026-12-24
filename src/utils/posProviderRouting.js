export const POS_CONNECT_FROM = {
  CONNECT_POS: 'connect-pos',
  POS_INTEGRATIONS: 'pos-integrations',
};

export const getPosProviderRoute = (integration) => {
  const key = String(integration?.slug || integration?.name || '').toLowerCase();
  if (key.includes('square')) return '/dashboard/square';
  if (key.includes('toast')) return '/dashboard/toast';
  if (key.includes('genius')) return '/dashboard/genius';
  return null;
};

const toSearchParams = (searchParams) => {
  if (searchParams instanceof URLSearchParams) return searchParams;
  return new URLSearchParams(searchParams || '');
};

export const withPosConnectFrom = (route, from, extra = {}) => {
  if (!route) return route;
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (extra.origin) params.set('origin', extra.origin);
  if (extra.next) params.set('next', extra.next);
  const qs = params.toString();
  return qs ? `${route}?${qs}` : route;
};

export const getPosConnectBackTarget = (searchParams) => {
  const params = toSearchParams(searchParams);
  const from = String(params.get('from') || '').toLowerCase();

  if (from === POS_CONNECT_FROM.CONNECT_POS) {
    const nextParams = new URLSearchParams();
    const origin = params.get('origin');
    const next = params.get('next');
    if (origin) nextParams.set('from', origin);
    if (next) nextParams.set('next', next);
    const qs = nextParams.toString();
    return {
      path: qs ? `/onboarding/connect-pos?${qs}` : '/onboarding/connect-pos',
      label: 'Back to Connect your POS',
    };
  }

  return {
    path: '/dashboard/pos-integrations',
    label: 'Back to POS integrations',
  };
};

export const getDisconnectedSquareRedirect = ({ toastConnected, geniusConnected } = {}) => {
  if (toastConnected) return '/dashboard/toast';
  if (geniusConnected) return '/dashboard/genius';
  return '/dashboard/pos-integrations';
};

export const isGeniusIntegration = (integration) => {
  const key = String(integration?.slug || integration?.name || '').toLowerCase();
  return key.includes('genius');
};

export const isSquareIntegration = (integration) => {
  const key = String(integration?.slug || integration?.name || '').toLowerCase();
  return key.includes('square');
};

export const isToastIntegration = (integration) => {
  const key = String(integration?.slug || integration?.name || '').toLowerCase();
  return key.includes('toast');
};
