import { message } from 'antd';
import {
  fetchToastPosLocations,
  fetchToastPosOrders,
  fetchToastPosTimecards,
} from '../../services/toastPosApi';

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

const createToastPosDetailsSlice = (set, get) => ({
  toastOrdersLoading: false,
  toastOrdersError: null,
  toastOrders: [],
  toastOrdersPagination: null,

  toastLocationsLoading: false,
  toastLocationsError: null,
  toastLocations: [],

  toastTimecardsLoading: false,
  toastTimecardsError: null,
  toastTimecards: [],
  toastTimecardsPagination: null,

  fetchToastOrders: async ({
    restaurantId = null,
    pageNumber = 1,
    pageSize = 10,
    silent = false,
  } = {}) => {
    set({ toastOrdersLoading: true, toastOrdersError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchToastPosOrders({ restaurantId: rid, pageNumber, pageSize });
      set({
        toastOrdersLoading: false,
        toastOrdersError: null,
        toastOrders: data?.orders || [],
        toastOrdersPagination: data?.pagination || null,
      });
      return { success: true, data };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Failed to fetch Toast orders';
      set({
        toastOrdersLoading: false,
        toastOrdersError: errorMessage,
        toastOrders: [],
        toastOrdersPagination: null,
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },

  fetchToastLocations: async ({ restaurantId = null, silent = false } = {}) => {
    set({ toastLocationsLoading: true, toastLocationsError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchToastPosLocations({ restaurantId: rid });
      set({
        toastLocationsLoading: false,
        toastLocationsError: null,
        toastLocations: data?.locations || [],
      });
      return { success: true, data };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Failed to fetch Toast locations';
      set({
        toastLocationsLoading: false,
        toastLocationsError: errorMessage,
        toastLocations: [],
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },

  fetchToastTimecards: async ({
    restaurantId = null,
    pageNumber = 1,
    silent = false,
  } = {}) => {
    set({ toastTimecardsLoading: true, toastTimecardsError: null });
    try {
      const rid = getRestaurantIdOrThrow(restaurantId, get);
      const data = await fetchToastPosTimecards({ restaurantId: rid, pageNumber });
      const currentPage = Number(data?.current_page || pageNumber || 1);
      const totalPages = Number(data?.num_pages || 1);
      const totalCount = Number(data?.total || 0);
      const pageSize = totalPages > 0 ? Math.max(1, Math.ceil(totalCount / totalPages)) : 10;
      set({
        toastTimecardsLoading: false,
        toastTimecardsError: null,
        toastTimecards: data?.results || [],
        toastTimecardsPagination: normalizePaged({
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
        'Failed to fetch Toast timecards';
      set({
        toastTimecardsLoading: false,
        toastTimecardsError: errorMessage,
        toastTimecards: [],
        toastTimecardsPagination: null,
      });
      if (!silent) message.error(errorMessage);
      return { success: false, error: errorMessage };
    }
  },
});

export default createToastPosDetailsSlice;
