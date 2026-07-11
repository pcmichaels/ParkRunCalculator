import {
  findEventByRunnerName,
  findEventByShortName,
  getStartLetter,
  haversineKm,
  normaliseEventName,
} from './event-match.js';

/**
 * @param {string} time
 * @returns {number | null}
 */
export function parseFinishSecond(time) {
  const match = time.trim().match(/^\d+:(\d{2})$/);
  if (!match) {
    return null;
  }
  return Number.parseInt(match[1], 10);
}

/**
 * @param {object} result
 * @returns {{ event: object | null, shortName: string }}
 */
function resolveResultEvent(result, events) {
  const matched = findEventByRunnerName(result.event, events);
  return {
    event: matched,
    shortName: matched?.shortName ?? result.event,
  };
}

/**
 * @param {object[]} results
 * @param {object[]} events
 * @returns {Set<string>}
 */
function visitedShortNames(results, events) {
  const names = new Set();
  for (const result of results) {
    names.add(resolveResultEvent(result, events).shortName);
  }
  return names;
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateDistinctEvents(challenge, runner, events) {
  const visited = visitedShortNames(runner.results, events);
  const count = visited.size;
  const stages = Array.isArray(challenge.stages) ? challenge.stages : [];
  const achievedStages = stages.filter((stage) => count >= stage.target);
  const nextStage = stages.find((stage) => count < stage.target) ?? null;

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: nextStage ? 'in-progress' : 'complete',
    completed: {
      distinctEvents: count,
      visitedEvents: [...visited].sort(),
      achievedStages: achievedStages.map((stage) => stage.name),
    },
    remaining: nextStage
      ? {
          nextStage: nextStage.name,
          target: nextStage.target,
          eventsNeeded: nextStage.target - count,
        }
      : {},
    summary: nextStage
      ? `${count} distinct events visited; ${nextStage.target - count} more needed for ${nextStage.name}.`
      : `All ${stages.length > 0 ? stages[stages.length - 1].name : 'targets'} achieved with ${count} distinct events.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateStartLetters(challenge, runner, events) {
  const requiredLetters = (challenge.letters ?? '').toLowerCase().split('');
  const collected = {};

  for (const letter of requiredLetters) {
    collected[letter] = 0;
  }

  for (const result of runner.results) {
    const { shortName } = resolveResultEvent(result, events);
    const letter = getStartLetter(shortName);
    if (letter in collected) {
      collected[letter] += 1;
    }
  }

  const missing = [];
  const satisfied = [];

  for (const letter of requiredLetters) {
    if ((collected[letter] ?? 0) === 0) {
      missing.push(letter);
    } else {
      satisfied.push(letter);
    }
  }

  const isComplete = missing.length === 0;

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: isComplete ? 'complete' : 'in-progress',
    completed: {
      letters: satisfied,
      counts: collected,
    },
    remaining: isComplete ? {} : { letters: missing },
    summary: isComplete
      ? `All required start letters collected (${requiredLetters.join('')}).`
      : `Missing start letters: ${missing.join(', ')}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateSameEventCount(challenge, runner, events) {
  const counts = new Map();

  for (const result of runner.results) {
    const { shortName } = resolveResultEvent(result, events);
    counts.set(shortName, (counts.get(shortName) ?? 0) + 1);
  }

  let topEvent = null;
  let topCount = 0;

  for (const [eventName, count] of counts.entries()) {
    if (count > topCount) {
      topEvent = eventName;
      topCount = count;
    }
  }

  const stages = Array.isArray(challenge.stages) ? challenge.stages : [];
  const achievedStages = stages.filter((stage) => topCount >= stage.target);
  const nextStage = stages.find((stage) => topCount < stage.target) ?? null;

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: nextStage ? 'in-progress' : 'complete',
    completed: {
      topEvent,
      topCount,
      achievedStages: achievedStages.map((stage) => stage.name),
    },
    remaining: nextStage
      ? {
          nextStage: nextStage.name,
          target: nextStage.target,
          runsNeeded: nextStage.target - topCount,
          atEvent: topEvent,
        }
      : {},
    summary: nextStage
      ? `${topCount} runs at ${topEvent}; ${nextStage.target - topCount} more needed for ${nextStage.name}.`
      : `Achieved ${stages[stages.length - 1]?.name ?? 'target'} with ${topCount} runs at ${topEvent}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @returns {object}
 */
function evaluateStopwatchBingo(challenge, runner) {
  const collected = new Set();

  for (const result of runner.results) {
    const second = parseFinishSecond(result.time);
    if (second !== null && second >= 0 && second <= 59) {
      collected.add(second);
    }
  }

  const missing = [];
  for (let second = 0; second < 60; second += 1) {
    if (!collected.has(second)) {
      missing.push(second);
    }
  }

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: missing.length === 0 ? 'complete' : 'in-progress',
    completed: {
      seconds: [...collected].sort((a, b) => a - b),
      count: collected.size,
    },
    remaining: missing.length === 0 ? {} : { seconds: missing },
    summary:
      missing.length === 0
        ? 'All 60 finish-time seconds collected.'
        : `${collected.size}/60 seconds collected; ${missing.length} still needed.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateNameContainsWords(challenge, runner, events) {
  const words = (challenge.words ?? []).map((word) => word.toLowerCase());
  const found = new Map();

  for (const word of words) {
    found.set(word, null);
  }

  for (const result of runner.results) {
    const { event, shortName } = resolveResultEvent(result, events);
    const haystack = `${shortName} ${event?.longName ?? ''} ${event?.location ?? ''}`.toLowerCase();

    for (const word of words) {
      if (haystack.includes(word) && !found.get(word)) {
        found.set(word, shortName);
      }
    }
  }

  const missing = words.filter((word) => !found.get(word));

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: missing.length === 0 ? 'complete' : 'in-progress',
    completed: {
      words: Object.fromEntries([...found.entries()].filter(([, value]) => value)),
    },
    remaining: missing.length === 0 ? {} : { words: missing },
    summary:
      missing.length === 0
        ? 'All required words found in event names.'
        : `Still need events containing: ${missing.join(', ')}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateNamedEvents(challenge, runner, events) {
  const required = challenge.eventShortNames ?? [];
  const visited = visitedShortNames(runner.results, events);
  const completed = [];
  const missing = [];

  for (const name of required) {
    const matched = findEventByShortName(name, events);
    const displayName = matched?.shortName ?? name;
    if ([...visited].some((visitedName) => normaliseEventName(visitedName) === normaliseEventName(displayName))) {
      completed.push(displayName);
    } else {
      missing.push(displayName);
    }
  }

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: missing.length === 0 ? 'complete' : 'in-progress',
    completed: { events: completed },
    remaining: missing.length === 0 ? {} : { events: missing },
    summary:
      missing.length === 0
        ? 'All required named events visited.'
        : `Still need: ${missing.join(', ')}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @returns {object}
 */
function evaluateCalendarDates(challenge, runner) {
  const requiredDates = challenge.dates ?? [];
  const completedDates = [];

  for (const required of requiredDates) {
    const match = runner.results.find((result) => {
      const date = new Date(`${result.date}T00:00:00Z`);
      return date.getUTCMonth() + 1 === required.month && date.getUTCDate() === required.day;
    });

    if (match) {
      completedDates.push({ month: required.month, day: required.day, event: match.event, date: match.date });
    }
  }

  const missing = requiredDates.filter(
    (required) =>
      !completedDates.some(
        (completed) => completed.month === required.month && completed.day === required.day,
      ),
  );

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: missing.length === 0 ? 'complete' : 'in-progress',
    completed: { dates: completedDates },
    remaining: missing.length === 0 ? {} : { dates: missing },
    summary:
      missing.length === 0
        ? 'All required calendar dates completed.'
        : `Still need runs on: ${missing.map((date) => `${date.day}/${date.month}`).join(', ')}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @returns {object}
 */
function evaluateNydDouble(challenge, runner) {
  const byYear = new Map();

  for (const result of runner.results) {
    const date = new Date(`${result.date}T00:00:00Z`);
    if (date.getUTCMonth() + 1 === 1 && date.getUTCDate() === 1) {
      const year = date.getUTCFullYear();
      if (!byYear.has(year)) {
        byYear.set(year, []);
      }
      byYear.get(year).push(result);
    }
  }

  const completedYears = [...byYear.entries()]
    .filter(([, runs]) => runs.length >= 2)
    .map(([year, runs]) => ({ year, runs: runs.length }));

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: completedYears.length > 0 ? 'complete' : 'in-progress',
    completed: { years: completedYears },
    remaining: completedYears.length > 0 ? {} : { requirement: 'Two parkruns on the same New Year\'s Day' },
    summary:
      completedYears.length > 0
        ? `Completed in ${completedYears.map((entry) => entry.year).join(', ')}.`
        : 'Need two parkruns on the same New Year\'s Day.',
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateGroundhogDay(challenge, runner, events) {
  const byEvent = new Map();

  for (const result of runner.results) {
    const { shortName } = resolveResultEvent(result, events);
    if (!byEvent.has(shortName)) {
      byEvent.set(shortName, []);
    }
    byEvent.get(shortName).push(result);
  }

  const matches = [];

  for (const [eventName, runs] of byEvent.entries()) {
    const sorted = [...runs].sort((a, b) => a.date.localeCompare(b.date));
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].time === sorted[index - 1].time) {
        matches.push({
          event: eventName,
          dates: [sorted[index - 1].date, sorted[index].date],
          time: sorted[index].time,
        });
      }
    }
  }

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: matches.length > 0 ? 'complete' : 'in-progress',
    completed: { matches },
    remaining: matches.length > 0 ? {} : { requirement: 'Same finish time at the same event on consecutive parkruns' },
    summary:
      matches.length > 0
        ? `Achieved at ${matches[0].event} (${matches[0].time}).`
        : 'Need the same finish time at the same event on consecutive parkruns.',
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @returns {object}
 */
function evaluateCalendarMonths(challenge, runner) {
  const requiredMonths = challenge.months ?? [];
  const completedMonths = new Set();

  for (const result of runner.results) {
    const month = new Date(`${result.date}T00:00:00Z`).getUTCMonth() + 1;
    completedMonths.add(month);
  }

  const missing = requiredMonths.filter((month) => !completedMonths.has(month));

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: missing.length === 0 ? 'complete' : 'in-progress',
    completed: { months: [...completedMonths].sort((a, b) => a - b) },
    remaining: missing.length === 0 ? {} : { months: missing },
    summary:
      missing.length === 0
        ? 'Runs recorded in every month of the year.'
        : `Still need runs in months: ${missing.join(', ')}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @returns {object}
 */
function evaluateCalendarYearCount(challenge, runner) {
  const byYear = new Map();

  for (const result of runner.results) {
    const year = new Date(`${result.date}T00:00:00Z`).getUTCFullYear();
    byYear.set(year, (byYear.get(year) ?? 0) + 1);
  }

  let bestYear = null;
  let bestCount = 0;

  for (const [year, count] of byYear.entries()) {
    if (count > bestCount) {
      bestYear = year;
      bestCount = count;
    }
  }

  const stages = Array.isArray(challenge.stages) ? challenge.stages : [];
  const achievedStages = stages.filter((stage) => bestCount >= stage.target);
  const nextStage = stages.find((stage) => bestCount < stage.target) ?? null;

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: nextStage ? 'in-progress' : 'complete',
    completed: {
      bestYear,
      bestCount,
      achievedStages: achievedStages.map((stage) => stage.name),
    },
    remaining: nextStage
      ? {
          nextStage: nextStage.name,
          target: nextStage.target,
          runsNeeded: nextStage.target - bestCount,
          year: bestYear,
        }
      : {},
    summary: nextStage
      ? `Best year ${bestYear} has ${bestCount} runs; ${nextStage.target - bestCount} more needed for ${nextStage.name}.`
      : `Achieved ${stages[stages.length - 1]?.name ?? 'target'} with ${bestCount} runs in ${bestYear}.`,
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
function evaluateRadiusEvents(challenge, runner, events) {
  const coordinates = [];

  for (const result of runner.results) {
    const matched = findEventByRunnerName(result.event, events);
    if (matched?.latitude != null && matched?.longitude != null) {
      coordinates.push({ lat: matched.latitude, lon: matched.longitude });
    }
  }

  if (coordinates.length === 0) {
    return {
      challengeId: challenge.id,
      name: challenge.name,
      type: challenge.type,
      status: 'in-progress',
      completed: {},
      remaining: { requirement: 'Need geocoded run history to evaluate radius stages' },
      summary: 'Cannot evaluate radius stages without geocoded run locations.',
    };
  }

  const avgLat = coordinates.reduce((sum, point) => sum + point.lat, 0) / coordinates.length;
  const avgLon = coordinates.reduce((sum, point) => sum + point.lon, 0) / coordinates.length;
  const visited = visitedShortNames(runner.results, events);
  const stages = Array.isArray(challenge.stages) ? challenge.stages : [];
  const stageProgress = [];

  for (const stage of stages) {
    const withinRadius = events.filter((event) => {
      if (event.latitude == null || event.longitude == null) {
        return false;
      }
      return haversineKm(avgLat, avgLon, event.latitude, event.longitude) <= stage.radiusKm;
    });

    const visitedWithinRadius = withinRadius.filter((event) => visited.has(event.shortName));
    const missingWithinRadius = withinRadius
      .filter((event) => !visited.has(event.shortName))
      .map((event) => event.shortName);

    stageProgress.push({
      stage: stage.name,
      radiusKm: stage.radiusKm,
      totalEvents: withinRadius.length,
      visitedEvents: visitedWithinRadius.length,
      missingEvents: missingWithinRadius.slice(0, 20),
    });
  }

  const incompleteStage = stageProgress.find((stage) => stage.missingEvents.length > 0) ?? null;

  return {
    challengeId: challenge.id,
    name: challenge.name,
    type: challenge.type,
    status: incompleteStage ? 'in-progress' : 'complete',
    completed: {
      averageLocation: { latitude: avgLat, longitude: avgLon },
      stages: stageProgress,
    },
    remaining: incompleteStage
      ? {
          stage: incompleteStage.stage,
          missingEvents: incompleteStage.missingEvents,
        }
      : {},
    summary: incompleteStage
      ? `${incompleteStage.missingEvents.length}+ events still needed within ${incompleteStage.radiusKm}km for stage ${incompleteStage.stage}.`
      : 'All radius stages complete.',
  };
}

/**
 * @param {object} challenge
 * @param {object} runner
 * @param {object[]} events
 * @returns {object}
 */
export function evaluateChallengeProgress(challenge, runner, events) {
  switch (challenge.type) {
    case 'distinct-events':
      return evaluateDistinctEvents(challenge, runner, events);
    case 'start-letters':
      return evaluateStartLetters(challenge, runner, events);
    case 'same-event-count':
      return evaluateSameEventCount(challenge, runner, events);
    case 'stopwatch-bingo':
      return evaluateStopwatchBingo(challenge, runner);
    case 'name-contains-words':
      return evaluateNameContainsWords(challenge, runner, events);
    case 'named-events':
      return evaluateNamedEvents(challenge, runner, events);
    case 'calendar-dates':
      return evaluateCalendarDates(challenge, runner);
    case 'nyd-double':
      return evaluateNydDouble(challenge, runner);
    case 'groundhog-day':
      return evaluateGroundhogDay(challenge, runner, events);
    case 'calendar-months':
      return evaluateCalendarMonths(challenge, runner);
    case 'calendar-year-count':
      return evaluateCalendarYearCount(challenge, runner);
    case 'radius-events':
      return evaluateRadiusEvents(challenge, runner, events);
    default:
      return {
        challengeId: challenge.id,
        name: challenge.name,
        type: challenge.type,
        status: 'unsupported',
        completed: {},
        remaining: {},
        summary: `Challenge type "${challenge.type}" is not supported yet.`,
      };
  }
}

/**
 * @param {object} progress
 * @param {object[]} events
 * @param {Set<string>} visited
 * @returns {string[]}
 */
export function suggestCandidateEvents(progress, events, visited) {
  const limit = 30;

  switch (progress.type) {
    case 'distinct-events': {
      return events
        .filter((event) => !visited.has(event.shortName))
        .slice(0, limit)
        .map((event) => event.shortName);
    }
    case 'start-letters': {
      const missing = progress.remaining.letters ?? [];
      return events
        .filter((event) => missing.includes(getStartLetter(event.shortName)))
        .slice(0, limit)
        .map((event) => event.shortName);
    }
    case 'name-contains-words': {
      const missing = progress.remaining.words ?? [];
      return events
        .filter((event) => {
          const haystack = `${event.shortName} ${event.longName} ${event.location ?? ''}`.toLowerCase();
          return missing.some((word) => haystack.includes(word));
        })
        .slice(0, limit)
        .map((event) => event.shortName);
    }
    case 'named-events':
      return progress.remaining.events ?? [];
    case 'radius-events':
      return progress.remaining.missingEvents ?? [];
    default:
      return [];
  }
}

/**
 * @param {object} runner
 * @param {{ challengeDefinitions: { challenges: object[] } }} challengeData
 * @returns {object[]}
 */
export function evaluateAllChallenges(runner, challengeData) {
  const events = challengeData.events ?? [];
  const challenges = challengeData.challengeDefinitions?.challenges ?? [];
  return challenges.map((challenge) => evaluateChallengeProgress(challenge, runner, events));
}

/**
 * @param {object[]} progressList
 * @param {object[]} events
 * @param {object} runner
 * @returns {{ event: string, challenges: string[] }[]}
 */
export function findOverlapCandidates(progressList, events, runner) {
  const visited = visitedShortNames(runner.results, events);
  const eventToChallenges = new Map();

  for (const progress of progressList) {
    if (progress.status === 'complete' || progress.status === 'unsupported') {
      continue;
    }

    const candidates = suggestCandidateEvents(progress, events, visited);
    for (const eventName of candidates) {
      if (!eventToChallenges.has(eventName)) {
        eventToChallenges.set(eventName, new Set());
      }
      eventToChallenges.get(eventName).add(progress.challengeId);
    }
  }

  return [...eventToChallenges.entries()]
    .filter(([, challengeIds]) => challengeIds.size > 1)
    .map(([eventName, challengeIds]) => ({
      event: eventName,
      challenges: [...challengeIds],
    }))
    .sort((a, b) => b.challenges.length - a.challenges.length);
}
