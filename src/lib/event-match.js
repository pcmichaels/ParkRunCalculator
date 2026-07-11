/**
 * Match runner result event names to the normalised event catalogue.
 */

/**
 * @param {string} name
 * @returns {string}
 */
export function normaliseEventName(name) {
  return name.trim().toLowerCase();
}

/**
 * @param {string} runnerEventName
 * @param {{ shortName: string, eventname: string, longName: string }[]} events
 * @returns {object | null}
 */
export function findEventByRunnerName(runnerEventName, events) {
  const target = normaliseEventName(runnerEventName);

  return (
    events.find(
      (event) =>
        normaliseEventName(event.shortName) === target
        || normaliseEventName(event.eventname) === target
        || normaliseEventName(event.longName) === target,
    ) ?? null
  );
}

/**
 * @param {string} shortName
 * @param {{ shortName: string, eventname: string, longName: string }[]} events
 * @returns {object | null}
 */
export function findEventByShortName(shortName, events) {
  const target = normaliseEventName(shortName);

  return (
    events.find(
      (event) =>
        normaliseEventName(event.shortName) === target
        || normaliseEventName(event.eventname) === target,
    ) ?? null
  );
}

/**
 * @param {string} text
 * @returns {string}
 */
export function getStartLetter(text) {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed[0].toLowerCase() : '';
}

/**
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number}
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
