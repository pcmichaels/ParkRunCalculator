# Runner data source decision (task 3.1.1)

## Summary

Runner results are downloaded from the public parkrun UK **parkrunner all-results**
HTML page. The application performs a single HTTP GET per runner (when the cache
is stale or missing), parses the embedded results table, and stores the
normalised JSON locally under `data/`.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Official parkrun API | Supported, structured JSON | Programme is on hold; no public access ([parkrun.com/api](https://www.parkrun.com/api/)) |
| Reverse-engineered mobile API (e.g. `parkrun.js`) | Structured JSON | Requires parkrun login; only returns the authenticated user's own data; unofficial and may change without notice |
| Third-party scraper services (e.g. Apify) | Structured JSON, no local parsing | Sends runner data to a third party; against parkrun terms; unsuitable for a local-only tool |
| **Public parkrunner HTML page** | No authentication; full public history in one request; same data the [running-challenges](https://github.com/fraz3alpha/running-challenges) browser extension reads | HTML parsing required; parkrun discourages automated access (see compliance below) |

## Chosen approach

**Source:** `https://www.parkrun.org.uk/parkrunner/{runnerId}/all/`

This is the canonical UK site URL for a runner's complete results history.
Replace `{runnerId}` with the numeric athlete number from the `/runner:<id>`
switch (the optional `A` prefix on barcodes is accepted and stripped before
the request).

**Download method:** HTTP GET, parse HTML response.

1. Substitute `{runnerId}` in the configured URL.
2. Issue one GET request with a descriptive `User-Agent` and standard browser
   `Accept` / `Accept-Language` headers (a minimal client identity is rejected
   with HTTP 403).
3. Parse the response:
   - Runner name and athlete ID from the page heading (`h2`, e.g. `Kay TRINDER (A6707)`).
   - Total run count from the summary line (e.g. `169 parkruns total`).
   - Full results history from the **third** `table#results` on the `/all/` page
     (the page contains three tables sharing `id="results"`; the last is the
     per-run history). Columns: Event, Run Date, Run Number, Pos, Time, Age
     Grade, PB?.
4. Normalise rows into JSON (event name, ISO date, run number, position, time,
   age grade, personal-best flag).
5. Cache the parsed JSON under `data/` so repeat invocations do not re-fetch
   (implemented in task 3.1.4).

**Scope:** One runner per invocation, one HTTP request per cache refresh. The
tool is intended for personal, non-commercial use with the user's own runner ID.

## Rate limiting and politeness

parkrun `robots.txt` sets `Crawl-delay: 10` and disallows `/parkrunner` paths
for automated crawlers. To stay within realistic single-user browsing patterns:

- Enforce a **minimum 10-second interval** between HTTP requests to parkrun
  domains (tracked in a local timestamp file under `data/`).
- Fetch **only** the `/all/` page for the requested runner; do not follow
  per-event result links.
- **Cache aggressively**; do not re-download unless the user explicitly
  requests a refresh (future flag) or the cache entry is missing.
- On HTTP 429 or 503, back off and report a clear error without retrying
  immediately.

## Terms of use and compliance

parkrun's terms and `robots.txt` state that results are for personal,
non-commercial use and that automated scraping is not permitted
([parkrun.org.uk/terms-conditions](https://www.parkrun.org.uk/terms-conditions/),
[robots.txt](https://www.parkrun.org.uk/robots.txt)).

This application:

- Is a **personal challenge-planning tool**, not a bulk data harvester.
- Downloads **one public page per runner per cache refresh**.
- Does **not** redistribute scraped data or use it commercially.
- Should only be used with runner IDs the operator is entitled to view
  (typically their own).

If parkrun publishes an official API or grants programmatic access, the
configured URL and download layer should be switched to that API.

## Configuration

The runner URL template is stored in `data/config.json`:

```json
{
  "dataSources": {
    "runnerResults": {
      "url": "https://www.parkrun.org.uk/parkrunner/{runnerId}/all/"
    }
  }
}
```

Placeholder: `{runnerId}` — numeric athlete number.

Challenge and event URLs remain placeholders until Phase 4 (task 4.1.1).

## Expected JSON output shape (for task 3.1.3)

```json
{
  "runnerId": "6707",
  "name": "Kay TRINDER",
  "totalRuns": 169,
  "results": [
    {
      "event": "Woking",
      "date": "2026-07-04",
      "runNumber": 518,
      "position": 89,
      "time": "25:00",
      "ageGrade": "76.53%",
      "personalBest": false
    }
  ],
  "downloadedAt": "2026-07-10T09:00:00.000Z",
  "sourceUrl": "https://www.parkrun.org.uk/parkrunner/6707/all/"
}
```
