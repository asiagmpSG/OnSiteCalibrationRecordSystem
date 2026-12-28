/**
 * Service report content: the header fields and the "Service Details / Comments" box.
 *
 * The box is kept as plain data, never as HTML, so nothing harmful can be saved or printed:
 *   { type: 'p', runs: [{ t: 'text', b: true, i: true, u: true }] }          a line of text
 *   { type: 'img', id: 'img-…', width: 15–100 (% of the box), caption: runs } a photo
 *   { type: 'table', rows: [[runs, runs], [runs, runs]],                      a table
 *     widths: [% per column, adding up to 100] (optional), heights: [px or null per row] (optional) }
 * The screen turns this into editable page content and back; the server checks it here.
 */
import { badRequest } from '../../lib/errors.js';

export const FIELDS = ['serviceNo', 'organization', 'customerName', 'address', 'servicedBy', 'serviceDate', 'jobNo', 'quotationNo', 'poNo', 'date'];
// Photos saved before corner resizing had a size name instead of a width.
const OLD_SIZES = { small: 25, half: 50, full: 100 };
const round1 = (n) => Math.round(n * 10) / 10;
const LIMITS = { blocks: 400, runsPerLine: 200, runText: 4000, tableRows: 40, tableCols: 10, field: 300 };

function cleanRuns(runs, where) {
  if (runs === undefined || runs === null) return [];
  if (!Array.isArray(runs) || runs.length > LIMITS.runsPerLine) throw badRequest(`${where}: text is not in the expected form.`);
  return runs.map((r) => {
    if (typeof r?.t !== 'string') throw badRequest(`${where}: text is not in the expected form.`);
    const run = { t: r.t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, LIMITS.runText) };
    if (r.b === true) run.b = true;
    if (r.i === true) run.i = true;
    if (r.u === true) run.u = true;
    return run;
  }).filter((r) => r.t !== '');
}

/** Checks and cleans what the screen sends; refuses anything else. */
export function cleanReport(body, imageIds) {
  const fields = {};
  for (const f of FIELDS) {
    const value = body?.fields?.[f];
    if (value !== undefined && value !== null && typeof value !== 'string') throw badRequest(`"${f}" must be text.`);
    fields[f] = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.field);
  }
  const details = body?.details;
  if (!Array.isArray(details) || details.length > LIMITS.blocks) throw badRequest('"details" must be a list of lines, photos and tables.');
  const clean = details.map((block, n) => {
    const where = `Item ${n + 1}`;
    if (block?.type === 'p') return { type: 'p', runs: cleanRuns(block.runs, where) };
    if (block?.type === 'img') {
      if (!imageIds.has(block.id)) throw badRequest(`${where}: that photo is not part of this report.`);
      const asked = typeof block.width === 'number' && Number.isFinite(block.width) ? block.width : OLD_SIZES[block.size] ?? 50;
      return { type: 'img', id: block.id, width: round1(Math.min(100, Math.max(15, asked))), caption: cleanRuns(block.caption, where) };
    }
    if (block?.type === 'table') {
      const rows = block.rows;
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > LIMITS.tableRows) throw badRequest(`${where}: a table needs 1 to ${LIMITS.tableRows} rows.`);
      const cols = Math.max(...rows.map((r) => (Array.isArray(r) ? r.length : 0)));
      if (cols < 1 || cols > LIMITS.tableCols) throw badRequest(`${where}: a table needs 1 to ${LIMITS.tableCols} columns.`);
      // Every row gets the same number of cells.
      const table = { type: 'table', rows: rows.map((r) => Array.from({ length: cols }, (_, i) => cleanRuns(Array.isArray(r) ? r[i] : [], where))) };
      // Column widths (dragged by the engineer): kept only if there is one per column; scaled to add up to 100.
      const w = block.widths;
      if (Array.isArray(w) && w.length === cols && w.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)) {
        const sum = w.reduce((a, b) => a + b, 0);
        table.widths = w.map((n) => Math.round((n / sum) * 10000) / 100);
      }
      // Row heights (dragged taller): one per row, a number of px or null for "as tall as the text".
      const h = block.heights;
      if (Array.isArray(h) && h.length === rows.length && h.some((n) => typeof n === 'number')) {
        table.heights = h.map((n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(Math.min(n, 900)) : null));
      }
      return table;
    }
    throw badRequest(`${where}: unknown kind of item.`);
  });
  if (typeof body?.jobComplete !== 'boolean') throw badRequest('"jobComplete" must be true or false.');
  return { fields, details: clean, jobComplete: body.jobComplete };
}
