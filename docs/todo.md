# TODO

## Phase 1 — Specification

Objective: define the project scope before any implementation.
Dependencies: none. Effort: small.

- [x] 1.1.1 — Define project scope in `docs/spec.md` (challenge optimisation
      via runner data, challenge data, and a local LLM)
- [x] 1.1.2 — Define console application interface in `docs/spec.md`
      (`/runner:<id>` and `/challenges` switches)
- [x] 1.1.3 — Define technology stack (Node.js) and build-and-run script
      (`utils/run.ps1`) in `docs/spec.md`
- [x] 1.1.4 — Define JSON configuration file for data source URLs in
      `docs/spec.md`

## Phase 2 — Node.js console application scaffold

Objective: create the Node.js console application skeleton with argument
parsing, plus the PowerShell script that builds and runs it.
Dependencies: Phase 1. Effort: medium.

- [x] 2.1.1 — Scaffold the Node.js project under `src/` (`package.json`,
      lockfile, entry point)
- [x] 2.1.2 — Implement command-line argument parsing (`/runner:<id>`,
      `/challenges`; usage message and non-zero exit code on invalid or
      missing arguments)
- [x] 2.1.3 — Create `utils/run.ps1` that installs dependencies, builds the
      application, and runs it, passing arguments through; idempotent and
      restores the original working directory on exit
- [x] 2.1.4 — Add unit tests for argument parsing under `tests/`
- [x] 2.1.5 — Define the JSON configuration schema and add a default config
      file under `data/` with URLs for each data source (runner results,
      challenge definitions, event metadata)
- [x] 2.1.6 — Implement configuration loading and validation; fail with a
      clear error and non-zero exit code if the file is missing or invalid
- [x] 2.1.7 — Add unit tests for configuration loading under `tests/`

## Phase 3 — Runner data download

Objective: implement the `/runner:<id>` switch to download a runner's
parkrun results and output them as JSON.
Dependencies: Phase 2. Effort: medium.

- [x] 3.1.1 — Decide data source and download approach for runner results
      (respecting parkrun rate limits and terms of use); populate the runner
      URL in the `data/` config file
- [x] 3.1.2 — Implement runner data download by runner ID using the config
      URL (runner details and full results history)
- [x] 3.1.3 — Output the runner data as a JSON document to standard output
- [x] 3.1.4 — Cache downloaded runner data under `data/`
- [x] 3.1.5 — Add unit tests under `tests/`

## Phase 4 — Challenge data download

Objective: implement the `/challenges` switch to download challenge
definitions and supporting event data.
Dependencies: Phase 2. Effort: medium.

- [x] 4.1.1 — Identify challenges to support and their data sources; populate
      the challenge and event URLs in the `data/` config file
- [x] 4.1.2 — Implement challenge/event data download for the `/challenges`
      switch using the config URLs (no runner ID required)
- [x] 4.1.3 — Cache downloaded challenge data under `data/`
- [x] 4.1.4 — Add unit tests under `tests/`

## Phase 5 — Packaging

Objective: package the Node.js application as a self-contained Windows
executable.
Dependencies: Phases 2-4. Effort: small.

- [x] 5.1.1 — Choose a Node.js-to-executable packaging approach and build
      `ParkRunCalculator.exe`
- [x] 5.1.2 — Verify the executable supports the same switches as the
      development entry point

## Phase 6 — Local LLM optimisation

Objective: use a local LLM to calculate the optimal way of completing each
challenge.
Dependencies: Phases 3 and 4. Effort: large.

- [x] 6.1.1 — Choose local LLM runtime and integration approach (no cloud
      AI services; runner data stays local)
- [x] 6.1.2 — Implement challenge progress evaluation against runner history
- [x] 6.1.3 — Implement LLM prompt/response handling for plan generation
- [x] 6.1.4 — Present the recommended plan per challenge, exploiting overlap
      between challenges
- [x] 6.1.5 — Add unit tests under `tests/`

## Phase 7 — Local configuration overlay

Objective: support a gitignored `data/config.local.json` that stores the
user's parkrun runner ID and overrides any matching values in `config.json`.
Dependencies: Phase 2 (configuration loading). Effort: small.

- [x] 7.1.1 — Define `config.local.json` schema and add a tracked example
      file (e.g. `data/config.local.json.example`) documenting `runnerId`
      and other overridable settings
- [x] 7.1.2 — Add `data/config.local.json` to `.gitignore`
- [x] 7.1.3 — Implement deep-merge of `config.local.json` over `config.json`
      at runtime (local values override shared config)
- [x] 7.1.4 — Use `runnerId` from merged config as the default when a
      command requires a runner ID but none is supplied on the command line
- [x] 7.1.5 — Add unit tests for local config merge and override behaviour
      under `tests/`
