import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_ROOT } from './config.js';
import { parseEventMetadata } from './event-parser.js';
import {
  enforceRateLimit,
  fetchJsonDataSource,
  isLocalDataSourceUrl,
  MIN_REQUEST_INTERVAL_MS,
  RATE_LIMIT_FILE,
  recordRequest,
} from './parkrun-fetch.js';

const CHALLENGES_CACHE_PATH = path.join(PROJECT_ROOT, 'data', 'challenges', 'challenges.json');

/**
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function validateChallengeDefinitions(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Challenge definitions must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (raw);
  const challenges = record.challenges;

  if (!Array.isArray(challenges) || challenges.length === 0) {
    return { ok: false, error: 'Challenge definitions must include a non-empty "challenges" array.' };
  }

  for (const challenge of challenges) {
    if (challenge === null || typeof challenge !== 'object' || Array.isArray(challenge)) {
      return { ok: false, error: 'Each challenge definition must be an object.' };
    }

    const challengeRecord = /** @type {Record<string, unknown>} */ (challenge);
    if (typeof challengeRecord.id !== 'string' || challengeRecord.id.trim().length === 0) {
      return { ok: false, error: 'Each challenge definition must include a non-empty "id".' };
    }
    if (typeof challengeRecord.name !== 'string' || challengeRecord.name.trim().length === 0) {
      return { ok: false, error: 'Each challenge definition must include a non-empty "name".' };
    }
    if (typeof challengeRecord.type !== 'string' || challengeRecord.type.trim().length === 0) {
      return { ok: false, error: 'Each challenge definition must include a non-empty "type".' };
    }
  }

  return { ok: true, value: record };
}

/**
 * @param {string} [cachePath]
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string } | null>}
 */
export async function readChallengesCache(cachePath = CHALLENGES_CACHE_PATH) {
  try {
    const contents = await readFile(cachePath, 'utf8');
    const parsed = JSON.parse(contents);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: `Challenge cache file is invalid: ${cachePath}` };
    }
    return { ok: true, value: parsed };
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    if (code === 'ENOENT') {
      return null;
    }
    if (err instanceof SyntaxError) {
      return { ok: false, error: `Challenge cache file is not valid JSON: ${cachePath}` };
    }
    return { ok: false, error: `Failed to read challenge cache: ${cachePath}` };
  }
}

/**
 * @param {object} data
 * @param {string} [cachePath]
 */
export async function writeChallengesCache(data, cachePath = CHALLENGES_CACHE_PATH) {
  await mkdir(path.dirname(cachePath), { recursive: true });
  await writeFile(cachePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

/**
 * @typedef {{ dataSources: { challengeDefinitions: { url: string }, eventMetadata: { url: string } } }} ChallengeConfig
 * @typedef {{
 *   fetchFn?: typeof fetch,
 *   cachePath?: string,
 *   now?: () => number,
 *   wait?: (ms: number) => Promise<void>,
 *   skipCache?: boolean,
 *   rateLimitFile?: string
 * }} ChallengeDeps
 */

/**
 * @param {string} url
 * @param {typeof fetch} fetchFn
 * @param {() => number} now
 * @param {(ms: number) => Promise<void>} wait
 * @param {string} rateLimitFile
 * @returns {Promise<{ ok: true, data: unknown, sourceUrl: string } | { ok: false, error: string }>}
 */
async function loadJsonSource(url, fetchFn, now, wait, rateLimitFile) {
  if (!isLocalDataSourceUrl(url)) {
    await enforceRateLimit(now, wait, rateLimitFile);
  }

  const result = await fetchJsonDataSource(url, fetchFn);
  if (!result.ok) {
    return result;
  }

  if (!isLocalDataSourceUrl(url)) {
    await recordRequest(now, rateLimitFile);
  }

  return { ok: true, data: result.data, sourceUrl: url };
}

/**
 * @param {ChallengeConfig} config
 * @param {ChallengeDeps} [deps]
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string }>}
 */
export async function getChallengeData(config, deps = {}) {
  const fetchFn = deps.fetchFn ?? fetch;
  const cachePath = deps.cachePath ?? CHALLENGES_CACHE_PATH;
  const now = deps.now ?? (() => Date.now());
  const wait = deps.wait ?? sleep;
  const skipCache = deps.skipCache ?? false;
  const rateLimitFile = deps.rateLimitFile ?? RATE_LIMIT_FILE;

  if (!skipCache) {
    const cached = await readChallengesCache(cachePath);
    if (cached === null) {
      // continue to download
    } else if (!cached.ok) {
      return cached;
    } else {
      return cached;
    }
  }

  const challengeUrl = config.dataSources.challengeDefinitions.url;
  const eventUrl = config.dataSources.eventMetadata.url;

  const challengeResult = await loadJsonSource(challengeUrl, fetchFn, now, wait, rateLimitFile);
  if (!challengeResult.ok) {
    return challengeResult;
  }

  const validatedChallenges = validateChallengeDefinitions(challengeResult.data);
  if (!validatedChallenges.ok) {
    return validatedChallenges;
  }

  const eventResult = await loadJsonSource(eventUrl, fetchFn, now, wait, rateLimitFile);
  if (!eventResult.ok) {
    return eventResult;
  }

  const parsedEvents = parseEventMetadata(eventResult.data);
  if (!parsedEvents.ok) {
    return parsedEvents;
  }

  const value = {
    challengeDefinitions: validatedChallenges.value,
    events: parsedEvents.value.events,
    countries: parsedEvents.value.countries,
    downloadedAt: new Date(now()).toISOString(),
    sources: {
      challengeDefinitions: challengeResult.sourceUrl,
      eventMetadata: eventResult.sourceUrl,
    },
  };

  await writeChallengesCache(value, cachePath);
  return { ok: true, value };
}

export { CHALLENGES_CACHE_PATH, MIN_REQUEST_INTERVAL_MS };
