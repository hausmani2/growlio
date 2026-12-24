import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  POS_CONNECT_FROM,
  getDisconnectedSquareRedirect,
  getPosConnectBackTarget,
  getPosProviderRoute,
  isGeniusIntegration,
  isSquareIntegration,
  isToastIntegration,
  withPosConnectFrom,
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

  it('returns Connect your POS with the original onboarding query', () => {
    const route = withPosConnectFrom('/dashboard/genius', POS_CONNECT_FROM.CONNECT_POS, {
      origin: 'budget',
      next: '/dashboard/budget',
    });
    assert.equal(
      route,
      '/dashboard/genius?from=connect-pos&origin=budget&next=%2Fdashboard%2Fbudget'
    );
    assert.deepEqual(getPosConnectBackTarget(new URLSearchParams(route.split('?')[1])), {
      path: '/onboarding/connect-pos?from=budget&next=%2Fdashboard%2Fbudget',
      label: 'Back to Connect your POS',
    });
  });

  it('returns the POS catalog when Back did not start on Connect your POS', () => {
    assert.deepEqual(getPosConnectBackTarget('from=pos-integrations'), {
      path: '/dashboard/pos-integrations',
      label: 'Back to POS integrations',
    });
    assert.deepEqual(getPosConnectBackTarget(''), {
      path: '/dashboard/pos-integrations',
      label: 'Back to POS integrations',
    });
  });

  it('redirects Square data pages to the connected provider', () => {
    assert.equal(getDisconnectedSquareRedirect({ toastConnected: true }), '/dashboard/toast');
    assert.equal(getDisconnectedSquareRedirect({ geniusConnected: true }), '/dashboard/genius');
    assert.equal(getDisconnectedSquareRedirect({}), '/dashboard/pos-integrations');
  });
});
