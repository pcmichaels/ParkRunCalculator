import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseEventMetadata } from '../src/lib/event-parser.js';
import { generatePlan } from '../src/lib/planner.js';
import { writeRunnerCache } from '../src/lib/runner.js';
import { writeChallengesCache } from '../src/lib/challenges.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const config = {
  dataSources: {
    runnerResults: { url: 'https://www.parkrun.org.uk/parkrunner/{runnerId}/all/' },
    challengeDefinitions: { url: 'local:data/sources/challenge-definitions.json' },
    eventMetadata: { url: 'https://images.parkrun.com/events.json' },
  },
  llm: {
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2',
  },
};

describe('generatePlan', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-plan-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('combines progress evaluation with a local LLM plan', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const rawEvents = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'events-mini.json'), 'utf8'));
    const parsedEvents = parseEventMetadata(rawEvents);
    assert.equal(parsedEvents.ok, true);
    if (!parsedEvents.ok) {
      return;
    }

    const challengeDefinitions = JSON.parse(
      await readFile(path.join(__dirname, '..', 'data', 'sources', 'challenge-definitions.json'), 'utf8'),
    );

    const runnerCacheDir = path.join(tempDir, 'runners');
    const challengeCachePath = path.join(tempDir, 'challenges', 'challenges.json');
    await mkdir(path.dirname(challengeCachePath), { recursive: true });

    await writeRunnerCache('100', runner, runnerCacheDir);
    await writeChallengesCache(
      {
        challengeDefinitions,
        events: parsedEvents.value.events,
        countries: parsedEvents.value.countries,
        downloadedAt: '2026-01-01T00:00:00.000Z',
        sources: {
          challengeDefinitions: 'local:test',
          eventMetadata: 'local:test',
        },
      },
      challengeCachePath,
    );

    const fetchFn = async (url) => {
      if (String(url).endsWith('/api/chat')) {
        return {
          ok: true,
          async json() {
            return {
              message: {
                content: JSON.stringify({
                  recommendedVisits: [
                    {
                      order: 1,
                      event: 'Banstead Woods',
                      challengesAdvanced: ['alphabeteer', 'tourist'],
                      reason: 'New event starting with B and adds a tourist location.',
                    },
                  ],
                  perChallenge: [
                    {
                      challengeId: 'alphabeteer',
                      recommendedPlan: 'Prioritise events starting with missing letters.',
                    },
                  ],
                  overlapSummary: 'Banstead Woods advances tourism and Alphabeteer together.',
                }),
              },
            };
          },
        };
      }

      throw new Error(`Unexpected fetch: ${url}`);
    };

    const result = await generatePlan('100', config, {
      fetchFn,
      runnerCacheDir,
      challengeCachePath,
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.runnerId, '100');
      assert.ok(Array.isArray(result.value.progress));
      assert.ok(result.value.progress.length > 0);
      assert.equal(result.value.recommendedVisits.length, 1);
      assert.match(result.value.overlapSummary, /Banstead Woods/i);
      assert.ok(result.value.perChallenge.some((entry) => entry.challengeId === 'alphabeteer'));
    }
  });
});
