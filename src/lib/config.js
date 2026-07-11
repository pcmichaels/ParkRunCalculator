import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { validateLlmConfig } from './llm.js';
import { getProjectRoot } from './paths.js';

const PROJECT_ROOT = getProjectRoot();
const DEFAULT_CONFIG_PATH = path.join(PROJECT_ROOT, 'data', 'config.json');
const DEFAULT_LOCAL_CONFIG_PATH = path.join(PROJECT_ROOT, 'data', 'config.local.json');

/** @typedef {{ url: string }} DataSourceConfig */
/** @typedef {{ runnerResults: DataSourceConfig, challengeDefinitions: DataSourceConfig, eventMetadata: DataSourceConfig }} DataSources */
/** @typedef {{ dataSources: DataSources, llm?: import('./llm.js').LlmConfig, runnerId?: string }} AppConfig */

const REQUIRED_DATA_SOURCES = [
  'runnerResults',
  'challengeDefinitions',
  'eventMetadata',
];

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * @param {string} url
 * @returns {boolean}
 */
function isValidUrl(url) {
  if (url.startsWith('local:')) {
    return url.length > 'local:'.length;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @param {unknown} base
 * @param {unknown} overlay
 * @returns {unknown}
 */
export function deepMerge(base, overlay) {
  if (overlay === null || typeof overlay !== 'object' || Array.isArray(overlay)) {
    return overlay;
  }

  if (base === null || typeof base !== 'object' || Array.isArray(base)) {
    return structuredClone(overlay);
  }

  /** @type {Record<string, unknown>} */
  const result = { .../** @type {Record<string, unknown>} */ (base) };

  for (const [key, value] of Object.entries(/** @type {Record<string, unknown>} */ (overlay))) {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = deepMerge(result[key], value);
    } else {
      result[key] = value;
    }
  }

  return result;
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: Record<string, unknown> } | { ok: false, error: string }}
 */
export function validateLocalOverlay(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Local configuration must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (raw);

  if ('runnerId' in record) {
    if (!isNonEmptyString(record.runnerId)) {
      return { ok: false, error: 'Local configuration "runnerId" must be a non-empty string.' };
    }
  }

  if ('dataSources' in record) {
    const dataSources = record.dataSources;
    if (dataSources === null || typeof dataSources !== 'object' || Array.isArray(dataSources)) {
      return { ok: false, error: 'Local configuration "dataSources" must be an object.' };
    }
  }

  if ('llm' in record) {
    const llmResult = validateLlmConfig(record.llm);
    if (!llmResult.ok) {
      return llmResult;
    }
  }

  return { ok: true, value: record };
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: AppConfig } | { ok: false, error: string }}
 */
export function validateConfig(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Configuration must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (raw);
  const { dataSources } = record;

  if (dataSources === null || typeof dataSources !== 'object' || Array.isArray(dataSources)) {
    return { ok: false, error: 'Configuration must include a "dataSources" object.' };
  }

  const sources = /** @type {Record<string, unknown>} */ (dataSources);

  for (const key of REQUIRED_DATA_SOURCES) {
    const entry = sources[key];

    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: `Missing or invalid data source: "${key}".` };
    }

    const { url } = /** @type {Record<string, unknown>} */ (entry);

    if (!isNonEmptyString(url)) {
      return { ok: false, error: `Data source "${key}" must include a non-empty "url" string.` };
    }

    if (!isValidUrl(url.trim())) {
      return { ok: false, error: `Data source "${key}" has an invalid URL: ${url}` };
    }
  }

  /** @type {AppConfig} */
  const value = {
    dataSources: {
      runnerResults: { url: sources.runnerResults.url.trim() },
      challengeDefinitions: { url: sources.challengeDefinitions.url.trim() },
      eventMetadata: { url: sources.eventMetadata.url.trim() },
    },
  };

  if ('llm' in record) {
    const llmResult = validateLlmConfig(record.llm);
    if (!llmResult.ok) {
      return llmResult;
    }
    value.llm = llmResult.value;
  }

  if ('runnerId' in record && isNonEmptyString(record.runnerId)) {
    value.runnerId = record.runnerId.trim();
  }

  return { ok: true, value };
}

/**
 * @param {string} filePath
 * @returns {Promise<{ ok: true, value: unknown } | { ok: false, error: string }>}
 */
async function readJsonFile(filePath) {
  let contents;

  try {
    contents = await readFile(filePath, 'utf8');
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    if (code === 'ENOENT') {
      return { ok: false, error: 'ENOENT' };
    }
    return { ok: false, error: `Failed to read configuration file: ${filePath}` };
  }

  try {
    return { ok: true, value: JSON.parse(contents) };
  } catch {
    return { ok: false, error: `Configuration file is not valid JSON: ${filePath}` };
  }
}

/**
 * @param {string} [configPath]
 * @param {{ localConfigPath?: string }} [options]
 * @returns {Promise<{ ok: true, value: AppConfig } | { ok: false, error: string }>}
 */
export async function loadConfig(configPath = DEFAULT_CONFIG_PATH, options = {}) {
  const localConfigPath = options.localConfigPath
    ?? path.join(path.dirname(configPath), 'config.local.json');

  const baseFile = await readJsonFile(configPath);
  if (!baseFile.ok) {
    if (baseFile.error === 'ENOENT') {
      return { ok: false, error: `Configuration file not found: ${configPath}` };
    }
    return baseFile;
  }

  const baseResult = validateConfig(baseFile.value);
  if (!baseResult.ok) {
    return baseResult;
  }

  const localFile = await readJsonFile(localConfigPath);
  if (!localFile.ok) {
    if (localFile.error === 'ENOENT') {
      return baseResult;
    }
    return localFile;
  }

  const localResult = validateLocalOverlay(localFile.value);
  if (!localResult.ok) {
    return { ok: false, error: `Invalid local configuration (${localConfigPath}): ${localResult.error}` };
  }

  const merged = deepMerge(baseResult.value, localResult.value);
  const mergedResult = validateConfig(merged);
  if (!mergedResult.ok) {
    return {
      ok: false,
      error: `Merged configuration is invalid after applying ${localConfigPath}: ${mergedResult.error}`,
    };
  }

  return mergedResult;
}

/**
 * Normalise a parkrun athlete number for URLs and cache keys.
 * Barcodes prefix the numeric ID with "A"; parkrun URLs use digits only.
 *
 * @param {string} runnerId
 * @returns {{ ok: true, runnerId: string } | { ok: false, error: string }}
 */
export function normalizeRunnerId(runnerId) {
  const trimmed = runnerId.trim();
  const withoutPrefix = /^A(?=\d)/i.test(trimmed) ? trimmed.slice(1) : trimmed;

  if (!/^\d+$/.test(withoutPrefix)) {
    return {
      ok: false,
      error:
        `Invalid runner ID "${runnerId}". Use the numeric athlete number (A prefix optional, e.g. A9385925 or 9385925).`,
    };
  }

  return { ok: true, runnerId: withoutPrefix };
}

/**
 * @param {{ mode: string, runnerId?: string | null }} args
 * @param {AppConfig} config
 * @returns {{ ok: true, runnerId: string } | { ok: false, error: string }}
 */
export function resolveRunnerId(args, config) {
  if (args.mode !== 'runner' && args.mode !== 'plan') {
    return { ok: false, error: 'Runner ID resolution is only valid for runner and plan commands.' };
  }

  if (isNonEmptyString(args.runnerId ?? '')) {
    return normalizeRunnerId(args.runnerId);
  }

  if (isNonEmptyString(config.runnerId ?? '')) {
    return normalizeRunnerId(config.runnerId);
  }

  return {
    ok: false,
    error: 'No runner ID provided. Use /runner:<id>, /plan:<id>, or set runnerId in data/config.local.json.',
  };
}

export { DEFAULT_CONFIG_PATH, DEFAULT_LOCAL_CONFIG_PATH, PROJECT_ROOT };
