import { Dec } from '@agmp/calc-engine';
import { company } from './company.js';
import { reportCss } from './report-styles.js';
import { esc, formatDate, timeOf, hourMinute, signed } from './format.js';

/** Data rows per sheet before a set point's table continues on the next sheet. */
const ROWS_PER_SHEET = 30;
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
  const bodies = [
    coverSheet(data),
    ...resultsSheets(data),
    ...certificateSheets(data),
    ...dataSheets(data),
  ];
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

function coverSheet({ job, setPoints, signers }) {
  const eq = job.equipment;
  const subject = `${esc(eq.name)}${eq.tag ? ` (${esc(eq.tag)})` : ''}`;
  const points = setPoints.length ? `(${setPoints.map((s) => esc(signed(s.setPoint.setpoint))).join('/ ')}) °C` : '';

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

<p class="enquiries">For further enquiries, please contact the officer at Tel: ${esc(company.tel)} or Email: ${esc(company.email)}</p>
</div>
</div>`;
}

function referenceTable(references) {
  const rows = references
    .map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.serialNo)}</td><td>${esc(r.certificateNo)}</td><td>${esc(formatDate(r.dueDate))}</td></tr>`)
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
function isExtreme(value, result) {
  if (value === null) return false;
  const v = new Dec(value);
  return v.equals(result.exact.min) || v.equals(result.exact.max);
}

function dataSheets({ setPoints }) {
  const sheets = [];
  for (const { setPoint, result } of setPoints) {
    if (!result.ready) continue;
    const title = `Set Point ${setPoint.setpoint}°C (${windowLabel(result.window)})`;
    const chunks = [];
    for (let i = 0; i < Math.max(result.rows.length, 1); i += ROWS_PER_SHEET) chunks.push(result.rows.slice(i, i + ROWS_PER_SHEET));

    chunks.forEach((rows, i) => {
      const last = i === chunks.length - 1;
      const body = rows.map((row) => {
        const value = row.value === null ? row.rawText : row.roundedValue;
        const cls = isExtreme(row.value, result) ? ' class="hl"' : '';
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
