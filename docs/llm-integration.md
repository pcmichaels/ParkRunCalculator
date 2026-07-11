# Local LLM integration

## Decision

ParkRunCalculator uses [Ollama](https://ollama.com/) as the local LLM runtime.

- Runner and challenge data are sent only to a local Ollama instance on the
  user's machine (default `http://127.0.0.1:11434`).
- No cloud AI services are used.
- The `/plan:<runnerId>` switch loads cached or downloaded runner/challenge
  data, evaluates deterministic progress, then asks Ollama to order visits and
  describe overlap opportunities.

## Configuration

Optional `llm` section in `data/config.json`:

```json
{
  "llm": {
    "provider": "ollama",
    "baseUrl": "http://127.0.0.1:11434",
    "model": "llama3.2"
  }
}
```

If omitted, the same defaults are applied at runtime.

## Prerequisites

1. Install Ollama locally.
2. Pull a model matching `llm.model`, for example:

   ```powershell
   ollama pull llama3.2
   ```

3. Ensure the Ollama service is running before invoking `/plan`.

## API

The application calls Ollama's `/api/chat` endpoint with `format: "json"` and
expects a JSON object containing:

- `recommendedVisits` — ordered list of suggested events
- `perChallenge` — short plan text per challenge
- `overlapSummary` — narrative on shared opportunities

Progress evaluation and candidate-event identification remain deterministic in
application code; the LLM focuses on ordering visits and explaining overlap.

## Failure modes

- Ollama not running → clear error: "Could not reach local LLM..."
- Invalid model or HTTP error → non-zero exit with HTTP status
- Malformed JSON response → non-zero exit with parse error
