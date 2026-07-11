/** @typedef {{ provider: 'ollama', baseUrl: string, model: string }} LlmConfig */

export const DEFAULT_LLM_CONFIG = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  model: 'llama3.2',
};

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: LlmConfig } | { ok: false, error: string }}
 */
export function validateLlmConfig(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, value: { ...DEFAULT_LLM_CONFIG } };
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'LLM configuration must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (raw);
  const provider = record.provider ?? DEFAULT_LLM_CONFIG.provider;

  if (provider !== 'ollama') {
    return { ok: false, error: `Unsupported LLM provider "${provider}". Only "ollama" is supported.` };
  }

  const baseUrl = typeof record.baseUrl === 'string' && record.baseUrl.trim().length > 0
    ? record.baseUrl.trim().replace(/\/+$/, '')
    : DEFAULT_LLM_CONFIG.baseUrl;

  const model = typeof record.model === 'string' && record.model.trim().length > 0
    ? record.model.trim()
    : DEFAULT_LLM_CONFIG.model;

  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `LLM baseUrl must use http or https: ${baseUrl}` };
    }
  } catch {
    return { ok: false, error: `LLM baseUrl is invalid: ${baseUrl}` };
  }

  return {
    ok: true,
    value: {
      provider: 'ollama',
      baseUrl,
      model,
    },
  };
}

/**
 * @param {object} input
 * @returns {string}
 */
export function buildPlanPrompt(input) {
  return [
    'You are a parkrun challenge planning assistant.',
    'Analyse the runner progress and recommend an efficient visit plan.',
    'Prefer events that advance multiple incomplete challenges at once.',
    'Respond with JSON only using this schema:',
    '{',
    '  "recommendedVisits": [',
    '    { "order": 1, "event": "Event Name", "challengesAdvanced": ["challenge-id"], "reason": "short reason" }',
    '  ],',
    '  "perChallenge": [',
    '    { "challengeId": "id", "recommendedPlan": "short actionable plan" }',
    '  ],',
    '  "overlapSummary": "one paragraph on shared opportunities"',
    '}',
    '',
    `Runner: ${input.runnerName} (${input.runnerId})`,
    `Incomplete challenges: ${input.incompleteCount}`,
    '',
    'Progress:',
    JSON.stringify(input.progress, null, 2),
    '',
    'Overlap opportunities (events helping multiple challenges):',
    JSON.stringify(input.overlapCandidates, null, 2),
    '',
    'Candidate events by challenge:',
    JSON.stringify(input.candidatesByChallenge, null, 2),
  ].join('\n');
}

/**
 * @param {string} content
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function parsePlanResponse(content) {
  const trimmed = content.trim();
  let parsed;

  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      return { ok: false, error: 'LLM response did not contain valid JSON.' };
    }

    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return { ok: false, error: 'LLM response did not contain valid JSON.' };
    }
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'LLM response must be a JSON object.' };
  }

  const record = /** @type {Record<string, unknown>} */ (parsed);

  if (!Array.isArray(record.recommendedVisits)) {
    return { ok: false, error: 'LLM response must include a "recommendedVisits" array.' };
  }

  if (!Array.isArray(record.perChallenge)) {
    return { ok: false, error: 'LLM response must include a "perChallenge" array.' };
  }

  return { ok: true, value: record };
}

/**
 * @param {LlmConfig} llmConfig
 * @param {string} prompt
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string }>}
 */
export async function requestPlanFromLlm(llmConfig, prompt, fetchFn = fetch) {
  const url = `${llmConfig.baseUrl}/api/chat`;

  let response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: llmConfig.model,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        stream: false,
        format: 'json',
      }),
    });
  } catch {
    return {
      ok: false,
      error: `Could not reach local LLM at ${llmConfig.baseUrl}. Is Ollama running?`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `Local LLM request failed: HTTP ${response.status} from ${url}`,
    };
  }

  let body;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: 'Local LLM returned an invalid response body.' };
  }

  const content = body?.message?.content;
  if (typeof content !== 'string' || content.trim().length === 0) {
    return { ok: false, error: 'Local LLM returned an empty response.' };
  }

  return parsePlanResponse(content);
}
