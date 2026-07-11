/**
 * Parse command-line arguments for ParkRunCalculator.
 *
 * Supported switches:
 *   /runner[:<id>]  — download runner data (uses config.local.json runnerId when omitted)
 *   /challenges      — download challenge definitions only
 *   /plan[:<id>]    — generate an optimal challenge plan for the runner
 */

const USAGE = `Usage: ParkRunCalculator.exe /runner[:<id>]
       ParkRunCalculator.exe /challenges
       ParkRunCalculator.exe /plan[:<id>]

When <id> is omitted, runnerId from data/config.local.json is used.`;

const RUNNER_PATTERN = /^\/runner(?::(.*))?$/i;
const PLAN_PATTERN = /^\/plan(?::(.*))?$/i;
const CHALLENGES_PATTERN = /^\/challenges$/i;

/**
 * @typedef {{ mode: 'runner', runnerId: string | null } | { mode: 'challenges' } | { mode: 'plan', runnerId: string | null }} ParsedArgs
 * @typedef {{ ok: true, value: ParsedArgs } | { ok: false, error: string }} ParseResult
 */

/**
 * @param {string | undefined} id
 * @param {'runner' | 'plan'} mode
 * @returns {ParseResult}
 */
function parseRunnerIdSwitch(id, mode) {
  if (id === undefined) {
    return { ok: true, value: { mode, runnerId: null } };
  }

  const runnerId = id.trim();
  if (!runnerId) {
    return { ok: false, error: 'Runner ID must not be empty.' };
  }

  return { ok: true, value: { mode, runnerId } };
}

/**
 * @param {string[]} argv
 * @returns {ParseResult}
 */
export function parseArgs(argv) {
  if (!argv || argv.length === 0) {
    return { ok: false, error: 'No arguments provided.' };
  }

  if (argv.length > 1) {
    return { ok: false, error: 'Only one switch may be provided.' };
  }

  const arg = argv[0];

  const runnerMatch = arg.match(RUNNER_PATTERN);
  if (runnerMatch) {
    return parseRunnerIdSwitch(runnerMatch[1], 'runner');
  }

  const planMatch = arg.match(PLAN_PATTERN);
  if (planMatch) {
    return parseRunnerIdSwitch(planMatch[1], 'plan');
  }

  if (CHALLENGES_PATTERN.test(arg)) {
    return { ok: true, value: { mode: 'challenges' } };
  }

  return { ok: false, error: `Unrecognised argument: ${arg}` };
}

export function getUsageMessage() {
  return USAGE;
}
