import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPosProviderRoute,
  isGeniusIntegration,
  isSquareIntegration,
  isToastIntegration,
} from './posProviderRouting.js';

describe('posProviderRouting', () => {
  it('keeps Square on the existing Square page', () => {
    assert.equal(getPosProviderRoute({ slug: 'square' }), '/dashboard/square');
    assert.equal(isSquareIntegration({ name: 'Square' }), true);
  });

  it('routes Toast to the Toast wizard', () => {
    assert.equal(getPosProviderRoute({ slug: 'toast' }), '/dashboard/toast');
    assert.equal(isToastIntegration({ slug: 'toast' }), true);
  });

  it('routes Genius to the Genius wizard', () => {
    assert.equal(getPosProviderRoute({ slug: 'genius' }), '/dashboard/genius');
    assert.equal(isGeniusIntegration({ slug: 'genius' }), true);
  });
});
