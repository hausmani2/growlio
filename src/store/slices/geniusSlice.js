import { getGeniusStatus } from '../../services/geniusPosApi';

const createGeniusSlice = (set, get) => ({
  geniusLoading: false,
  geniusError: null,
  geniusStatus: null,
  geniusConnectionData: null,

  checkGeniusStatus: async (restaurantId) => {
    if (!restaurantId) return null;
    set({ geniusLoading: true, geniusError: null });
    try {
      const locationId =
        get().selectedLocationId || localStorage.getItem('selected_location_id');
      const data = await getGeniusStatus(restaurantId, locationId);
      set({
        geniusLoading: false,
        geniusStatus: data?.connected ? 'connected' : 'disconnected',
        geniusConnectionData: data,
      });
      return data;
    } catch (error) {
      set({
        geniusLoading: false,
        geniusStatus: 'disconnected',
        geniusError: error?.response?.data?.message || 'Unable to check Genius status.',
      });
      return null;
    }
  },
});

export default createGeniusSlice;
