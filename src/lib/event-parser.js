/**
 * Normalise parkrun events.json into a compact event catalogue.
 */

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: { countries: object, events: object[] } } | { ok: false, error: string }}
 */
export function parseEventMetadata(raw) {
  if (raw === null || typeof raw !== 'object') {
    return { ok: false, error: 'Event metadata must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (raw);
  const countries = record.countries;
  const events = record.events;

  if (countries === null || typeof countries !== 'object' || Array.isArray(countries)) {
    return { ok: false, error: 'Event metadata must include a "countries" object.' };
  }

  if (events === null || typeof events !== 'object' || Array.isArray(events)) {
    return { ok: false, error: 'Event metadata must include an "events" object.' };
  }

  const featureCollection = /** @type {Record<string, unknown>} */ (events);
  const features = featureCollection.features;

  if (!Array.isArray(features)) {
    return { ok: false, error: 'Event metadata events.features must be an array.' };
  }

  const normalisedEvents = [];

  for (const feature of features) {
    if (feature === null || typeof feature !== 'object') {
      continue;
    }

    const featureRecord = /** @type {Record<string, unknown>} */ (feature);
    const properties = featureRecord.properties;
    const geometry = featureRecord.geometry;

    if (properties === null || typeof properties !== 'object' || Array.isArray(properties)) {
      continue;
    }

    const props = /** @type {Record<string, unknown>} */ (properties);
    const eventname = typeof props.eventname === 'string' ? props.eventname : null;
    if (!eventname) {
      continue;
    }

    let latitude = null;
    let longitude = null;

    if (geometry !== null && typeof geometry === 'object' && !Array.isArray(geometry)) {
      const geometryRecord = /** @type {Record<string, unknown>} */ (geometry);
      const coordinates = geometryRecord.coordinates;
      if (Array.isArray(coordinates) && coordinates.length >= 2) {
        longitude = Number(coordinates[0]);
        latitude = Number(coordinates[1]);
      }
    }

    normalisedEvents.push({
      eventname,
      shortName: typeof props.EventShortName === 'string' ? props.EventShortName : eventname,
      longName: typeof props.EventLongName === 'string' ? props.EventLongName : eventname,
      location: typeof props.EventLocation === 'string' ? props.EventLocation : null,
      countryCode: typeof props.countrycode === 'number' ? props.countrycode : null,
      seriesId: typeof props.seriesid === 'number' ? props.seriesid : null,
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
    });
  }

  if (normalisedEvents.length === 0) {
    return { ok: false, error: 'Event metadata contains no usable events.' };
  }

  return {
    ok: true,
    value: {
      countries,
      events: normalisedEvents,
    },
  };
}
