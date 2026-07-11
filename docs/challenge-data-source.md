# Challenge data source decision (task 4.1.1)

## Summary

Challenge and event data for `/challenges` comes from two configured sources:

1. **Challenge definitions** — a curated JSON document bundled in this repository
2. **Event metadata** — the official parkrun `events.json` GeoJSON catalogue

Both are combined into a single cached JSON document under `data/challenges/`.

## Challenge definitions

**Source:** `local:data/sources/challenge-definitions.json`

Challenge rules are derived from the [Running Challenges](https://github.com/fraz3alpha/running-challenges)
browser extension (`challenges.js`). There is no official parkrun API or published JSON for
these rules, so this project maintains a declarative JSON file in the repository.

The `local:` URL scheme resolves paths relative to the project root, keeping the source
location in configuration without hard-coding paths in download logic. The file can be
replaced with an `https://` URL if definitions are hosted elsewhere.

### Supported challenges

| ID | Name | Type |
| --- | --- | --- |
| tourist | parkrun Tourism | Distinct events (20–250) |
| alphabeteer | Alphabeteer | Event names by starting letter |
| double-ton | Tons of runs | Repeat visits to one event |
| stopwatch-bingo | Stopwatch Bingo | Collect finish-time seconds 00–59 |
| pirates | Pirates! | Seven Cs and an R |
| stayin-alive | Stayin' Alive | Three Bs and three Gs |
| compass-club | Compass Club | North/south/east/west in event names |
| full-ponty | The Full Ponty | Named Ponty/Ponte events |
| pilgrimage | Bushy Pilgrimage | Bushy Park |
| christmas-day | Christmas Day | Run on 25 December |
| nyd-double | NYD Double | Two runs on New Year's Day |
| groundhog-day | Groundhog Day | Same time at same event consecutively |
| all-weather-runner | All Weather Runner | Run in every calendar month |
| obsessive | parkrun Obsessive | Runs in one calendar year (30/40/50) |
| record-breaker | Record Breaker | All events within 33/45/78 km of average location |

Volunteer-only and name-personalised challenges are excluded; they are not relevant to
run-location optimisation.

## Event metadata

**Source:** `https://images.parkrun.com/events.json`

Official parkrun GeoJSON used by the parkrun event map and the Running Challenges
extension. Contains:

- `countries` — country codes, domains, and map bounds
- `events.features[]` — event slug, short/long names, location, country, series ID,
  and coordinates

The download layer normalises this into a compact event catalogue for challenge
evaluation in Phase 6.

## Download approach

1. Load challenge definitions (local file or HTTP GET).
2. Validate the `challenges` array structure.
3. Fetch `events.json` (HTTP GET, subject to 10-second parkrun rate limiting).
4. Normalise events and combine with challenge definitions.
5. Cache the result at `data/challenges/challenges.json`.
6. Output combined JSON to standard output.

Repeat invocations read from cache unless the cache file is removed.

## Configuration

```json
{
  "dataSources": {
    "challengeDefinitions": {
      "url": "local:data/sources/challenge-definitions.json"
    },
    "eventMetadata": {
      "url": "https://images.parkrun.com/events.json"
    }
  }
}
```

## Expected JSON output shape

```json
{
  "challengeDefinitions": {
    "version": 1,
    "challenges": []
  },
  "events": [
    {
      "eventname": "bushy",
      "shortName": "Bushy Park",
      "longName": "Bushy parkrun",
      "location": "Bushy Park, Teddington",
      "countryCode": 97,
      "seriesId": 1,
      "latitude": 51.410992,
      "longitude": -0.335791
    }
  ],
  "countries": {},
  "downloadedAt": "2026-07-10T12:00:00.000Z",
  "sources": {
    "challengeDefinitions": "local:data/sources/challenge-definitions.json",
    "eventMetadata": "https://images.parkrun.com/events.json"
  }
}
```
