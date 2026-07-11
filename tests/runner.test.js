import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseRunnerHtml, parseUkDate } from '../src/lib/runner-parser.js';
import {
  buildRunnerUrl,
  getRunnerData,
  readRunnerCache,
  writeRunnerCache,
  fetchRunnerPage,
  MIN_REQUEST_INTERVAL_MS,
} from '../src/lib/runner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(__dirname, 'fixtures', 'parkrunner-6707.html');
const runnerConfig = {
  dataSources: {
    runnerResults: {
      url: 'https://www.parkrun.org.uk/parkrunner/{runnerId}/all/',
    },
    challengeDefinitions: { url: 'https://example.com/challenges.json' },
    eventMetadata: { url: 'https://example.com/events.json' },
  },
};

describe('parseUkDate', () => {
  it('converts DD/MM/YYYY to ISO format', () => {
    assert.equal(parseUkDate('04/07/2026'), '2026-07-04');
  });

  it('returns the original text when the format is unexpected', () => {
    assert.equal(parseUkDate('not-a-date'), 'not-a-date');
  });
});

describe('buildRunnerUrl', () => {
  it('substitutes the runner ID placeholder', () => {
    const url = buildRunnerUrl(
      'https://www.parkrun.org.uk/parkrunner/{runnerId}/all/',
      '6707',
    );
    assert.equal(url, 'https://www.parkrun.org.uk/parkrunner/6707/all/');
  });
});

describe('parseRunnerHtml', () => {
  it('parses runner details and results from a parkrunner page', async () => {
    const html = await readFile(fixturePath, 'utf8');
    const result = parseRunnerHtml(html, {
      runnerId: '6707',
      sourceUrl: 'https://www.parkrun.org.uk/parkrunner/6707/all/',
      downloadedAt: '2026-07-10T09:00:00.000Z',
    });

    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }

    assert.equal(result.value.runnerId, '6707');
    assert.equal(result.value.name, 'Kay TRINDER');
    assert.equal(result.value.totalRuns, 169);
    assert.equal(result.value.downloadedAt, '2026-07-10T09:00:00.000Z');
    assert.equal(result.value.sourceUrl, 'https://www.parkrun.org.uk/parkrunner/6707/all/');
    assert.equal(result.value.results.length, 169);

    const latest = result.value.results[0];
    assert.equal(latest.event, 'Woking');
    assert.equal(latest.date, '2026-07-04');
    assert.equal(latest.runNumber, 518);
    assert.equal(latest.position, 89);
    assert.equal(latest.time, '25:00');
    assert.equal(latest.ageGrade, '76.53%');
    assert.equal(latest.personalBest, false);

    const personalBestRun = result.value.results.find((run) => run.personalBest);
    assert.ok(personalBestRun);
    assert.equal(personalBestRun.event, 'Homewood');
    assert.equal(personalBestRun.date, '2019-07-20');
  });

  it('reports an error when the results table is missing', () => {
    const result = parseRunnerHtml('<html><body><h2>Test (A1)</h2></body></html>', {
      runnerId: '1',
      sourceUrl: 'https://example.com/1',
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /results table not found/i);
    }
  });
});

describe('runner cache', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-runner-cache-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('writes and reads cached runner data', async () => {
    const payload = {
      runnerId: '123',
      name: 'Test Runner',
      totalRuns: 1,
      results: [],
      downloadedAt: '2026-07-10T09:00:00.000Z',
      sourceUrl: 'https://example.com/123',
    };

    await writeRunnerCache('123', payload, tempDir);
    const cached = await readRunnerCache('123', tempDir);

    assert.ok(cached);
    assert.equal(cached.ok, true);
    if (cached.ok) {
      assert.deepEqual(cached.value, payload);
    }
  });

  it('returns null when no cache entry exists', async () => {
    const cached = await readRunnerCache('missing', tempDir);
    assert.equal(cached, null);
  });
});

describe('fetchRunnerPage', () => {
  it('returns HTML from a successful response', async () => {
    const result = await fetchRunnerPage('https://example.com/runner', async () => ({
      ok: true,
      status: 200,
      text: async () => '<html>runner</html>',
    }));

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.html, '<html>runner</html>');
    }
  });

  it('reports HTTP errors without retrying', async () => {
    const result = await fetchRunnerPage('https://example.com/runner', async () => ({
      ok: false,
      status: 403,
      text: async () => 'Forbidden',
    }));

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /HTTP 403/i);
    }
  });

  it('reports temporary unavailability for HTTP 429', async () => {
    const result = await fetchRunnerPage('https://example.com/runner', async () => ({
      ok: false,
      status: 429,
      text: async () => 'Too Many Requests',
    }));

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /temporarily unavailable/i);
    }
  });
});

describe('getRunnerData', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-runner-data-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('downloads, parses, and caches runner data', async () => {
    const html = await readFile(fixturePath, 'utf8');
    let fetchCount = 0;
    let currentTime = 1_000_000;

    const result = await getRunnerData('6707', runnerConfig, {
      cacheDir: tempDir,
      skipCache: true,
      now: () => currentTime,
      wait: async (ms) => {
        currentTime += ms;
      },
      fetchFn: async () => {
        fetchCount += 1;
        return {
          ok: true,
          status: 200,
          text: async () => html,
        };
      },
    });

    assert.equal(result.ok, true);
    assert.equal(fetchCount, 1);

    if (result.ok) {
      assert.equal(result.value.runnerId, '6707');
      assert.equal(result.value.results.length, 169);
    }

    const cached = await readRunnerCache('6707', tempDir);
    assert.ok(cached?.ok);
  });

  it('returns cached data without fetching again', async () => {
    const html = await readFile(fixturePath, 'utf8');
    let fetchCount = 0;

    await getRunnerData('6707', runnerConfig, {
      cacheDir: tempDir,
      skipCache: true,
      fetchFn: async () => {
        fetchCount += 1;
        return {
          ok: true,
          status: 200,
          text: async () => html,
        };
      },
    });

    const cachedResult = await getRunnerData('6707', runnerConfig, {
      cacheDir: tempDir,
      fetchFn: async () => {
        fetchCount += 1;
        throw new Error('fetch should not be called when cache exists');
      },
    });

    assert.equal(cachedResult.ok, true);
    assert.equal(fetchCount, 1);
  });

  it('waits for the minimum request interval before downloading', async () => {
    const html = await readFile(fixturePath, 'utf8');
    const isolatedDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-runner-rate-'));
    const rateLimitFile = path.join(isolatedDir, '.last-parkrun-request');

    try {
      let currentTime = 5_000;
      const waits = [];

      const first = await getRunnerData('8888', runnerConfig, {
        cacheDir: isolatedDir,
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
          text: async () => html,
        }),
      });

      assert.equal(first.ok, true);

      const second = await getRunnerData('9999', runnerConfig, {
        cacheDir: isolatedDir,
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
          text: async () => html,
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
