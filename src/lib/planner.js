import { getChallengeData } from './challenges.js';
import {
  evaluateAllChallenges,
  findOverlapCandidates,
  suggestCandidateEvents,
} from './challenge-progress.js';
import { validateLlmConfig, buildPlanPrompt, requestPlanFromLlm } from './llm.js';
import { getRunnerData } from './runner.js';
import { normaliseEventName } from './event-match.js';

/**
 * @param {object[]} results
 * @param {object[]} events
 * @returns {Set<string>}
 */
function visitedShortNames(results, events) {
  const names = new Set();
  for (const result of results) {
    const target = normaliseEventName(result.event);
    const matched = events.find(
      (event) =>
        normaliseEventName(event.shortName) === target
        || normaliseEventName(event.eventname) === target
        || normaliseEventName(event.longName) === target,
    );
    names.add(matched?.shortName ?? result.event);
  }
  return names;
}

/**
 * @param {object[]} progressList
 * @param {object[]} events
 * @param {object} runner
 * @returns {Record<string, string[]>}
 */
function buildCandidatesByChallenge(progressList, events, runner) {
  const visited = visitedShortNames(runner.results, events);
  /** @type {Record<string, string[]>} */
  const candidates = {};

  for (const progress of progressList) {
    if (progress.status === 'complete' || progress.status === 'unsupported') {
      continue;
    }
    candidates[progress.challengeId] = suggestCandidateEvents(progress, events, visited);
  }

  return candidates;
}

/**
 * @typedef {{
 *   fetchFn?: typeof fetch,
 *   skipRunnerCache?: boolean,
 *   skipChallengeCache?: boolean,
 *   runnerCacheDir?: string,
 *   challengeCachePath?: string,
 *   llmConfig?: object
 * }} PlanDeps
 */

/**
 * @param {string} runnerId
 * @param {object} config
 * @param {PlanDeps} [deps]
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string }>}
 */
export async function generatePlan(runnerId, config, deps = {}) {
  const fetchFn = deps.fetchFn ?? fetch;
  const llmResult = validateLlmConfig(config.llm ?? deps.llmConfig);

  if (!llmResult.ok) {
    return llmResult;
  }

  const runnerResult = await getRunnerData(runnerId, config, {
    fetchFn,
    skipCache: deps.skipRunnerCache ?? false,
    cacheDir: deps.runnerCacheDir,
  });

  if (!runnerResult.ok) {
    return runnerResult;
  }

  const challengeResult = await getChallengeData(config, {
    fetchFn,
    skipCache: deps.skipChallengeCache ?? false,
    cachePath: deps.challengeCachePath,
  });

  if (!challengeResult.ok) {
    return challengeResult;
  }

  const progress = evaluateAllChallenges(runnerResult.value, challengeResult.value);
  const incomplete = progress.filter((entry) => entry.status === 'in-progress');
  const overlapCandidates = findOverlapCandidates(
    progress,
    challengeResult.value.events ?? [],
    runnerResult.value,
  );
  const candidatesByChallenge = buildCandidatesByChallenge(
    progress,
    challengeResult.value.events ?? [],
    runnerResult.value,
  );

  const prompt = buildPlanPrompt({
    runnerId,
    runnerName: runnerResult.value.name ?? runnerId,
    incompleteCount: incomplete.length,
    progress: incomplete,
    overlapCandidates,
    candidatesByChallenge,
  });

  const llmPlan = await requestPlanFromLlm(llmResult.value, prompt, fetchFn);
  if (!llmPlan.ok) {
    return llmPlan;
  }

  const value = {
    runnerId,
    runnerName: runnerResult.value.name ?? runnerId,
    generatedAt: new Date().toISOString(),
    llm: {
      provider: llmResult.value.provider,
      model: llmResult.value.model,
    },
    progress,
    overlapOpportunities: overlapCandidates,
    recommendedVisits: llmPlan.value.recommendedVisits,
    perChallenge: progress.map((entry) => {
      const llmEntry = llmPlan.value.perChallenge.find(
        (item) => item.challengeId === entry.challengeId,
      );

      return {
        challengeId: entry.challengeId,
        name: entry.name,
        status: entry.status,
        summary: entry.summary,
        completed: entry.completed,
        remaining: entry.remaining,
        recommendedPlan: llmEntry?.recommendedPlan ?? null,
      };
    }),
    overlapSummary: typeof llmPlan.value.overlapSummary === 'string'
      ? llmPlan.value.overlapSummary
      : null,
  };

  return { ok: true, value };
}

export { validateLlmConfig };
