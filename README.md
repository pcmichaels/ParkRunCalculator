# ParkRunCalculator

## Overview

Calculates the most efficient method of working through parkrun challenges.
Given a parkrun runner ID, the application downloads the runner's results
history and the definitions of the parkrun challenges, then uses a local LLM
to work out the optimal way of completing each challenge (see
`docs/spec.md` for the full specification).

## Technology Stack

- Node.js 18+ (source and npm artifacts under `src/`)
- Local LLM via [Ollama](https://ollama.com/) (no cloud AI services)
- Packaged as a self-contained Windows console executable
  (`ParkRunCalculator.exe`) using [@yao-pkg/pkg](https://github.com/yao-pkg/pkg)
- PowerShell build-and-run scripts (`utils/build.ps1`, `utils/run.ps1`)

## Setup

### Local configuration

Copy the example local config and set your parkrun athlete ID:

```powershell
copy data\config.local.json.example data\config.local.json
```

Edit `data/config.local.json` with your `runnerId`. This file is gitignored and
can also override shared settings from `data/config.json` (for example LLM model).

### Development

1. Install [Node.js](https://nodejs.org/) 18 or later
2. Run `utils/run.ps1` to install dependencies and run the application
   (arguments are passed through, e.g. `utils/run.ps1 /runner:12345`)

### Plan generation (Phase 6)

1. Install and run [Ollama](https://ollama.com/) locally
2. Pull a model matching `data/config.json` (default `llama3.2`):

   ```powershell
   ollama pull llama3.2
   ```

3. Generate a plan:

   ```powershell
   utils/run.ps1 /plan:12345
   ```

See `docs/llm-integration.md` for configuration and failure modes.

### Packaged executable

1. Build the executable: `utils/build.ps1`
2. Run from the project root (so `data/config.json` is found next to the exe):

   ```powershell
   .\ParkRunCalculator.exe /plan:12345
   ```

The executable resolves `data/` relative to its own location, so keep
`ParkRunCalculator.exe` and the `data/` folder together.

## Features

- Console application with command-line switches:
  - `/runner[:<id>]` — downloads the runner's parkrun history (or reads from
    cache) and outputs JSON; uses `runnerId` from `config.local.json` when
    `<id>` is omitted
  - `/challenges` — downloads challenge definitions and event metadata (or
    reads from cache) and outputs JSON to standard output
  - `/plan[:<id>]` — evaluates challenge progress and uses a local Ollama LLM
    to recommend an efficient visit plan; uses configured `runnerId` when
    `<id>` is omitted
- Invalid or missing arguments print a usage message and exit with a non-zero
  code
- JSON configuration files: shared `data/config.json`, local overlay
  `data/config.local.json` (gitignored; see `config.local.json.example`), with
  schemas in `data/config.schema.json` and `data/config.local.schema.json`
- Runner data cached under `data/runners/` with a 10-second minimum interval
  between parkrun HTTP requests
- Self-contained Windows executable (`ParkRunCalculator.exe`)
- PowerShell scripts: `utils/run.ps1` (dev), `utils/build.ps1` (package)
- Unit tests for argument parsing, configuration, paths, runner download,
  challenges, progress evaluation, LLM integration, and planning (`tests/`)

## Testing

From the `src/` directory:

```powershell
npm test
```

Build and verify the executable:

```powershell
utils/build.ps1
```

## Structure

- `agents/` — Local agent personality files (gitignored; see `AGENTS.md`)
- `data/` — Configuration (`config.json`, `config.local.json.example`,
  schemas) and cached runner/challenge downloads (`data/runners/`,
  `data/challenges/`)
- `docs/` — `spec.md`, `todo.md`, `llm-integration.md`, and bug docs
- `src/` — Node.js source (`index.js`, `lib/`)
- `tests/` — Unit tests
- `utils/` — Utility scripts and tools
- `ParkRunCalculator.exe` — Packaged Windows executable (build output;
  gitignored)
- `AGENTS.md` — Cursor project rules (from `cursor-template`)
