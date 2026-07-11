/**
 * Parse a parkrun parkrunner /all/ HTML page into structured runner data.
 */

const RESULTS_TABLE_MARKER = '<th>Event</th>';
const RUN_DATE_HEADER = 'Run Date';

/**
 * @param {string} html
 * @returns {string}
 */
function stripHtml(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} cellHtml
 * @returns {string}
 */
function cellText(cellHtml) {
  const dateSpan = cellHtml.match(/<span[^>]*class="format-date"[^>]*>([^<]*)<\/span>/i);
  if (dateSpan) {
    return dateSpan[1].trim();
  }
  return stripHtml(cellHtml);
}

/**
 * @param {string} dateText DD/MM/YYYY
 * @returns {string} ISO date YYYY-MM-DD
 */
export function parseUkDate(dateText) {
  const match = dateText.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    return dateText.trim();
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * @param {string} html
 * @returns {string | null}
 */
function findResultsTableHtml(html) {
  const tables = [...html.matchAll(/<table[^>]*\bid="results"[^>]*>([\s\S]*?)<\/table>/gi)];

  for (const match of tables) {
    const tableHtml = match[1];
    if (tableHtml.includes(RESULTS_TABLE_MARKER) && tableHtml.includes(RUN_DATE_HEADER)) {
      return tableHtml;
    }
  }

  return null;
}

/**
 * @param {string} tableHtml
 * @returns {Array<{
 *   event: string,
 *   date: string,
 *   runNumber: number,
 *   position: number,
 *   time: string,
 *   ageGrade: string,
 *   personalBest: boolean
 * }>}
 */
function parseResultsRows(tableHtml) {
  const tbodyMatch = tableHtml.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) {
    return [];
  }

  const rows = [...tbodyMatch[1].matchAll(/<tr>([\s\S]*?)<\/tr>/gi)];
  const results = [];

  for (const rowMatch of rows) {
    const cells = [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cells.length < 7) {
      continue;
    }

    const event = cellText(cells[0][1]);
    const date = parseUkDate(cellText(cells[1][1]));
    const runNumber = Number.parseInt(cellText(cells[2][1]), 10);
    const position = Number.parseInt(cellText(cells[3][1]), 10);
    const time = cellText(cells[4][1]);
    const ageGrade = cellText(cells[5][1]);
    const personalBest = /\bPB\b/i.test(cells[6][1]);

    if (!event || Number.isNaN(runNumber)) {
      continue;
    }

    results.push({
      event,
      date,
      runNumber,
      position: Number.isNaN(position) ? 0 : position,
      time,
      ageGrade,
      personalBest,
    });
  }

  return results;
}

/**
 * @param {string} html
 * @param {{ runnerId: string, sourceUrl: string, downloadedAt?: string }} options
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function parseRunnerHtml(html, { runnerId, sourceUrl, downloadedAt }) {
  const h2Match = html.match(/<h2>([\s\S]*?)<\/h2>/i);
  let name = '';
  let parsedRunnerId = runnerId;

  if (h2Match) {
    const h2Content = h2Match[1];
    const idMatch = h2Content.match(/\(A(\d+)\)/i);
    if (idMatch) {
      parsedRunnerId = idMatch[1];
    }
    name = stripHtml(h2Content.replace(/<span[\s\S]*?<\/span>/gi, ''));
  }

  const totalMatch = html.match(/(\d+)\s+parkruns?\s+total/i);
  const totalRuns = totalMatch ? Number.parseInt(totalMatch[1], 10) : 0;

  const resultsTableHtml = findResultsTableHtml(html);
  if (!resultsTableHtml) {
    return { ok: false, error: 'Failed to parse runner results page: results table not found.' };
  }

  const results = parseResultsRows(resultsTableHtml);
  if (results.length === 0) {
    return { ok: false, error: 'Failed to parse runner results page: no results rows found.' };
  }

  return {
    ok: true,
    value: {
      runnerId: parsedRunnerId,
      name,
      totalRuns: totalRuns || results.length,
      results,
      downloadedAt: downloadedAt ?? new Date().toISOString(),
      sourceUrl,
    },
  };
}
