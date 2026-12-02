/** Plan helpers for My Organization (Pro manage vs Lite/Grow promo). */

import { RESTAURANT_ROLES, normalizeRestaurantRole } from './rolePermissions';

export const getActivePlan = (subscriptionDetails, currentPackage) =>
  subscriptionDetails?.package || currentPackage || null;

export const getPlanKey = (activePlan) =>
  String(activePlan?.key || activePlan?.name || activePlan?.package_name || '')
    .trim()
    .toLowerCase();

/** Fast owner check from cached user memberships (no members API wait). */
export const isRestaurantOwnerFromUser = (user, restaurantId) => {
  if (!user || !restaurantId) return false;
  if (normalizeRestaurantRole(user.restaurant_role) === RESTAURANT_ROLES.OWNER) {
    const memberships = user.restaurant_memberships;
    if (!Array.isArray(memberships) || memberships.length === 0) return true;
    return memberships.some(
      (m) =>
        String(m.restaurant_id) === String(restaurantId) &&
        normalizeRestaurantRole(m.role) === RESTAURANT_ROLES.OWNER
    );
  }
  return (user.restaurant_memberships || []).some(
    (m) =>
      String(m.restaurant_id) === String(restaurantId) &&
      normalizeRestaurantRole(m.role) === RESTAURANT_ROLES.OWNER
  );
};

export const canManageOrganization = (isOwner, activePlan) => {
  if (!isOwner || !activePlan) return false;
  const features = activePlan.features || {};
  const planKey = getPlanKey(activePlan);
  return features.franchisor_network === true || planKey === 'pro' || planKey.includes('pro');
};
