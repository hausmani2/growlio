export const getPosProviderRoute = (integration) => {
  const key = String(integration?.slug || integration?.name || '').toLowerCase();
  if (key.includes('square')) return '/dashboard/square';
  if (key.includes('toast')) return '/dashboard/toast';
  if (key.includes('genius')) return '/dashboard/genius';
  return null;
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
