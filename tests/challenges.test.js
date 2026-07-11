import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseEventMetadata } from '../src/lib/event-parser.js';
import {
  getChallengeData,
  readChallengesCache,
  validateChallengeDefinitions,
  writeChallengesCache,
  MIN_REQUEST_INTERVAL_MS,
} from '../src/lib/challenges.js';
import { isLocalDataSourceUrl, resolveLocalDataSourcePath } from '../src/lib/parkrun-fetch.js';
import { PROJECT_ROOT } from '../src/lib/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsFixturePath = path.join(__dirname, 'fixtures', 'events-mini.json');
const challengeFixturePath = path.join(PROJECT_ROOT, 'data', 'sources', 'challenge-definitions.json');

const challengeConfig = {
  dataSources: {
    runnerResults: { url: 'https://www.parkrun.org.uk/parkrunner/{runnerId}/all/' },
    challengeDefinitions: { url: 'local:data/sources/challenge-definitions.json' },
    eventMetadata: { url: 'https://images.parkrun.com/events.json' },
  },
};

describe('isLocalDataSourceUrl', () => {
  it('detects local data source URLs', () => {
    assert.equal(isLocalDataSourceUrl('local:data/sources/challenge-definitions.json'), true);
    assert.equal(isLocalDataSourceUrl('https://example.com/data.json'), false);
  });
});

describe('resolveLocalDataSourcePath', () => {
  it('resolves local URLs relative to the project root', () => {
    const resolved = resolveLocalDataSourcePath('local:data/sources/challenge-definitions.json');
    assert.equal(resolved, path.join(PROJECT_ROOT, 'data', 'sources', 'challenge-definitions.json'));
  });
});

describe('validateChallengeDefinitions', () => {
  it('accepts valid challenge definitions', async () => {
    const raw = JSON.parse(await readFile(challengeFixturePath, 'utf8'));
    const result = validateChallengeDefinitions(raw);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.ok(Array.isArray(result.value.challenges));
      assert.ok(result.value.challenges.length > 0);
    }
  });

  it('rejects missing challenges array', () => {
    const result = validateChallengeDefinitions({ version: 1 });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /challenges/i);
    }
  });
});

describe('parseEventMetadata', () => {
  it('normalises parkrun events.json features', async () => {
    const raw = JSON.parse(await readFile(eventsFixturePath, 'utf8'));
    const result = parseEventMetadata(raw);

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.events.length, 3);
      assert.equal(result.value.events[0].eventname, 'bushy');
      assert.equal(result.value.events[0].shortName, 'Bushy Park');
      assert.equal(result.value.events[0].latitude, 51.410992);
      assert.ok(result.value.countries['97']);
    }
  });

  it('rejects metadata without events', () => {
    const result = parseEventMetadata({ countries: {} });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /events/i);
    }
  });
});

describe('challenge cache', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-challenge-cache-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('writes and reads cached challenge data', async () => {
    const payload = {
      challengeDefinitions: { challenges: [] },
      events: [],
      countries: {},
      downloadedAt: '2026-07-10T12:00:00.000Z',
      sources: {},
    };
    const cachePath = path.join(tempDir, 'challenges.json');

    await writeChallengesCache(payload, cachePath);
    const cached = await readChallengesCache(cachePath);

    assert.ok(cached);
    assert.equal(cached.ok, true);
    if (cached.ok) {
      assert.deepEqual(cached.value, payload);
    }
  });
});

describe('getChallengeData', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-challenge-data-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('loads challenge definitions and event metadata, then caches the result', async () => {
    const eventsJson = await readFile(eventsFixturePath, 'utf8');
    let fetchCount = 0;
    const cachePath = path.join(tempDir, 'challenges.json');

    const result = await getChallengeData(challengeConfig, {
      cachePath,
      skipCache: true,
      fetchFn: async (url) => {
        if (url.includes('events.json')) {
          fetchCount += 1;
          return {
            ok: true,
            status: 200,
            text: async () => eventsJson,
          };
        }
        throw new Error(`Unexpected fetch: ${url}`);
      },
    });

    assert.equal(result.ok, true);
    assert.equal(fetchCount, 1);

    if (result.ok) {
      assert.equal(result.value.events.length, 3);
      assert.ok(result.value.challengeDefinitions.challenges.length > 10);
      assert.equal(result.value.sources.eventMetadata, challengeConfig.dataSources.eventMetadata.url);
      assert.equal(
        result.value.sources.challengeDefinitions,
        challengeConfig.dataSources.challengeDefinitions.url,
      );
    }

    const cached = await readChallengesCache(cachePath);
    assert.ok(cached?.ok);
  });

  it('returns cached data without fetching again', async () => {
    const eventsJson = await readFile(eventsFixturePath, 'utf8');
    const cachePath = path.join(tempDir, 'cached-challenges.json');
    let fetchCount = 0;

    await getChallengeData(challengeConfig, {
      cachePath,
      skipCache: true,
      fetchFn: async () => {
        fetchCount += 1;
        return {
          ok: true,
          status: 200,
          text: async () => eventsJson,
        };
      },
    });

    const cachedResult = await getChallengeData(challengeConfig, {
      cachePath,
      fetchFn: async () => {
        fetchCount += 1;
        throw new Error('fetch should not be called when cache exists');
      },
    });

    assert.equal(cachedResult.ok, true);
    assert.equal(fetchCount, 1);
  });

  it('waits for the minimum request interval before remote event downloads', async () => {
    const eventsJson = await readFile(eventsFixturePath, 'utf8');
    const isolatedDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-challenge-rate-'));
    const cachePath = path.join(isolatedDir, 'challenges.json');
    const rateLimitFile = path.join(isolatedDir, '.last-parkrun-request');

    try {
      let currentTime = 5_000;
      const waits = [];

      const first = await getChallengeData(challengeConfig, {
        cachePath,
        rateLimitFile,
        skipCache: true,
        now: () => currentTime,
        wait: async (ms) => {
          waits.push(ms);
          currentTime += ms;
        },
        fetchFn: async () => ({
          ok: true,
          status: 200,
          text: async () => eventsJson,
        }),
      });

      assert.equal(first.ok, true);

      const secondConfig = {
        dataSources: {
          ...challengeConfig.dataSources,
          challengeDefinitions: { url: 'local:data/sources/challenge-definitions.json' },
        },
      };

      const second = await getChallengeData(secondConfig, {
        cachePath: path.join(isolatedDir, 'challenges-2.json'),
        rateLimitFile,
        skipCache: true,
        now: () => currentTime,
        wait: async (ms) => {
          waits.push(ms);
          currentTime += ms;
        },
        fetchFn: async () => ({
          ok: true,
          status: 200,
          text: async () => eventsJson,
        }),
      });

      assert.equal(second.ok, true);
      assert.equal(waits.length, 1);
      assert.equal(waits[0], MIN_REQUEST_INTERVAL_MS);
    } finally {
      await rm(isolatedDir, { recursive: true, force: true });
    }
  });
});
