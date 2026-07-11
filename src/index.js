import { parseArgs, getUsageMessage } from './lib/args.js';
import { loadConfig, resolveRunnerId } from './lib/config.js';
import { getChallengeData } from './lib/challenges.js';
import { generatePlan } from './lib/planner.js';
import { getRunnerData } from './lib/runner.js';

async function main() {
  const parseResult = parseArgs(process.argv.slice(2));

  if (!parseResult.ok) {
    console.error(parseResult.error);
    console.error(getUsageMessage());
    process.exit(1);
  }

  const configResult = await loadConfig();

  if (!configResult.ok) {
    console.error(configResult.error);
    process.exit(1);
  }

  const args = parseResult.value;
  const config = configResult.value;

  if (args.mode === 'plan') {
    const runnerIdResult = resolveRunnerId(args, config);
    if (!runnerIdResult.ok) {
      console.error(runnerIdResult.error);
      console.error(getUsageMessage());
      process.exit(1);
    }

    const planResult = await generatePlan(runnerIdResult.runnerId, config);

    if (!planResult.ok) {
      console.error(planResult.error);
      process.exit(1);
    }

    console.log(JSON.stringify(planResult.value, null, 2));
    return;
  }

  if (args.mode === 'runner') {
    const runnerIdResult = resolveRunnerId(args, config);
    if (!runnerIdResult.ok) {
      console.error(runnerIdResult.error);
      console.error(getUsageMessage());
      process.exit(1);
    }

    const runnerResult = await getRunnerData(runnerIdResult.runnerId, config);

    if (!runnerResult.ok) {
      console.error(runnerResult.error);
      process.exit(1);
    }

    console.log(JSON.stringify(runnerResult.value, null, 2));
    return;
  }

  const challengeResult = await getChallengeData(config);

  if (!challengeResult.ok) {
    console.error(challengeResult.error);
    process.exit(1);
  }

  console.log(JSON.stringify(challengeResult.value, null, 2));
}
main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
