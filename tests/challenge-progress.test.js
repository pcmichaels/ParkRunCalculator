import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateChallengeProgress,
  evaluateAllChallenges,
  findOverlapCandidates,
  parseFinishSecond,
} from '../src/lib/challenge-progress.js';
import { parseEventMetadata } from '../src/lib/event-parser.js';
import { haversineKm } from '../src/lib/event-match.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('parseFinishSecond', () => {
  it('extracts the seconds component from a finish time', () => {
    assert.equal(parseFinishSecond('25:01'), 1);
    assert.equal(parseFinishSecond('30:59'), 59);
  });
});

describe('evaluateChallengeProgress', () => {
  it('evaluates distinct-events progress', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const rawEvents = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'events-mini.json'), 'utf8'));
    const parsedEvents = parseEventMetadata(rawEvents);
    assert.equal(parsedEvents.ok, true);
    if (!parsedEvents.ok) {
      return;
    }

    const progress = evaluateChallengeProgress(
      {
        id: 'tourist',
        name: 'parkrun Tourism',
        type: 'distinct-events',
        stages: [{ id: 'tourist', name: 'parkrun Tourist', target: 20 }],
      },
      runner,
      parsedEvents.value.events,
    );

    assert.equal(progress.status, 'in-progress');
    assert.equal(progress.completed.distinctEvents, 3);
    assert.deepEqual(progress.completed.visitedEvents.sort(), ['Banstead Woods', 'Bushy Park', 'Wimbledon Common']);
  });

  it('evaluates start-letters progress for Alphabeteer', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const rawEvents = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'events-mini.json'), 'utf8'));
    const parsedEvents = parseEventMetadata(rawEvents);
    assert.equal(parsedEvents.ok, true);
    if (!parsedEvents.ok) {
      return;
    }

    const progress = evaluateChallengeProgress(
      {
        id: 'alphabeteer',
        name: 'Alphabeteer',
        type: 'start-letters',
        letters: 'abcdefghijklmnopqrstuvwyz',
      },
      runner,
      parsedEvents.value.events,
    );

    assert.equal(progress.status, 'in-progress');
    assert.ok(progress.completed.letters.includes('b'));
    assert.ok(progress.completed.letters.includes('w'));
    assert.ok(progress.remaining.letters.includes('a'));
  });

  it('detects groundhog day completion', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const rawEvents = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'events-mini.json'), 'utf8'));
    const parsedEvents = parseEventMetadata(rawEvents);
    assert.equal(parsedEvents.ok, true);
    if (!parsedEvents.ok) {
      return;
    }

    const progress = evaluateChallengeProgress(
      { id: 'groundhog-day', name: 'Groundhog Day', type: 'groundhog-day' },
      runner,
      parsedEvents.value.events,
    );

    assert.equal(progress.status, 'complete');
    assert.equal(progress.completed.matches[0].event, 'Banstead Woods');
  });

  it('evaluates stopwatch bingo progress', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const progress = evaluateChallengeProgress(
      { id: 'stopwatch-bingo', name: 'Stopwatch Bingo', type: 'stopwatch-bingo' },
      runner,
      [],
    );

    assert.equal(progress.status, 'in-progress');
    assert.ok(progress.completed.seconds.includes(1));
    assert.ok(progress.completed.seconds.includes(0));
    assert.ok(progress.remaining.seconds.includes(2));
  });
});

describe('findOverlapCandidates', () => {
  it('finds events that help multiple challenges', async () => {
    const runner = JSON.parse(await readFile(path.join(__dirname, 'fixtures', 'runner-mini.json'), 'utf8'));
    const events = [
      { shortName: 'Banstead Woods', eventname: 'banstead', longName: 'Banstead Woods parkrun', location: null, latitude: 51.3, longitude: -0.18 },
      { shortName: 'Ashford', eventname: 'ashford', longName: 'Ashford parkrun', location: null, latitude: 51.1, longitude: 0.8 },
      { shortName: 'Amsterdamse Bos', eventname: 'amsterdamsebos', longName: 'Amsterdamse Bos parkrun', location: null, latitude: 52.3, longitude: 4.8 },
    ];

    const challengeData = {
      challengeDefinitions: {
        challenges: [
          {
            id: 'tourist',
            name: 'parkrun Tourism',
            type: 'distinct-events',
            stages: [{ id: 'tourist', name: 'parkrun Tourist', target: 20 }],
          },
          {
            id: 'alphabeteer',
            name: 'Alphabeteer',
            type: 'start-letters',
            letters: 'abcdefghijklmnopqrstuvwyz',
          },
        ],
      },
      events,
    };

    const progress = evaluateAllChallenges(runner, challengeData);
    const overlap = findOverlapCandidates(progress, events, runner);

    const ashfordOverlap = overlap.find((entry) => entry.event === 'Ashford');
    assert.ok(ashfordOverlap);
    assert.ok(ashfordOverlap.challenges.includes('alphabeteer'));
    assert.ok(ashfordOverlap.challenges.includes('tourist'));
  });
});

describe('haversineKm', () => {
  it('returns zero distance for identical coordinates', () => {
    assert.equal(haversineKm(51.410992, -0.335791, 51.410992, -0.335791), 0);
  });
});
