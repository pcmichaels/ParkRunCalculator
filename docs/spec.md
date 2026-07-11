# Project specification — ParkRunCalculator

## Purpose

Calculate the most efficient method of working through parkrun challenges
(for example: Alphabet Challenge, Compass Club, Stopwatch Bingo, and similar
community challenges). Given a runner's parkrun history and the definitions of
the challenges, the application recommends the optimal sequence of parkrun
events to attend in order to complete each challenge.

## Requirements

1. Download parkrun data for a runner
   - Input: a parkrun runner ID (athlete number)
   - Retrieve the runner's full results history (events attended, dates,
     finish times, positions)
   - Persist the downloaded data locally (under `data/`) so repeat runs do
     not re-download unnecessarily
2. Download challenge data
   - Retrieve the definitions of the parkrun challenges to be optimised
     (which events/criteria satisfy each challenge)
   - Retrieve supporting event data needed to evaluate challenges (event
     names, locations)
   - Persist the downloaded data locally alongside the runner data
3. Calculate the optimal completion plan using a local LLM
   - Use a locally hosted LLM (no cloud AI services) to analyse the runner's
     history against each challenge's remaining requirements
   - Output, per challenge, the most efficient way to complete it (for
     example: which events to visit and in what order, taking into account
     overlap between challenges so one visit can progress several challenges
     at once)
4. Console application interface
   - The application is a console executable: `ParkRunCalculator.exe`
   - `/runner:<id>` switch: downloads the data for the given runner ID and
     returns a JSON document containing the data about the runner
     - Example: `ParkRunCalculator.exe /runner:12345`
     - Output: JSON written to standard output (runner details and results
       history)
   - `/challenges` switch: downloads only the challenge data, without
     requiring a runner ID
     - Example: `ParkRunCalculator.exe /challenges`
   - `/plan:<id>` switch: loads runner and challenge data, evaluates progress,
     and uses a local LLM to recommend an efficient completion plan
     - Example: `ParkRunCalculator.exe /plan:12345`
     - Output: JSON with per-challenge progress, overlap opportunities, and
       recommended visits
   - Invalid or missing arguments produce a usage message and a non-zero
     exit code
5. Build-and-run script
   - A PowerShell script at `utils/run.ps1` builds and runs the code in its
     entirety
   - The script installs dependencies if needed, builds the application,
     and runs it, passing any supplied arguments through to the console
     application (e.g. `utils/run.ps1 /runner:12345`)
   - The script is idempotent (safe to re-run) and restores the original
     working directory on exit
6. Data source configuration
   - A JSON configuration file lives in the `data/` directory
   - The file holds the URLs used to retrieve the various pieces of data
     (for example: runner results, challenge definitions, event metadata)
   - The application reads this file at runtime; download logic must not
     hard-code source URLs
   - URL values may include placeholders (for example `{runnerId}`) that the
     application substitutes before making a request
   - If the configuration file is missing or invalid, the application reports
     a clear error and exits with a non-zero exit code
7. Local configuration overlay
   - A local JSON configuration file lives in the `data/` directory:
     `config.local.json`
   - This file is not source controlled (gitignored); each user maintains
     their own copy locally
   - It holds user-specific settings, including the runner's parkrun ID
     (`runnerId`)
   - At runtime the application loads `config.json` first, then merges
     `config.local.json` on top when present; any value in the local file
     overrides the corresponding value in `config.json` (deep merge for
     nested objects)
   - A missing `config.local.json` is not an error; the application uses
     `config.json` only
   - An invalid `config.local.json` reports a clear error and exits with a
     non-zero exit code

## Technology Stack

- The application is written in Node.js
- Source code and npm artifacts (`package.json`, lockfile, package trees)
  live under `src/`
- The console application is packaged as `ParkRunCalculator.exe` (a
  self-contained Windows executable built from the Node.js code); during
  development it can be run via Node.js or `utils/run.ps1` with the same
  command-line switches

## Constraints

- The LLM must run locally; runner data must not be sent to external AI
  services
- Downloads must be polite to the parkrun website (respect rate limits and
  terms of use)
- Downloaded data is cached locally and refreshed on demand

## Architecture

High-level components:

- Configuration: reads `data/config.json`, then merges `data/config.local.json`
  when present (local values override shared config)
- Data acquisition layer: downloads and caches runner results and
  challenge/event data using those URLs
- Challenge engine: evaluates current progress against each challenge
- LLM integration: sends progress and challenge context to a local Ollama
  instance and interprets its recommendations (see `docs/llm-integration.md`)
- Presentation layer: reports the recommended plan per challenge

### Runner data acquisition (implemented — Phase 3)

- **Source URL:** `https://www.parkrun.org.uk/parkrunner/{runnerId}/all/`
  (configured in `data/config.json`; `{runnerId}` is substituted at runtime)
- **Method:** single HTTP GET per runner per cache refresh; parse the public
  HTML results page (third `table#results` holds the full run history)
- **Rate limiting:** minimum 10 seconds between parkrun HTTP requests; cache
  parsed JSON under `data/` to avoid repeat downloads
- **Compliance:** personal, non-commercial use; one runner per invocation;
  see `docs/runner-data-source.md` for the full decision record

### Challenge data acquisition (implemented — Phase 4)

- **Challenge definitions:** `local:data/sources/challenge-definitions.json`
  (15 running challenges derived from Running Challenges; see
  `docs/challenge-data-source.md`)
- **Event metadata:** `https://images.parkrun.com/events.json` (official
  parkrun GeoJSON catalogue)
- **Method:** load definitions (local or HTTP), fetch and normalise events,
  combine into one JSON document; cache at `data/challenges/challenges.json`
- **Rate limiting:** remote parkrun requests share the same 10-second minimum
  interval as runner downloads

### Local LLM optimisation (implemented — Phase 6)

- **Runtime:** Ollama (`http://127.0.0.1:11434` by default)
- **Switch:** `/plan:<runnerId>`
- **Method:** deterministic progress evaluation for all 15 challenge types,
  candidate-event and overlap detection in application code, then Ollama
  `/api/chat` with JSON output for visit ordering and narrative
- **Configuration:** optional `llm` section in `data/config.json`
- See `docs/llm-integration.md` for setup and failure modes

### Local configuration overlay (implemented — Phase 7)

- **File:** `data/config.local.json` (gitignored; copy from
  `data/config.local.json.example`)
- **Method:** deep-merge over `data/config.json` at runtime; local values
  override shared settings (`runnerId`, partial `dataSources`, partial `llm`)
- **Default runner ID:** `/runner` and `/plan` without an explicit ID use
  `runnerId` from the merged config
- **Schema:** `data/config.local.schema.json`
