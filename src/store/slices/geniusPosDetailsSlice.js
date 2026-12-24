import { message } from 'antd';
import {
  fetchGeniusPosLocations,
  fetchGeniusPosOrders,
  fetchGeniusPosTimecards,
} from '../../services/geniusPosApi';

const getRestaurantIdOrThrow = (restaurantId, get) => {
  const rid = restaurantId || localStorage.getItem('restaurant_id') || get()?.restaurantId;
  if (!rid) throw new Error('Restaurant ID is required');
  return rid;
};

const normalizePaged = ({ currentPage, pageSize, totalCount, totalPages }) => ({
  current_page: currentPage,
  page_size: pageSize,
  total_count: totalCount,
  total_pages: totalPages,
  has_next: currentPage < totalPages,
  has_previous: currentPage > 1,
});

const createGeniusPosDetailsSlice = (set, get) => ({
  geniusOrdersLoading: false,
  geniusOrdersError: null,
  geniusOrders: [],
  geniusOrdersPagination: null,

  geniusLocationsLoading: false,
  geniusLocationsError: null,
  geniusLocations: [],

  geniusTimecardsLoading: false,
  geniusTimecardsError: null,
  geniusTimecards: [],
  geniusTimecardsPagination: null,

  fetchGeniusOrders: async ({
    restaurantId = null,
    pageNumber = 1,
    pageSize = 10,
    silent = false,
  } = {}) => {
    set({ geniusOrdersLoading: true, geniusOrdersError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchGeniusPosOrders({ restaurantId: rid, pageNumber, pageSize });
      set({
        geniusOrdersLoading: false,
        geniusOrdersError: null,
        geniusOrders: data?.orders || [],
        geniusOrdersPagination: data?.pagination || null,
      });
      return { success: true, data };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Failed to fetch Genius orders';
      set({
        geniusOrdersLoading: false,
        geniusOrdersError: errorMessage,
        geniusOrders: [],
        geniusOrdersPagination: null,
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },

  fetchGeniusLocations: async ({ restaurantId = null, silent = false } = {}) => {
    set({ geniusLocationsLoading: true, geniusLocationsError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchGeniusPosLocations({ restaurantId: rid });
      set({
        geniusLocationsLoading: false,
        geniusLocationsError: null,
        geniusLocations: data?.locations || [],
      });
      return { success: true, data };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Failed to fetch Genius locations';
      set({
        geniusLocationsLoading: false,
        geniusLocationsError: errorMessage,
        geniusLocations: [],
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },

  fetchGeniusTimecards: async ({
    restaurantId = null,
    pageNumber = 1,
    silent = false,
  } = {}) => {
    set({ geniusTimecardsLoading: true, geniusTimecardsError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchGeniusPosTimecards({ restaurantId: rid, pageNumber });
      const currentPage = Number(data?.current_page || pageNumber || 1);
      const totalPages = Number(data?.num_pages || 1);
      const totalCount = Number(data?.total || 0);
      const pageSize = totalPages > 0 ? Math.max(1, Math.ceil(totalCount / totalPages)) : 10;
      set({
        geniusTimecardsLoading: false,
        geniusTimecardsError: null,
        geniusTimecards: data?.results || [],
        geniusTimecardsPagination: normalizePaged({
          currentPage,
          pageSize,
          totalCount,
          totalPages,
        }),
      });
      return { success: true, data };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Failed to fetch Genius timecards';
      set({
        geniusTimecardsLoading: false,
        geniusTimecardsError: errorMessage,
        geniusTimecards: [],
        geniusTimecardsPagination: null,
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },
});

export default createGeniusPosDetailsSlice;
