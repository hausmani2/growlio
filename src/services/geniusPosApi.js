import { apiGet, apiPost } from '../utils/axiosInterceptors';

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

const detailsParams = (restaurantId, extra = {}) => {
  const params = restaurantParams(
    restaurantId,
    extra.locationId || localStorage.getItem('selected_location_id')
  );
  if (extra.pageNumber) params.page = extra.pageNumber;
  if (extra.pageSize) params.page_size = extra.pageSize;
  return params;
};

export const fetchGeniusPosLocations = async ({ restaurantId, locationId } = {}) => {
  const response = await apiGet('/genius_pos/locations/', {
    params: detailsParams(restaurantId, { locationId }),
  });
  return response.data;
};

export const fetchGeniusPosOrders = async ({
  restaurantId,
  locationId,
  pageNumber = 1,
  pageSize = 10,
} = {}) => {
  const response = await apiGet('/genius_pos/orders/', {
    params: detailsParams(restaurantId, { locationId, pageNumber, pageSize }),
  });
  return response.data;
};

export const fetchGeniusPosTimecards = async ({
  restaurantId,
  locationId,
  pageNumber = 1,
  pageSize = 10,
} = {}) => {
  const response = await apiGet('/genius_pos/timecards/', {
    params: detailsParams(restaurantId, { locationId, pageNumber, pageSize }),
  });
  return response.data;
};

export const getGeniusSyncJob = async (jobId) => {
  const response = await apiGet(`/genius_pos/sync/${jobId}/`);
  return response.data;
};

const GENIUS_SYNC_POLL_MS = 2000;
const GENIUS_SYNC_WAIT_MS = 10 * 60 * 1000;
const GENIUS_SYNC_FAILED = new Set(['failed', 'auth_required', 'conflict']);

const waitForGeniusSyncJob = async (jobId) => {
  const started = Date.now();
  while (Date.now() - started < GENIUS_SYNC_WAIT_MS) {
    const job = await getGeniusSyncJob(jobId);
    if (job?.status === 'completed') {
      return { ...job, success: true };
    }
    if (GENIUS_SYNC_FAILED.has(job?.status)) {
      return { ...job, success: false };
    }
    await new Promise((resolve) => setTimeout(resolve, GENIUS_SYNC_POLL_MS));
  }
  throw new Error('Genius sync is still running. Keep this page open or refresh in a minute.');
};

export const triggerGeniusSync = async (restaurantId, options = {}) => {
  const locationId =
    options.locationId || localStorage.getItem('selected_location_id');
  const response = await apiPost('/genius_pos/sync/', {
    restaurant_id: restaurantId,
    location_id: locationId,
    start_date: options.startDate,
    end_date: options.endDate,
    dates: options.dates,
    skip_existing: Boolean(options.skipExisting),
  });
  const data = response.data || {};
  if (data.job_id && (data.status === 'queued' || data.status === 'processing')) {
    return waitForGeniusSyncJob(data.job_id);
  }
  return data;
};
