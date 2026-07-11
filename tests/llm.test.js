import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLlmConfig,
  buildPlanPrompt,
  parsePlanResponse,
  requestPlanFromLlm,
  DEFAULT_LLM_CONFIG,
} from '../src/lib/llm.js';

describe('validateLlmConfig', () => {
  it('returns defaults when llm config is omitted', () => {
    const result = validateLlmConfig(undefined);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.deepEqual(result.value, DEFAULT_LLM_CONFIG);
    }
  });

  it('accepts a valid ollama configuration', () => {
    const result = validateLlmConfig({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434/',
      model: 'llama3.2',
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.baseUrl, 'http://127.0.0.1:11434');
      assert.equal(result.value.model, 'llama3.2');
    }
  });

  it('rejects unsupported providers', () => {
    const result = validateLlmConfig({ provider: 'openai', model: 'gpt-4' });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /unsupported llm provider/i);
    }
  });
});

describe('buildPlanPrompt', () => {
  it('includes progress and overlap data', () => {
    const prompt = buildPlanPrompt({
      runnerId: '100',
      runnerName: 'Test Runner',
      incompleteCount: 2,
      progress: [{ challengeId: 'tourist', summary: 'Need more events' }],
      overlapCandidates: [{ event: 'Banstead Woods', challenges: ['tourist', 'alphabeteer'] }],
      candidatesByChallenge: { tourist: ['Banstead Woods'] },
    });

    assert.match(prompt, /Test Runner/);
    assert.match(prompt, /Banstead Woods/);
    assert.match(prompt, /recommendedVisits/);
  });
});

describe('parsePlanResponse', () => {
  it('parses valid JSON plan responses', () => {
    const result = parsePlanResponse(JSON.stringify({
      recommendedVisits: [{ order: 1, event: 'Banstead Woods', challengesAdvanced: ['tourist'], reason: 'New event' }],
      perChallenge: [{ challengeId: 'tourist', recommendedPlan: 'Visit new events' }],
      overlapSummary: 'Banstead helps two challenges.',
    }));

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.recommendedVisits.length, 1);
    }
  });

  it('extracts JSON embedded in surrounding text', () => {
    const result = parsePlanResponse('Here is the plan:\n{"recommendedVisits":[],"perChallenge":[],"overlapSummary":"ok"}\nDone.');
    assert.equal(result.ok, true);
  });

  it('rejects responses without required arrays', () => {
    const result = parsePlanResponse('{"overlapSummary":"missing arrays"}');
    assert.equal(result.ok, false);
  });
});

describe('requestPlanFromLlm', () => {
  it('calls the local Ollama chat API', async () => {
    let requestedUrl = '';
    const fetchFn = async (url, options) => {
      requestedUrl = String(url);
      assert.equal(options.method, 'POST');
      return {
        ok: true,
        async json() {
          return {
            message: {
              content: JSON.stringify({
                recommendedVisits: [],
                perChallenge: [],
                overlapSummary: 'No incomplete challenges.',
              }),
            },
          };
        },
      };
    };

    const result = await requestPlanFromLlm(DEFAULT_LLM_CONFIG, 'prompt', fetchFn);
    assert.equal(result.ok, true);
    assert.match(requestedUrl, /\/api\/chat$/);
  });

  it('reports connection failures clearly', async () => {
    const fetchFn = async () => {
      throw new Error('connection refused');
    };

    const result = await requestPlanFromLlm(DEFAULT_LLM_CONFIG, 'prompt', fetchFn);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /could not reach local llm/i);
    }
  });
});
