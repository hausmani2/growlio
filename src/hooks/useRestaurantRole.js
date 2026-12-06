import { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../utils/axiosInterceptors';
import useStore from '../store/store';
import { RESTAURANT_ROLES, getRolePermissions, normalizeRestaurantRole } from '../utils/rolePermissions';
import {
  alignSelectedLocationToRestaurant,
  isFranchiseReadOnlyView,
} from '../utils/franchiseContext';

/** Shared in-flight / resolved fetch so many hook mounts don't spam the API. */
const roleFetchCache = new Map();

const cacheKey = (restaurantId, locationId) =>
  `${restaurantId || ''}:${locationId || ''}`;

const useRestaurantRole = () => {
  const user = useStore((state) => state.user);
  const setUser = useStore((state) => state.setUser);
  const selectedLocationId = useStore((state) => state.selectedLocationId);
  const [members, setMembers] = useState([]);

  const restaurantId = localStorage.getItem('restaurant_id');
  const storedRole = user?.restaurant_role || user?.role;
  const hasCachedRoleHint = Boolean(
    storedRole ||
      (Array.isArray(user?.restaurant_memberships) &&
        user.restaurant_memberships.some(
          (membership) => String(membership.restaurant_id) === String(restaurantId)
        ))
  );
  // Don't block first paint when role/memberships are already cached from login.
  const [loading, setLoading] = useState(!!restaurantId && !hasCachedRoleHint);

  useEffect(() => {
    let cancelled = false;

    const fetchRole = async () => {
      // Franchisor viewing a franchisee: skip members role fetch (read-only, no Settings).
      if (isFranchiseReadOnlyView()) {
        setLoading(false);
        return;
      }

      if (!restaurantId) {
        setLoading(false);
        return;
      }

      try {
        // Read user once from store — do not put user object fields in effect deps
        // (setUser → auth-storage-change re-parses memberships and would loop forever).
        const currentUser = useStore.getState().user;
        const ownerAtAnyLocation = (currentUser?.restaurant_memberships || []).some(
          (membership) =>
            String(membership.restaurant_id) === String(restaurantId) &&
            normalizeRestaurantRole(membership.role) === RESTAURANT_ROLES.OWNER
        );
        const alreadyKnown = Boolean(currentUser?.restaurant_role) || ownerAtAnyLocation;
        if (!alreadyKnown) setLoading(true);

        const store = useStore.getState();
        const aligned = await alignSelectedLocationToRestaurant({
          fetchLocations: store.fetchLocations,
          setSelectedLocationId: store.setSelectedLocationId,
          preferredLocationId: selectedLocationId,
        });
        if (cancelled) return;
        const locationId = aligned.locationId || selectedLocationId;
        if (!locationId) {
          setLoading(false);
          return;
        }

        const key = cacheKey(restaurantId, locationId);
        let memberList;
        const cached = roleFetchCache.get(key);
        if (cached?.members) {
          memberList = cached.members;
        } else if (cached?.promise) {
          memberList = await cached.promise;
        } else {
          const promise = apiGet(
            `/restaurant_v2/members/?restaurant_id=${restaurantId}&location_id=${locationId}`
          ).then((response) => {
            const list = Array.isArray(response.data)
              ? response.data
              : response.data?.data || [];
            roleFetchCache.set(key, { members: list });
            return list;
          });
          roleFetchCache.set(key, { promise });
          try {
            memberList = await promise;
          } catch (err) {
            roleFetchCache.delete(key);
            throw err;
          }
        }

        if (cancelled) return;
        setMembers(memberList);

        const currentMember = memberList.find((member) => {
          const sameEmail =
            currentUser?.email &&
            member?.email &&
            String(member.email).toLowerCase() === String(currentUser.email).toLowerCase();
          const sameUserId =
            currentUser?.id &&
            member?.user_id &&
            String(member.user_id) === String(currentUser.id);
          return sameEmail || sameUserId;
        });

        const resolvedRole = currentMember?.role
          ? normalizeRestaurantRole(currentMember.role)
          : ownerAtAnyLocation
            ? RESTAURANT_ROLES.OWNER
            : null;

        if (resolvedRole) {
          const latest = useStore.getState().user;
          const nextRole = latest?.role || resolvedRole;
          // Only write when something actually changed — avoids auth-storage-change loops.
          if (
            latest?.restaurant_role !== resolvedRole ||
            (latest?.role == null && nextRole != null)
          ) {
            setUser?.({
              restaurant_role: resolvedRole,
              role: nextRole,
            });
          }
        }
      } catch (error) {
        console.error('Failed to fetch restaurant members for role:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchRole();

    return () => {
      cancelled = true;
    };
    // Intentionally omit user.* — reading from getState() inside prevents setUser loops.
  }, [restaurantId, selectedLocationId, setUser]);

  const permissions = useMemo(() => getRolePermissions(storedRole), [storedRole]);

  return {
    ...permissions,
    loading,
    members,
    restaurantId,
    locationId: selectedLocationId,
  };
};

export default useRestaurantRole;
