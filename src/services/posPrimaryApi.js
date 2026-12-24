import { apiGet, apiPost } from '../utils/axiosInterceptors';

export const getPosPrimary = async (restaurantId, locationId) => {
  const response = await apiGet('/toast_pos/primary/', {
    params: {
      restaurant_id: restaurantId,
      location_id: locationId,
    },
  });
  return response.data;
};

export const setPosPrimary = async ({ restaurantId, locationId, primaryProvider }) => {
  const response = await apiPost('/toast_pos/primary/', {
    restaurant_id: restaurantId,
    location_id: locationId,
    primary_provider: primaryProvider,
  });
  return response.data;
};
