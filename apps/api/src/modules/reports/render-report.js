import { Dec } from '@agmp/calc-engine';
import { company } from './company.js';
import { reportCss } from './report-styles.js';
import { esc, formatDate, timeOf, hourMinute, signed, joinWithAnd } from './format.js';

/** Data rows per sheet before a set point's table continues on the next sheet. */
// Measured on the printed A4 page (31 Dec 2026): a readings page has room for 32 rows under the
// table heading; 31 are used to keep a small gap above the footer.
const ROWS_PER_SHEET = 31;
/** Space the Maximum / Minimum / Average box takes, in reading rows (box + gap above it). */
const SUMMARY_ROWS = 5;
/** Readings that go with the box when it has to move to a new page, so it never stands alone. */
const ROWS_WITH_SUMMARY = 3;

/**
 * Readings split into pages: each page is filled as far as it goes, and the readings only carry on
 * to another page when they don't fit. The last page keeps room for the Maximum / Minimum / Average
 * box; if the box doesn't fit, it moves to the next page with the last few readings (user, 31 Dec 2026).
 */
function chunkRows(rows) {
  const chunks = [];
  for (let i = 0; i < Math.max(rows.length, 1); i += ROWS_PER_SHEET) chunks.push(rows.slice(i, i + ROWS_PER_SHEET));
  const last = chunks[chunks.length - 1];
  if (last.length > ROWS_PER_SHEET - SUMMARY_ROWS) {
    const keep = Math.max(1, last.length - ROWS_WITH_SUMMARY);
    chunks.splice(chunks.length - 1, 1, last.slice(0, keep), last.slice(keep));
  }
  return chunks;
}
/** Set point result tables on the reference/method/results sheet before continuing on the next. */
const RESULTS_PER_SHEET = 4;

/**
 * Render the calibration report as one HTML page of A4 sheets.
 * Page numbers are written by this code (not the browser), so they print in every browser.
 *
 * @param {Awaited<ReturnType<import('./report-data.js').buildReportData>>} data
 */
export function renderReportHtml(data) {
  const { job } = data;
  // Water baths: the water bath report (WBK72 template). Everything else: the oven report (DOK55).
  // Furnaces: the furnace report (MFJ46 template).
  const layout = data.profile?.report;
  const bodies = layout === 'water-bath'
    ? [coverSheet(data, WATER_BATH_COVER), ...waterBathSheets(data), ...certificateSheets(data)]
    : layout === 'furnace'
      ? [coverSheet(data, WATER_BATH_COVER), furnaceSheet(data), ...certificateSheets(data)]
      : [coverSheet(data), ...resultsSheets(data), ...certificateSheets(data),
        ...(data.profile?.reportVariant === 'vacuum' ? vacuumDataSheets(data) : dataSheets(data))];
  const total = bodies.length;
  const sheets = bodies.map((body, i) => sheet(body, i + 1, total)).join('\n');
  const title = `Calibration Report ${job.reportNo || ''} - ${job.equipment.name}${job.equipment.tag ? ` (${job.equipment.tag})` : ''}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="icon" type="image/png" href="${esc(company.logoPath)}">
<style>${reportCss}</style>
</head>
<body>
${screenToolbar(data, total)}
${sheets}
${signingScript(data.job.id)}
</body>
</html>`;
}

function sheet(body, pageNo, total) {
  return `<section class="sheet">
  <header class="sheet-header"><img class="logo" src="${esc(company.logoPath)}" alt="Asia GMP"></header>
  <div class="sheet-body">${body}</div>
  <footer class="sheet-footer">
    <div>${esc(company.name)}<br>${esc(company.addressLine)}<br>Tel: ${esc(company.tel)}<br>Email: ${esc(company.email)}</div>
    <div class="page-no">Page ${pageNo} of ${total}</div>
  </footer>
</section>`;
}

function screenToolbar(data, total) {
  const warnings = data.warnings.length
    ? `<div class="warnings"><h4>Check before issuing (${data.warnings.length})</h4><ul>${data.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`
    : '<div class="no-warnings">No warnings.</div>';
  return `<div class="screen-only">
  <div class="toolbar">
    <button type="button" onclick="window.print()">Print / Save as PDF</button>
    <span class="tip">${total} pages. In the print dialog: Destination "Save as PDF", Paper A4, Margins Default, untick "Headers and footers".</span>
  </div>
  ${warnings}
</div>`;
}

/**
 * The space above a name where the signature goes. Signed: the signature image (printed).
 * Not signed: a "Click to sign" box, on screen only, so an unsigned report prints the same
 * empty space. The box and the "Remove signature" link never print.
 */
function signatureSlot(signers, role) {
  const s = signers?.[role];
  if (!s) return '<div class="sig-slot"></div>';
  if (s.signed) {
    return `<div class="sig-slot"><img class="sig" src="${esc(s.signed.url)}" alt="Signature">`
      + (s.canRemove ? `<button type="button" class="screen-only sig-remove" data-sign="${role}" data-action="remove">Remove signature</button>` : '')
      + '</div>';
  }
  if (s.cannotSign) return `<div class="sig-slot"><div class="screen-only sign-box off">${esc(s.cannotSign)}</div></div>`;
  return `<div class="sig-slot"><button type="button" class="screen-only sign-box" data-sign="${role}">`
    + '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>'
    + `<span class="sign-text"><b>Click to sign</b><span>${esc(s.name)}</span></span></button></div>`;
}

/**
 * Signing: click the box, type your password, press Sign; the server checks it and records the
 * signature, the page reloads. "Remove signature" asks to confirm. None of this prints.
 */
function signingScript(jobId) {
  return `<script>
const signUrl = (role) => '/api/jobs/' + ${JSON.stringify(encodeURIComponent(jobId))} + '/signatures/' + role;
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-sign]');
  if (!button) return;
  const role = button.dataset.sign;
  if (button.dataset.action === 'remove') {
    if (!confirm('Remove this signature?')) return;
    const res = await fetch(signUrl(role), { method: 'DELETE' });
    if (res.ok) return location.reload();
    const body = await res.json().catch(() => ({}));
    button.textContent = body.error || 'Could not remove.';
    return;
  }
  const form = document.createElement('form');
  form.className = 'screen-only sign-form';
  form.innerHTML = '<input type="password" placeholder="Your password" autocomplete="current-password" required>'
    + '<button type="submit">Sign</button><button type="button" data-cancel>Cancel</button><span class="sign-msg"></span>';
  button.replaceWith(form);
  const input = form.querySelector('input');
  input.focus();
  form.querySelector('[data-cancel]').addEventListener('click', () => form.replaceWith(button));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const res = await fetch(signUrl(role), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: input.value }) });
    if (res.ok) return location.reload();
    const body = await res.json().catch(() => ({}));
    submit.disabled = false;
    input.value = '';
    input.focus();
    form.querySelector('.sign-msg').textContent = body.error || 'Could not sign.';
  });
});
</script>`;
}

/** Paragraph text: keep "± 2" and "6 °C" together on one line (non-breaking spaces). */
function para(text) {
  return `<p>${esc(text).replace(/± /g, '±\u00a0').replace(/ °C/g, '\u00a0°C')}</p>`;
}

/** A blank line between groups of rows on the cover. */
const GAP = null;

function fieldRows(rows) {
  return `<table class="fields">${rows
    .map((row) => (row === GAP
      ? '<tr class="gap"><td colspan="3"></td></tr>'
      : `<tr><td class="label">${row[0]}</td><td class="colon">:</td><td>${row[1]}</td></tr>`))
    .join('')}</table>`;
}

/**
 * Cover differences of the water bath report template (Cal_Report_WBK72.docx), also used by the
 * furnace report (Cal_Report_MFJ46.docx: Subject "MFJ46", same fax line; Calibration Point
 * "450°C, 800°C and 1025°C" from the set points, user decision 22 Dec 2026):
 * Subject is the bath's ID only ("WBC67"), Calibration Point reads "30°C, 50°C and 70°C",
 * and the enquiries line includes the fax number.
 */
const WATER_BATH_COVER = {
  subject: (eq) => esc(eq.tag || eq.name),
  points: (setPoints) => esc(joinWithAnd(setPoints.map((s) => `${s.setPoint.setpoint}°C`))),
  enquiries: `For further enquiries, please contact the officer at Tel: ${esc(company.tel)}, Fax: ${esc(company.fax)} or Email: ${esc(company.email)}`,
};

function coverSheet({ job, setPoints, signers }, variant = null) {
  const eq = job.equipment;
  const subject = variant ? variant.subject(eq) : `${esc(eq.name)}${eq.tag ? ` (${esc(eq.tag)})` : ''}`;
  const points = !setPoints.length ? '' : variant ? variant.points(setPoints) : `(${setPoints.map((s) => esc(signed(s.setPoint.setpoint))).join('/ ')}) °C`;
  const enquiries = variant ? variant.enquiries : `For further enquiries, please contact the officer at Tel: ${esc(company.tel)} or Email: ${esc(company.email)}`;

  // The signatures and the enquiries line sit at the bottom of the cover page, always.
  return `<div class="cover">
<h1>CALIBRATION REPORT</h1>
<p class="report-no"><b>Report No.:</b> ${esc(job.reportNo)}</p>
<p class="report-no"><b>Job No.:</b> ${esc(job.jobNo)}</p>

<div class="spacer"></div>
${fieldRows([['<b><u>Customer</u></b>', `${esc(job.customer.name)}${job.customer.addressLines.map((l) => `<br>${esc(l)}`).join('')}`]])}

<h2>Subject Details</h2>
${fieldRows([
    // Grouped with blank lines exactly as on the DOK55 cover.
    ['Subject', subject],
    ['Manufacturer', esc(eq.manufacturer)],
    GAP,
    ['Serial Number', esc(eq.serialNo)],
    GAP,
    ['Calibration Point', points],
    GAP,
    ['Calibration Date', esc(formatDate(job.calibrationDate))],
    ['Recalibration Date', esc(formatDate(job.recalibrationDate))],
  ])}

<div class="cover-bottom">
<div class="signatures">
  <div class="who">${signatureSlot(signers, 'engineer')}<div class="name">${esc(signers?.engineer?.name ?? job.engineer)}</div><div>Calibration Engineer</div></div>
  <div class="who">${signatureSlot(signers, 'approvingOfficer')}<div class="name">${esc(signers?.approvingOfficer?.name ?? job.approvingOfficer)}</div><div>Approving Officer</div><div>${esc(company.shortName)}</div></div>
</div>

<p class="enquiries">${enquiries}</p>
</div>
</div>`;
}

/**
 * Name printed in the report's Reference Equipment table: without the CR code in front
 * ("CR006 AccuMac Precision Thermometer…" → "AccuMac Precision Thermometer…", user decision 28 Dec 2026).
 * The screens keep the code.
 */
function reportReferenceName(r) {
  const name = String(r.name ?? '');
  const code = String(r.code ?? '').trim();
  if (code && name.toUpperCase().startsWith(`${code.toUpperCase()} `)) return name.slice(code.length).trim();
  return name.replace(/^CR\d{3,}\s+/i, '');
}

function referenceTable(references) {
  const rows = references
    .map((r) => `<tr><td>${esc(reportReferenceName(r))}</td><td>${esc(r.serialNo)}</td><td>${esc(r.certificateNo)}</td><td>${esc(formatDate(r.dueDate))}</td></tr>`)
    .join('');
  return `<table class="grid"><thead><tr><th>Equipment</th><th>Serial Number</th><th>Calibration Certificate Number</th><th>Recalibration Date</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function resultTable({ setPoint, result }) {
  const r = result.ready ? result.rounded : { max: '', min: '', mean: '' };
  return `<h3>Set point ${esc(setPoint.setpoint)} °C</h3>
<table class="grid results-table">
<tr><th rowspan="2" class="row-label">Reference Measured Readings °C</th><th>Maximum °C</th><th>Minimum °C</th><th>Average °C</th></tr>
<tr><td>${esc(r.max)}</td><td>${esc(r.min)}</td><td>${esc(r.mean)}</td></tr>
</table>`;
}

function resultsSheets(data) {
  const { job, references, setPoints, methodParagraphs, resultsParagraphs, signers } = data;
  const header = `<p class="report-no"><b>Report No.:</b> ${esc(job.reportNo)}</p>`;
  const signOff = `<div class="sign-off">${signatureSlot(signers, 'engineer')}<div class="name">${esc(signers?.engineer?.name ?? job.engineer)}</div><div>Calibration Engineer</div></div>`;

  const chunks = [];
  for (let i = 0; i < Math.max(setPoints.length, 1); i += RESULTS_PER_SHEET) chunks.push(setPoints.slice(i, i + RESULTS_PER_SHEET));

  return chunks.map((chunk, i) => {
    const first = i === 0;
    const last = i === chunks.length - 1;
    return `${header}
${first ? `<h2>Reference Equipment</h2>${referenceTable(references)}
<h2>Method of Calibration</h2>${methodParagraphs.map(para).join('')}
<h2>Results of Calibration</h2>${resultsParagraphs.map(para).join('')}` : '<h2>Results of Calibration (continued)</h2>'}
${chunk.map(resultTable).join('')}
${last ? signOff : ''}`;
  });
}

function certificateSheets({ references }) {
  return references.flatMap((ref) => ref.certificateImages.map((image) => {
    const src = `/api/references/${encodeURIComponent(ref.id)}/images/${encodeURIComponent(image.storedName)}`;
    return `<img class="cert" src="${esc(src)}" alt="${esc(`${ref.certificateNo} - ${image.originalName}`)}">`;
  }));
}

function windowLabel(window) {
  const startDate = formatDate(window.start);
  const endDate = formatDate(window.end);
  const end = startDate === endDate ? `${hourMinute(window.end)} hrs` : `${endDate} ${hourMinute(window.end)} hrs`;
  return `${startDate} ${hourMinute(window.start)} hrs to ${end}`;
}

/** True when an exact value equals the exact minimum or maximum. */
/**
 * Highlight every reading equal to the highest or lowest value as printed (all of them, not just
 * the first; compared at the printed decimals, so readings that print the same are treated the same).
 */
function isExtreme(row, result) {
  if (row.value === null) return false;
  const shown = row.roundedValue ?? row.value;
  const eq = (a, b) => a !== null && a !== undefined && new Dec(String(a)).equals(new Dec(String(b)));
  return eq(result.rounded?.max, shown) || eq(result.rounded?.min, shown) || eq(result.exact.max, row.value) || eq(result.exact.min, row.value);
}

function dataSheets({ setPoints }) {
  const sheets = [];
  for (const { setPoint, result } of setPoints) {
    if (!result.ready) continue;
    const title = `Set Point ${setPoint.setpoint}°C (${windowLabel(result.window)})`;
    const chunks = chunkRows(result.rows);

    chunks.forEach((rows, i) => {
      const last = i === chunks.length - 1;
      const body = rows.map((row) => {
        const value = row.value === null ? row.rawText : row.roundedValue;
        const cls = isExtreme(row, result) ? ' class="hl"' : '';
        return `<tr><td>${esc(timeOf(row.timestamp))}</td><td${cls}>${esc(value)}</td><td>${esc(row.roundedDeviation ?? '')}</td></tr>`;
      }).join('');
      // As in the issued reports: the table spans the page width, the set point title is the
      // first row (over the Reference column), and maximum / minimum / average are a separate
      // table below, as wide as the Time and Reference columns.
      const summary = last
        ? `<table class="data summary">
<tr><td>maximum</td><td>${esc(result.rounded.max)}</td></tr>
<tr><td>minimum</td><td>${esc(result.rounded.min)}</td></tr>
<tr><td>average</td><td>${esc(result.rounded.mean)}</td></tr>
</table>`
        : '';
      sheets.push(`<div class="data-block">
<table class="data">
<thead>
<tr><th></th><th>${esc(title)}${i > 0 ? ' (continued)' : ''}</th><th></th></tr>
<tr><th>Time</th><th>Reference (°C)</th><th>Deviation (Reference - Set point)</th></tr>
</thead>
<tbody>${body}</tbody></table>
${summary}
</div>`);
    });
  }
  return sheets;
}

/**
 * Vacuum oven readings pages, laid out as in the VOL98 report (1230631), with the drying oven's title and
 * column names (user, 31 Dec 2026): title "Set Point 35°C (03 Dec 2026 11:59 hrs to 16:00 hrs)", columns
 * Time | Reference (°C) | Deviation (Reference - Set
 * Point), with grid lines like the other ovens' readings pages (user, 29 Dec 2026); maximum / minimum readings
 * highlighted; then a boxed Maximum / Minimum / Average table.
 */
function vacuumDataSheets({ setPoints }) {
  const sheets = [];
  for (const { setPoint, result } of setPoints) {
    if (!result.ready) continue;
    // Same title and column names as the drying oven readings pages (user, 31 Dec 2026):
    // "Set Point 50°C (03 Dec 2026 11:37 hrs to 14:37 hrs)".
    const title = `Set Point ${setPoint.setpoint}°C (${windowLabel(result.window)})`;
    const chunks = chunkRows(result.rows);
    chunks.forEach((rows, i) => {
      const last = i === chunks.length - 1;
      const body = rows.map((row) => {
        const value = row.value === null ? row.rawText : row.roundedValue;
        const cls = isExtreme(row, result) ? ' class="hl"' : '';
        return `<tr><td>${esc(timeOf(row.timestamp))}</td><td${cls}>${esc(value)}</td><td>${esc(row.roundedDeviation ?? '')}</td></tr>`;
      }).join('');
      const summary = last
        ? `<table class="vac-summary">
<tr><td>Maximum</td><td>${esc(result.rounded.max)}</td></tr>
<tr><td>Minimum</td><td>${esc(result.rounded.min)}</td></tr>
<tr><td>Average</td><td>${esc(result.rounded.mean)}</td></tr>
</table>`
        : '';
      sheets.push(`<div class="data-block vac">
<p class="vac-title">${esc(title)}${i > 0 ? ' (continued)' : ''}</p>
<table class="vac-data">
<thead><tr><th>Time</th><th>Reference (°C)</th><th>Deviation (Reference - Set point)</th></tr></thead>
<tbody>${body}</tbody></table>
${summary}
</div>`);
    });
  }
  return sheets;
}

/** Water bath set point tables per sheet after the first (which also holds the method text). */
const BATH_TABLES_PER_SHEET = 3;

/**
 * Water bath report pages (WBK72 template): Reference Equipment, Method and Results text, then one
 * table per set point ("Set Point 1: 30°C", user confirmed 22 Dec 2026) with the readings at 0, 5, 10 and 15 minutes:
 * Time (Minutes) | Serial Number | Measured Value Reference (°C) | Actual Measured Value(°C) |
 * Deviation | Allowed Tolerance | Confirmation. "Pass" (or "Fail") on the first row, as in the
 * template. Readings are printed exactly as typed. Then "Calibration Engineer".
 */
function waterBathSheets(data) {
  const { job, references, setPoints, methodParagraphs, resultsParagraphs, signers } = data;
  const header = `<p class="report-no"><b>Report No.:</b> ${esc(job.reportNo)}</p>`;
  const signOff = `<div class="sign-off">${signatureSlot(signers, 'engineer')}<div class="name">${esc(signers?.engineer?.name ?? job.engineer)}</div><div>Calibration Engineer</div></div>`;
  const tables = setPoints.map((sp, i) => bathTable(sp, i + 1));

  const chunks = [tables.slice(0, 1)];
  for (let i = 1; i < tables.length; i += BATH_TABLES_PER_SHEET) chunks.push(tables.slice(i, i + BATH_TABLES_PER_SHEET));

  return chunks.map((chunk, i) => {
    const first = i === 0;
    const last = i === chunks.length - 1;
    return `${header}
${first ? `<h2>Reference Equipment</h2>${referenceTable(references)}
<h2 class="plain">Method of Calibration</h2>${methodParagraphs.map(para).join('')}
<h2 class="plain">Results of Calibration</h2>${resultsParagraphs.map(para).join('')}` : ''}
${chunk.join('')}
${last ? signOff : ''}`;
  });
}

/**
 * Furnace report page (MFJ46 / QCMF04 template): Reference Equipment, then "Calibration result"
 * with one row per set point:
 * Temperature °C (Set point) | Temperature °C LED Display (a) | Temperature °C Thermocouple (b) |
 * Acceptance Criteria °C (both a and b) | Acceptance Criteria °C (a – b) | Result (a – b) | Pass / Fail
 * e.g. 450 | 452 | 448.6 | 450±25.0 | ±25.0 | 3.4 | Pass. Readings printed exactly as typed;
 * Result keeps its sign. Then the Comments box ("NA" when empty) and "Calibration Engineer".
 * No Method or Results paragraphs (the template has none).
 */
function furnaceSheet(data) {
  const { job, references, setPoints, signers, comments } = data;
  const signOff = `<div class="sign-off">${signatureSlot(signers, 'engineer')}<div class="name">${esc(signers?.engineer?.name ?? job.engineer)}</div><div>Calibration Engineer</div></div>`;
  const rows = setPoints.map(({ setPoint, result }) => {
    const row = result.row ?? { display: setPoint.data?.display ?? '', reference: setPoint.data?.reference ?? '', difference: null, pass: null };
    const tol = toleranceOneDecimal(setPoint.tolerance);
    const verdict = result.ready ? (row.pass ? 'Pass' : 'Fail') : '';
    return `<tr><td>${esc(setPoint.setpoint)}</td><td>${esc(row.display)}</td><td>${esc(row.reference)}</td>`
      + `<td>${esc(setPoint.setpoint)}±${esc(tol)}</td><td>±${esc(tol)}</td><td>${esc(row.difference ?? '')}</td><td>${esc(verdict)}</td></tr>`;
  }).join('');
  return `<p class="report-no"><b>Report No.:</b> ${esc(job.reportNo)}</p>
<h2>Reference Equipment</h2>${referenceTable(references)}
<h2>Calibration result</h2>
<table class="grid furnace">${FURNACE_COLUMNS}<thead><tr><th>Temperature °C<br>(Set point)</th><th>Temperature °C<br>LED Display<br>(a)</th><th>Temperature °C<br>Thermocouple<br>(b)</th><th>Acceptance Criteria °C<br>(both a and b)</th><th>Acceptance Criteria °C<br><span class="nowrap">(a – b)</span></th><th>Result<br><span class="nowrap">(a – b)</span></th><th>Pass / Fail</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="comments-box"><b>Comments:</b><div class="comments-text">${esc(comments).replace(/\n/g, '<br>')}</div></div>
${signOff}`;
}

/**
 * Column widths of the result table, from the MFJ46 template's table grid (twips
 * 1379, 1285, 1399, 1432, 1188, 1284, 1275), so "Result (a – b)" gets the same room as in Word.
 */
const FURNACE_COLUMNS = '<colgroup>' + [1379, 1285, 1399, 1432, 1188, 1284, 1275]
  .map((w) => `<col style="width: ${((w / 9242) * 100).toFixed(1)}%">`).join('') + '</colgroup>';

/** "25" → "25.0", as printed in the furnace template ("450±25.0"); more decimals are kept. */
function toleranceOneDecimal(tolerance) {
  const t = new Dec(tolerance).abs();
  return t.toFixed(Math.max(1, t.decimalPlaces()));
}

function bathTable({ setPoint, reference, result }, number) {
  const rows = result.rows ?? (setPoint.data?.rows ?? []);
  const verdict = result.ready ? (result.allWithin ? 'Pass' : 'Fail') : '';
  const body = rows.map((row, i) => `<tr><td>${esc(row.minute)}</td><td>${esc(reference?.serialNo)}</td><td>${esc(row.reference)}</td><td>${esc(row.display)}</td>`
    + `<td>${esc(row.deviation ?? '')}</td><td>± ${esc(setPoint.tolerance)}°C</td><td>${i === 0 ? esc(verdict) : ''}</td></tr>`).join('');
  return `<h3 class="bath-sp"><u>Set Point ${number}:</u> ${esc(setPoint.setpoint)}°C</h3>
<table class="grid bath"><thead><tr><th>Time<br>(Minutes)</th><th>Serial Number</th><th>Measured Value Reference (°C)</th><th>Actual Measured Value(°C)</th><th>Deviation</th><th>Allowed Tolerance</th><th>Confirmation</th></tr></thead>
<tbody>${body}</tbody></table>`;
}
