import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  validateConfig,
  validateLocalOverlay,
  deepMerge,
  loadConfig,
  resolveRunnerId,
  normalizeRunnerId,
} from '../src/lib/config.js';

const validConfig = {
  dataSources: {
    runnerResults: {
      url: 'https://api.parkrun.com/v1/athletes/{runnerId}/results',
    },
    challengeDefinitions: {
      url: 'https://example.com/parkrun/challenges.json',
    },
    eventMetadata: {
      url: 'https://example.com/parkrun/events.json',
    },
  },
};

describe('validateConfig', () => {
  it('accepts a valid configuration', () => {
    const result = validateConfig(validConfig);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(
        result.value.dataSources.runnerResults.url,
        validConfig.dataSources.runnerResults.url,
      );
    }
  });

  it('trims URL whitespace', () => {
    const result = validateConfig({
      dataSources: {
        runnerResults: { url: '  https://example.com/runner  ' },
        challengeDefinitions: { url: 'https://example.com/challenges' },
        eventMetadata: { url: 'https://example.com/events' },
      },
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.dataSources.runnerResults.url, 'https://example.com/runner');
    }
  });

  it('rejects non-object configuration', () => {
    const result = validateConfig('not an object');
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /json object/i);
    }
  });

  it('rejects missing dataSources', () => {
    const result = validateConfig({});
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /dataSources/i);
    }
  });

  it('rejects missing runnerResults data source', () => {
    const result = validateConfig({
      dataSources: {
        challengeDefinitions: { url: 'https://example.com/challenges' },
        eventMetadata: { url: 'https://example.com/events' },
      },
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /runnerResults/i);
    }
  });

  it('rejects empty URL', () => {
    const result = validateConfig({
      dataSources: {
        runnerResults: { url: '   ' },
        challengeDefinitions: { url: 'https://example.com/challenges' },
        eventMetadata: { url: 'https://example.com/events' },
      },
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /runnerResults/i);
    }
  });

  it('accepts local data source URLs', () => {
    const result = validateConfig({
      dataSources: {
        runnerResults: { url: 'https://example.com/runner/{runnerId}' },
        challengeDefinitions: { url: 'local:data/sources/challenge-definitions.json' },
        eventMetadata: { url: 'https://images.parkrun.com/events.json' },
      },
    });
    assert.equal(result.ok, true);
  });

  it('rejects invalid URL', () => {
    const result = validateConfig({
      dataSources: {
        runnerResults: { url: 'not-a-url' },
        challengeDefinitions: { url: 'https://example.com/challenges' },
        eventMetadata: { url: 'https://example.com/events' },
      },
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /invalid URL/i);
    }
  });

  it('accepts optional runnerId', () => {
    const result = validateConfig({
      ...validConfig,
      runnerId: '6707',
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.runnerId, '6707');
    }
  });
});

describe('validateLocalOverlay', () => {
  it('accepts a runnerId overlay', () => {
    const result = validateLocalOverlay({ runnerId: '6707' });
    assert.equal(result.ok, true);
  });

  it('rejects an empty runnerId', () => {
    const result = validateLocalOverlay({ runnerId: '   ' });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /runnerId/i);
    }
  });
});

describe('deepMerge', () => {
  it('merges nested objects without replacing sibling keys', () => {
    const merged = deepMerge(
      {
        dataSources: {
          runnerResults: { url: 'https://example.com/runner' },
          eventMetadata: { url: 'https://example.com/events' },
        },
        llm: { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2' },
      },
      {
        runnerId: '6707',
        llm: { model: 'mistral' },
      },
    );

    assert.equal(/** @type {any} */ (merged).runnerId, '6707');
    assert.equal(/** @type {any} */ (merged).llm.model, 'mistral');
    assert.equal(/** @type {any} */ (merged).llm.baseUrl, 'http://127.0.0.1:11434');
    assert.equal(/** @type {any} */ (merged).dataSources.eventMetadata.url, 'https://example.com/events');
  });
});

describe('normalizeRunnerId', () => {
  it('strips a leading A from barcode-style IDs', () => {
    const result = normalizeRunnerId('A9385925');
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.runnerId, '9385925');
    }
  });

  it('accepts numeric IDs unchanged', () => {
    const result = normalizeRunnerId('9385925');
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.runnerId, '9385925');
    }
  });

  it('strips a leading A case-insensitively', () => {
    const result = normalizeRunnerId('a6707');
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.runnerId, '6707');
    }
  });

  it('rejects non-numeric IDs after normalisation', () => {
    const result = normalizeRunnerId('ABC123');
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /invalid runner id/i);
    }
  });
});

describe('resolveRunnerId', () => {
  it('prefers an explicit command-line runner ID', () => {
    const result = resolveRunnerId({ mode: 'runner', runnerId: 'A111' }, { dataSources: validConfig.dataSources, runnerId: '222' });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.runnerId, '111');
    }
  });

  it('falls back to config runnerId when omitted on the command line', () => {
    const result = resolveRunnerId({ mode: 'plan', runnerId: null }, { dataSources: validConfig.dataSources, runnerId: '222' });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.runnerId, '222');
    }
  });

  it('reports when no runner ID is available', () => {
    const result = resolveRunnerId({ mode: 'runner', runnerId: null }, { dataSources: validConfig.dataSources });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /config\.local\.json/i);
    }
  });
});

describe('loadConfig', () => {
  /** @type {string} */
  let tempDir;

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'parkrun-config-'));
  });

  after(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('loads a valid configuration file', async () => {
    const configPath = path.join(tempDir, 'valid-config.json');
    await writeFile(configPath, JSON.stringify(validConfig), 'utf8');

    const result = await loadConfig(configPath);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(
        result.value.dataSources.challengeDefinitions.url,
        validConfig.dataSources.challengeDefinitions.url,
      );
    }
  });

  it('reports missing configuration file', async () => {
    const configPath = path.join(tempDir, 'missing-config.json');
    const result = await loadConfig(configPath);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /not found/i);
    }
  });

  it('reports invalid JSON', async () => {
    const configPath = path.join(tempDir, 'invalid-json.json');
    await writeFile(configPath, '{ not json', 'utf8');

    const result = await loadConfig(configPath);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /not valid json/i);
    }
  });

  it('deep-merges config.local.json over the base config', async () => {
    const configPath = path.join(tempDir, 'config.json');
    const localConfigPath = path.join(tempDir, 'config.local.json');

    await writeFile(configPath, JSON.stringify({
      ...validConfig,
      llm: {
        provider: 'ollama',
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2',
      },
    }), 'utf8');

    await writeFile(localConfigPath, JSON.stringify({
      runnerId: '6707',
      llm: { model: 'mistral' },
    }), 'utf8');

    const result = await loadConfig(configPath, { localConfigPath });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.runnerId, '6707');
      assert.equal(result.value.llm?.model, 'mistral');
      assert.equal(result.value.llm?.baseUrl, 'http://127.0.0.1:11434');
    }
  });

  it('reports invalid local overlay JSON', async () => {
    const configPath = path.join(tempDir, 'config.json');
    const localConfigPath = path.join(tempDir, 'config.local.json');

    await writeFile(configPath, JSON.stringify(validConfig), 'utf8');
    await writeFile(localConfigPath, JSON.stringify({ runnerId: '' }), 'utf8');

    const result = await loadConfig(configPath, { localConfigPath });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /invalid local configuration/i);
    }
  });
});
