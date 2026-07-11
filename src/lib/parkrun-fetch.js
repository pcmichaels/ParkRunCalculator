import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_ROOT } from './config.js';

const RATE_LIMIT_FILE = path.join(PROJECT_ROOT, 'data', '.last-parkrun-request');
const MIN_REQUEST_INTERVAL_MS = 10_000;

/** Browser-like headers; parkrun returns HTTP 403 for minimal clients. */
const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
};

/**
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isLocalDataSourceUrl(url) {
  return url.startsWith('local:');
}

/**
 * @param {string} url
 * @returns {string}
 */
export function resolveLocalDataSourcePath(url) {
  return path.join(PROJECT_ROOT, url.slice('local:'.length).replace(/^\//, ''));
}

/**
 * @param {() => number} now
 * @param {(ms: number) => Promise<void>} wait
 * @param {string} rateLimitFile
 */
export async function enforceRateLimit(now, wait, rateLimitFile) {
  let lastRequest = 0;

  try {
    const contents = await readFile(rateLimitFile, 'utf8');
    const parsed = Date.parse(contents.trim());
    if (!Number.isNaN(parsed)) {
      lastRequest = parsed;
    }
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    if (code !== 'ENOENT') {
      throw err;
    }
  }

  const elapsed = now() - lastRequest;
  if (lastRequest > 0 && elapsed < MIN_REQUEST_INTERVAL_MS) {
    await wait(MIN_REQUEST_INTERVAL_MS - elapsed);
  }
}

/**
 * @param {() => number} now
 * @param {string} rateLimitFile
 */
export async function recordRequest(now, rateLimitFile) {
  await mkdir(path.dirname(rateLimitFile), { recursive: true });
  await writeFile(rateLimitFile, new Date(now()).toISOString(), 'utf8');
}

/**
 * @param {string} url
 * @param {typeof fetch} fetchFn
 * @returns {Promise<{ ok: true, text: string } | { ok: false, error: string }>}
 */
export async function fetchRemoteText(url, fetchFn = fetch) {
  let response;

  try {
    response = await fetchFn(url, { headers: FETCH_HEADERS });
  } catch {
    return { ok: false, error: `Failed to download data from ${url}` };
  }

  if (response.status === 429 || response.status === 503) {
    return {
      ok: false,
      error: `Parkrun website is temporarily unavailable (HTTP ${response.status}). Try again later.`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `Failed to download data: HTTP ${response.status} from ${url}`,
    };
  }

  return { ok: true, text: await response.text() };
}

/**
 * @param {string} url
 * @returns {Promise<{ ok: true, data: unknown } | { ok: false, error: string }>}
 */
export async function readLocalJson(url) {
  const filePath = resolveLocalDataSourcePath(url);

  try {
    const contents = await readFile(filePath, 'utf8');
    return { ok: true, data: JSON.parse(contents) };
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    if (code === 'ENOENT') {
      return { ok: false, error: `Local data source not found: ${filePath}` };
    }
    if (err instanceof SyntaxError) {
      return { ok: false, error: `Local data source is not valid JSON: ${filePath}` };
    }
    return { ok: false, error: `Failed to read local data source: ${filePath}` };
  }
}

/**
 * @param {string} url
 * @param {typeof fetch} fetchFn
 * @returns {Promise<{ ok: true, data: unknown } | { ok: false, error: string }>}
 */
export async function fetchJsonDataSource(url, fetchFn = fetch) {
  if (isLocalDataSourceUrl(url)) {
    return readLocalJson(url);
  }

  const fetchResult = await fetchRemoteText(url, fetchFn);
  if (!fetchResult.ok) {
    return fetchResult;
  }

  try {
    return { ok: true, data: JSON.parse(fetchResult.text) };
  } catch {
    return { ok: false, error: `Data source is not valid JSON: ${url}` };
  }
}

export { RATE_LIMIT_FILE, MIN_REQUEST_INTERVAL_MS, FETCH_HEADERS };
