import { getToastStatus } from '../../services/toastPosApi';

const createToastSlice = (set, get) => ({
  toastLoading: false,
  toastError: null,
  toastStatus: null,
  toastConnectionData: null,

  checkToastStatus: async (restaurantId) => {
    if (!restaurantId) return null;
    set({ toastLoading: true, toastError: null });
    try {
      const locationId =
        get().selectedLocationId || localStorage.getItem('selected_location_id');
      const data = await getToastStatus(restaurantId, locationId);
      set({
        toastLoading: false,
        toastStatus: data?.connected ? 'connected' : 'disconnected',
        toastConnectionData: data,
      });
      return data;
    } catch (error) {
      set({
        toastLoading: false,
        toastStatus: 'disconnected',
        toastError: error?.response?.data?.message || 'Unable to check Toast status.',
      });
      return null;
    }
  },
});

export default createToastSlice;
