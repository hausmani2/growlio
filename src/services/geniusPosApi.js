import { apiGet, apiPost, apiPostWithTimeout } from '../utils/axiosInterceptors';

const restaurantParams = (restaurantId, locationId) => {
  const params = { restaurant_id: restaurantId };
  if (locationId) params.location_id = locationId;
  return params;
};

export const testGeniusConnection = async (payload) => {
  const response = await apiPost('/genius_pos/test-connection/', payload);
  return response.data;
};

export const saveGeniusCredentials = async (payload) => {
  const response = await apiPost('/genius_pos/credentials/', payload);
  return response.data;
};

export const rotateGeniusCredentials = async (payload) => {
  const response = await apiPost('/genius_pos/credentials/rotate/', payload);
  return response.data;
};

export const getGeniusStatus = async (restaurantId, locationId) => {
  const response = await apiGet('/genius_pos/status/', {
    params: restaurantParams(restaurantId, locationId),
  });
  return response.data;
};

export const mapGeniusLocation = async (payload) => {
  const response = await apiPost('/genius_pos/locations/map/', payload);
  return response.data;
};

export const disconnectGenius = async (payload) => {
  const response = await apiPost('/genius_pos/disconnect/', payload);
  return response.data;
};

export const triggerGeniusSync = async (restaurantId, options = {}) => {
  const locationId =
    options.locationId || localStorage.getItem('selected_location_id');
  const response = await apiPostWithTimeout(
    '/genius_pos/sync/',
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
