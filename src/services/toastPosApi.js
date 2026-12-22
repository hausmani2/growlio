import { apiGet, apiPost, apiPostWithTimeout } from '../utils/axiosInterceptors';

const restaurantParams = (restaurantId, locationId) => {
  const params = { restaurant_id: restaurantId };
  if (locationId) params.location_id = locationId;
  return params;
};

export const testToastConnection = async (payload) => {
  const response = await apiPost('/toast_pos/test-connection/', payload);
  return response.data;
};

export const saveToastCredentials = async (payload) => {
  const response = await apiPost('/toast_pos/credentials/', payload);
  return response.data;
};

export const rotateToastCredentials = async (payload) => {
  const response = await apiPost('/toast_pos/credentials/rotate/', payload);
  return response.data;
};

export const getToastStatus = async (restaurantId, locationId) => {
  const response = await apiGet('/toast_pos/status/', {
    params: restaurantParams(restaurantId, locationId),
  });
  return response.data;
};

export const mapToastLocation = async (payload) => {
  const response = await apiPost('/toast_pos/locations/map/', payload);
  return response.data;
};

export const disconnectToast = async (payload) => {
  const response = await apiPost('/toast_pos/disconnect/', payload);
  return response.data;
};

export const triggerToastSync = async (restaurantId, options = {}) => {
  const locationId =
    options.locationId || localStorage.getItem('selected_location_id');
  const response = await apiPostWithTimeout(
    '/toast_pos/sync/',
    {
      restaurant_id: restaurantId,
      location_id: locationId,
      start_date: options.startDate,
      end_date: options.endDate,
    },
    180000
  );
  return response.data;
};

export const getToastSyncJob = async (jobId) => {
  const response = await apiGet(`/toast_pos/sync/${jobId}/`);
  return response.data;
};
