/** Plan helpers for My Organization (Pro manage vs Lite/Grow promo). */

export const getActivePlan = (subscriptionDetails, currentPackage) =>
  subscriptionDetails?.package || currentPackage || null;

export const getPlanKey = (activePlan) =>
  String(activePlan?.key || activePlan?.name || activePlan?.package_name || '')
    .trim()
    .toLowerCase();

export const canManageOrganization = (isOwner, activePlan) => {
  if (!isOwner || !activePlan) return false;
  const features = activePlan.features || {};
  const planKey = getPlanKey(activePlan);
  return features.franchisor_network === true || planKey === 'pro' || planKey.includes('pro');
};
