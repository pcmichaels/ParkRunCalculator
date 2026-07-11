import { mkdir, readFile, writeFile } from 'node:fs/promises';

import path from 'node:path';

import { PROJECT_ROOT } from './config.js';

import { parseRunnerHtml } from './runner-parser.js';

import {

  enforceRateLimit,

  fetchRemoteText,

  MIN_REQUEST_INTERVAL_MS,

  RATE_LIMIT_FILE,

  recordRequest,

} from './parkrun-fetch.js';



const RUNNERS_CACHE_DIR = path.join(PROJECT_ROOT, 'data', 'runners');



/**

 * @param {string} template

 * @param {string} runnerId

 * @returns {string}

 */

export function buildRunnerUrl(template, runnerId) {

  return template.replace(/\{runnerId\}/g, runnerId);

}



/**

 * @param {string} runnerId

 * @param {string} [cacheDir]

 * @returns {string}

 */

export function getRunnerCachePath(runnerId, cacheDir = RUNNERS_CACHE_DIR) {

  return path.join(cacheDir, `${runnerId}.json`);

}



/**

 * @param {number} ms

 */

function sleep(ms) {

  return new Promise((resolve) => {

    setTimeout(resolve, ms);

  });

}



/**

 * @param {string} runnerId

 * @param {string} [cacheDir]

 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string } | null>}

 */

export async function readRunnerCache(runnerId, cacheDir = RUNNERS_CACHE_DIR) {

  const cachePath = getRunnerCachePath(runnerId, cacheDir);



  try {

    const contents = await readFile(cachePath, 'utf8');

    const parsed = JSON.parse(contents);

    if (!parsed || typeof parsed !== 'object') {

      return { ok: false, error: `Runner cache file is invalid: ${cachePath}` };

    }

    return { ok: true, value: parsed };

  } catch (err) {

    const code = /** @type {NodeJS.ErrnoException} */ (err).code;

    if (code === 'ENOENT') {

      return null;

    }

    if (err instanceof SyntaxError) {

      return { ok: false, error: `Runner cache file is not valid JSON: ${cachePath}` };

    }

    return { ok: false, error: `Failed to read runner cache: ${cachePath}` };

  }

}



/**

 * @param {string} runnerId

 * @param {object} data

 * @param {string} [cacheDir]

 */

export async function writeRunnerCache(runnerId, data, cacheDir = RUNNERS_CACHE_DIR) {

  await mkdir(cacheDir, { recursive: true });

  const cachePath = getRunnerCachePath(runnerId, cacheDir);

  await writeFile(cachePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

}



/**

 * @param {string} url

 * @param {typeof fetch} fetchFn

 * @returns {Promise<{ ok: true, html: string } | { ok: false, error: string }>}

 */

export async function fetchRunnerPage(url, fetchFn = fetch) {

  const fetchResult = await fetchRemoteText(url, fetchFn);

  if (!fetchResult.ok) {

    return fetchResult;

  }



  return { ok: true, html: fetchResult.text };

}



/**

 * @typedef {{ dataSources: { runnerResults: { url: string } } }} RunnerConfig

 * @typedef {{

 *   fetchFn?: typeof fetch,

 *   cacheDir?: string,

 *   now?: () => number,

 *   wait?: (ms: number) => Promise<void>,

 *   skipCache?: boolean,

 *   rateLimitFile?: string

 * }} RunnerDeps

 */



/**

 * @param {string} runnerId

 * @param {RunnerConfig} config

 * @param {RunnerDeps} [deps]

 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string }>}

 */

export async function getRunnerData(runnerId, config, deps = {}) {

  const fetchFn = deps.fetchFn ?? fetch;

  const cacheDir = deps.cacheDir ?? RUNNERS_CACHE_DIR;

  const now = deps.now ?? (() => Date.now());

  const wait = deps.wait ?? sleep;

  const skipCache = deps.skipCache ?? false;

  const rateLimitFile = deps.rateLimitFile ?? RATE_LIMIT_FILE;



  if (!skipCache) {

    const cached = await readRunnerCache(runnerId, cacheDir);

    if (cached === null) {

      // continue to download

    } else if (!cached.ok) {

      return cached;

    } else {

      return cached;

    }

  }



  const sourceUrl = buildRunnerUrl(config.dataSources.runnerResults.url, runnerId);



  await enforceRateLimit(now, wait, rateLimitFile);



  const fetchResult = await fetchRunnerPage(sourceUrl, fetchFn);

  if (!fetchResult.ok) {

    return fetchResult;

  }



  await recordRequest(now, rateLimitFile);



  const parseResult = parseRunnerHtml(fetchResult.html, {

    runnerId,

    sourceUrl,

    downloadedAt: new Date(now()).toISOString(),

  });



  if (!parseResult.ok) {

    return parseResult;

  }



  await writeRunnerCache(runnerId, parseResult.value, cacheDir);

  return parseResult;

}



export { RUNNERS_CACHE_DIR, RATE_LIMIT_FILE, MIN_REQUEST_INTERVAL_MS };


