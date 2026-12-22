import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isToastMappedForLocation,
  shouldUseGeniusSync,
  shouldUseToastSync,
} from './posSyncRouting.js';

describe('posSyncRouting', () => {
  it('keeps Square locations on the Square sync path', () => {
    assert.equal(
      shouldUseToastSync({
        squareStatus: 'connected',
        toastConnectionData: {
          connected: true,
          mapped_location: { growlio_location_id: 68 },
        },
        locationId: 68,
      }),
      false
    );
  });

  it('uses Toast sync only when the selected location is mapped', () => {
    assert.equal(
      shouldUseToastSync({
        squareStatus: 'disconnected',
        toastConnectionData: {
          connected: true,
          mapped_location: { growlio_location_id: 68 },
        },
        locationId: 68,
      }),
      true
    );
    assert.equal(
      isToastMappedForLocation(
        {
          connected: true,
          locations: [{ growlio_location_id: 12 }],
        },
        68
      ),
      false
    );
  });

  it('uses Genius sync only when Square and Toast are not active', () => {
    assert.equal(
      shouldUseGeniusSync({
        squareStatus: 'disconnected',
        toastConnectionData: { connected: false },
        geniusConnectionData: {
          connected: true,
          mapped_location: { growlio_location_id: 68 },
        },
        locationId: 68,
      }),
      true
    );
    assert.equal(
      shouldUseGeniusSync({
        squareStatus: 'connected',
        geniusConnectionData: {
          connected: true,
          mapped_location: { growlio_location_id: 68 },
        },
        locationId: 68,
      }),
      false
    );
  });
});
