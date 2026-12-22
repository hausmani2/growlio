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

export const shouldUseToastSync = ({
  squareStatus,
  squareConnectionData,
  toastConnectionData,
  locationId,
} = {}) => {
  if (isSquareConnectedStatus(squareStatus, squareConnectionData)) return false;
  return isToastMappedForLocation(toastConnectionData, locationId);
};

export const shouldUseGeniusSync = ({
  squareStatus,
  squareConnectionData,
  toastConnectionData,
  geniusConnectionData,
  locationId,
} = {}) => {
  if (isSquareConnectedStatus(squareStatus, squareConnectionData)) return false;
  if (isToastMappedForLocation(toastConnectionData, locationId)) return false;
  return isGeniusMappedForLocation(geniusConnectionData, locationId);
};
