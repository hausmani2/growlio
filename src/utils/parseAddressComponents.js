/**
 * Parse Google Places / Geocoding address components into form fields.
 * Also supports a plain formatted-address fallback when components are missing.
 */

const getComponent = (addressComponents, type, useShort = false) => {
  const match = (addressComponents || []).find((component) =>
    Array.isArray(component.types) && component.types.includes(type)
  );
  if (!match) return '';
  return useShort ? match.short_name || match.long_name || '' : match.long_name || match.short_name || '';
};

const firstComponent = (addressComponents, types, useShort = false) => {
  for (const type of types) {
    const value = getComponent(addressComponents, type, useShort);
    if (value) return value;
  }
  return '';
};

/**
 * Build street line (Address 1) from street_number + route.
 * Falls back to premise / subpremise when route is missing.
 */
export const buildStreetAddress = (addressComponents) => {
  if (!addressComponents || !Array.isArray(addressComponents)) return '';

  const streetNumber = getComponent(addressComponents, 'street_number');
  const route = getComponent(addressComponents, 'route');
  if (streetNumber && route) return `${streetNumber} ${route}`.trim();
  if (route) return route;
  if (streetNumber) return streetNumber;

  const premise = getComponent(addressComponents, 'premise');
  const subpremise = getComponent(addressComponents, 'subpremise');
  if (premise && subpremise) return `${premise} ${subpremise}`.trim();
  return premise || subpremise || '';
};

/**
 * City priority for US/Canada places where locality is often missing
 * (townships, CDPs, boroughs). Prefer city-like names over county.
 */
export const resolveCityName = (addressComponents) =>
  firstComponent(addressComponents, [
    'locality',
    'postal_town',
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
    'administrative_area_level_3',
    'administrative_area_level_2', // county — last resort
  ]);

/**
 * @param {Array} addressComponents - Google address_components
 * @returns {{ streetAddress: string, city: string, state: string, zipCode: string, country: string }}
 */
export const parseAddressComponents = (addressComponents) => {
  if (!addressComponents || !Array.isArray(addressComponents)) {
    return { streetAddress: '', city: '', state: '', zipCode: '', country: '' };
  }

  return {
    streetAddress: buildStreetAddress(addressComponents),
    city: resolveCityName(addressComponents),
    state: getComponent(addressComponents, 'administrative_area_level_1', true),
    zipCode: getComponent(addressComponents, 'postal_code'),
    country: getComponent(addressComponents, 'country', true),
  };
};

/**
 * Best-effort parse of a comma-separated formatted address when Places details
 * did not return address_components (intermittent API failures).
 *
 * Example: "34352 Rhode Island St, Clinton Township, MI 48035, USA"
 */
export const parseFormattedAddressFallback = (formattedAddress = '') => {
  const empty = { streetAddress: '', city: '', state: '', zipCode: '', country: '' };
  const raw = String(formattedAddress || '').trim();
  if (!raw) return empty;

  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return { ...empty, streetAddress: raw };
  }

  const result = { ...empty, streetAddress: parts[0] };
  const last = parts[parts.length - 1];
  const maybeCountry = last.toUpperCase();
  const hasCountry =
    maybeCountry === 'USA' ||
    maybeCountry === 'US' ||
    maybeCountry === 'UNITED STATES' ||
    maybeCountry === 'UNITED STATES OF AMERICA' ||
    maybeCountry === 'CA' ||
    maybeCountry === 'CANADA';

  if (hasCountry) {
    result.country =
      maybeCountry.startsWith('CA') || maybeCountry === 'CANADA' ? 'CA' : 'US';
  }

  const regionPart = hasCountry ? parts[parts.length - 2] : last;
  const cityPart = hasCountry
    ? parts.length >= 3
      ? parts[parts.length - 3]
      : ''
    : parts.length >= 2
      ? parts[parts.length - 2]
      : '';

  // "MI 48035" or "Michigan 48035" or "ON M5V 2T6"
  const regionMatch = String(regionPart || '').match(
    /^([A-Za-z]{2}|[A-Za-z .]+?)\s+([A-Z0-9][A-Z0-9 \-]+)$/i
  );
  if (regionMatch) {
    const stateToken = regionMatch[1].trim();
    result.state = stateToken.length === 2 ? stateToken.toUpperCase() : stateToken;
    result.zipCode = regionMatch[2].trim().toUpperCase();
  } else if (/^[A-Za-z]{2}$/.test(regionPart || '')) {
    result.state = regionPart.toUpperCase();
  }

  if (cityPart) result.city = cityPart;
  return result;
};

/**
 * Prefer Places components; fall back to formatted address text.
 */
export const parsePlaceAddress = (details, formattedAddress) => {
  const fromComponents = parseAddressComponents(details?.address_components);
  const hasUsefulSplit =
    fromComponents.streetAddress ||
    fromComponents.city ||
    fromComponents.state ||
    fromComponents.zipCode;

  if (hasUsefulSplit) {
    return {
      ...fromComponents,
      // If Google omitted street pieces, don't keep the full city/state string in Address 1.
      streetAddress:
        fromComponents.streetAddress ||
        parseFormattedAddressFallback(
          formattedAddress || details?.formatted_address || ''
        ).streetAddress,
    };
  }

  return parseFormattedAddressFallback(
    formattedAddress || details?.formatted_address || ''
  );
};

/**
 * Map country code to form country value
 * Maps ISO country codes to form values (e.g., "US" -> "1", "CA" -> "2")
 */
export const mapCountryCodeToFormValue = (countryCode) => {
  const countryMap = {
    US: '1',
    USA: '1',
    CA: '2',
    CAN: '2',
  };
  return countryMap[String(countryCode || '').toUpperCase()] || '';
};

/**
 * Map form country value to country code for Google Places API
 */
export const mapFormValueToCountryCode = (formValue) => {
  const formMap = {
    '1': 'us',
    '2': 'ca',
  };
  return formMap[formValue] || null;
};
