export const isSquareConnectedStatus = (squareStatus, squareConnectionData) =>
  squareStatus === 'connected' || squareConnectionData?.connected === true;

export const isToastMappedForLocation = (toastConnectionData, locationId) => {
  if (!toastConnectionData?.connected) return false;
  const mapped = toastConnectionData.mapped_location;
  if (mapped?.growlio_location_id) {
    if (!locationId) return true;
    return String(mapped.growlio_location_id) === String(locationId);
  }
  if (!locationId) {
    return (toastConnectionData.locations || []).some((row) => row.growlio_location_id);
  }
  return (toastConnectionData.locations || []).some(
    (row) => String(row.growlio_location_id) === String(locationId)
  );
};

export const isGeniusMappedForLocation = (geniusConnectionData, locationId) => {
  if (!geniusConnectionData?.connected) return false;
  const mapped = geniusConnectionData.mapped_location;
  if (mapped?.growlio_location_id) {
    if (!locationId) return true;
    return String(mapped.growlio_location_id) === String(locationId);
  }
  if (!locationId) {
    return (geniusConnectionData.locations || []).some((row) => row.growlio_location_id);
  }
  return (geniusConnectionData.locations || []).some(
    (row) => String(row.growlio_location_id) === String(locationId)
  );
};

export const primaryPickerProviders = ({
  connectedProviders = [],
  squareConnected = false,
  toastConnected = false,
  geniusConnected = false,
} = {}) => {
  const connected = new Set(
    (connectedProviders || [])
      .map((provider) => String(provider || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (squareConnected) connected.add('square');
  if (toastConnected) connected.add('toast');
  if (geniusConnected) connected.add('genius');
  return ['square', 'toast', 'genius'].filter((provider) => connected.has(provider));
};

export const resolvePrimaryPosProvider = ({
  primaryProvider,
  squareStatus,
  squareConnectionData,
  toastConnectionData,
  geniusConnectionData,
  locationId,
} = {}) => {
  const squareConnected = isSquareConnectedStatus(squareStatus, squareConnectionData);
  const toastMapped = isToastMappedForLocation(toastConnectionData, locationId);
  const geniusMapped = isGeniusMappedForLocation(geniusConnectionData, locationId);
  const connected = [];
  if (squareConnected) connected.push('square');
  if (toastMapped) connected.push('toast');
  if (geniusMapped) connected.push('genius');

  const requested = String(primaryProvider || '').toLowerCase();
  if (requested && connected.includes(requested)) return requested;
  if (squareConnected) return 'square';
  if (toastMapped) return 'toast';
  if (geniusMapped) return 'genius';
  return 'none';
};

export const shouldUseToastSync = ({
  primaryProvider,
  squareStatus,
  squareConnectionData,
  toastConnectionData,
  locationId,
} = {}) =>
  resolvePrimaryPosProvider({
    primaryProvider,
    squareStatus,
    squareConnectionData,
    toastConnectionData,
    locationId,
  }) === 'toast';

export const shouldUseGeniusSync = ({
  primaryProvider,
  squareStatus,
  squareConnectionData,
  toastConnectionData,
  geniusConnectionData,
  locationId,
} = {}) =>
  resolvePrimaryPosProvider({
    primaryProvider,
    squareStatus,
    squareConnectionData,
    toastConnectionData,
    geniusConnectionData,
    locationId,
  }) === 'genius';
