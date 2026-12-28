/**
 * The filled-in PM checklist as one printable A4 page, in the layout of the Asia GMP Word form
 * (General Temperature Equipment PM Checklist, PPM form Revision Date: 08 Apr 2025).
 * Printed with the browser (Save as PDF), like the calibration report.
 */
import { esc, formatDate } from '../reports/format.js';
import { company } from '../reports/company.js';

const box = (on) => (on ? '☒' : '☐');
const tick = (on) => (on ? '✓' : '');
// Date signed, in Singapore time.
const sgDate = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });

export function renderPmHtml(pm) {
  const { checklist: c, equipment: eq } = pm;
  const sig = pm.signature;
  const sigImg = sig ? `<img class="sig" src="/api/employees/${encodeURIComponent(sig.employeeId)}/signatures/${encodeURIComponent(sig.storedName)}" alt="Signature">` : '';
  const name = sig ? sig.name : pm.engineer;
  const title = `PM Checklist - ${eq.name}${eq.tag ? ` (${eq.tag})` : ''}`;
  const items = c.items.map((t, i) => `<tr><td class="c">${i + 1}</td><td>${esc(t)}</td><td class="c">${tick(pm.items[i] === 'pass')}</td><td class="c">${tick(pm.items[i] === 'fail')}</td><td class="c">${tick(pm.items[i] === 'na')}</td></tr>`).join('');
  const params = c.parameters.map((p) => {
    const v = pm.parameters[p.key];
    if (v.na) return `<tr><td>${esc(p.label)}</td><td>NA</td><td>NA</td><td>NA</td><td>NA</td></tr>`;
    return `<tr><td>${esc(p.label)}</td><td>${esc(v.setPoint)}</td><td>${esc(v.measured)}</td><td>${v.tolerance ? `± ${esc(v.tolerance)} ${esc(p.unit)}` : `± ____ ${esc(p.unit)}`}</td><td>${esc(pm.status[p.key])}</td></tr>`;
  }).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="icon" type="image/png" href="${esc(company.logoPath)}">
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; }
body { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 10.5pt; color: #000; background: #e5e7eb; }
.sheet { position: relative; width: 210mm; height: 296mm; margin: 0 auto; padding: 14mm 18mm 12mm; background: #fff; overflow: hidden; }
.head { display: flex; align-items: center; gap: 12px; font-size: 9pt; line-height: 1.35; }
.head img { height: 34px; }
h1 { margin: 22px 0 2px; text-align: center; font-size: 11.5pt; }
.sub { text-align: center; font-style: italic; font-size: 11pt; margin-bottom: 18px; }
table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
td { border: 0.75pt solid #000; padding: 4px 6px; vertical-align: middle; }
.bold td, td.b { font-weight: 700; }
td.c { text-align: center; }
.v { font-weight: 400; }
.gap { display: inline-block; width: 110px; }
.items td:nth-child(1) { width: 28px; } .items td:nth-child(n+3) { width: 38px; }
.remarks { height: 46px; vertical-align: top; white-space: pre-wrap; }
.sign td { text-align: center; } .sign td:first-child { text-align: left; font-weight: 700; width: 20%; }
.sign .tall td { height: 52px; }
.sig { max-height: 46px; max-width: 150px; }
.fields td { width: 50%; }
.refno { font-weight: 700; margin: 14px 0 6px; }
.spacer-tall { height: 70px; }
.foot { position: absolute; left: 18mm; bottom: 10mm; font-size: 9pt; }
.toolbar { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 10px 16px; background: #1c1f24; color: #fff; font-family: system-ui, sans-serif; font-size: 13px; }
.toolbar button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
.unsigned { color: #fbbf24; }
@media screen { .sheet { margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); } }
@media print { body { background: #fff; } .toolbar { display: none; } }
</style>
</head>
<body>
<div class="toolbar"><button type="button" onclick="window.print()">Print / Save as PDF</button>
<span>In the print dialog: Destination "Save as PDF", Paper A4, untick "Headers and footers".</span>
${sig ? '' : '<span class="unsigned">Not signed yet.</span>'}</div>
${pm.checklist.layout === 'oven' ? ovenSheet(pm, items, name, sigImg, sig) : generalSheet(pm, items, params, name, sigImg, sig)}
</body>
</html>`;
}

function generalSheet(pm, items, params, name, sigImg, sig) {
  const { checklist: c, equipment: eq } = pm;
  return `<section class="sheet">
  <div class="head"><img src="${esc(company.logoPath)}" alt="Asia GMP"><div>6 Ubi Road 1, #06-13 Wintech Centre, S(408726)<br>Tel: +65 6742 4912 Email: Customercare@asiagmp.com.sg</div></div>
  <h1>${esc(c.title)}</h1>
  <div class="sub">${esc(c.subtitle)}</div>
  <table class="bold"><tr><td style="width:50%">Document No.:</td><td>Revision No.:</td></tr></table>
  <table class="bold">
    <tr><td>Equipment Type: ${c.equipmentTypes.map((t) => `${box(false)} ${esc(t)}`).join(' ')} ${box(Boolean(pm.equipmentType))} Other: <u class="v">${esc(pm.equipmentType || '__________')}</u></td></tr>
    <tr><td>Equipment Name: <span class="v">${esc(eq.name)}</span></td></tr>
    <tr><td>Manufacturer: <span class="v gap">${esc(eq.manufacturer)}</span> Model: <span class="v">${esc(eq.model)}</span></td></tr>
    <tr><td>Serial Number: <span class="v gap">${esc(eq.serialNo)}</span> Equipment ID: <span class="v">${esc(eq.tag)}</span></td></tr>
    <tr><td>PM Date: <span class="v">${pm.date ? esc(formatDate(pm.date)) : ''}</span></td></tr>
    <tr><td>PM Frequency: ${c.frequencies.map((f) => `${box(pm.frequency === f)} ${esc(f)}`).join(' ')}</td></tr>
  </table>
  <table class="items"><tr class="bold"><td>No.</td><td>Service(s) Description</td><td class="c">Pass</td><td class="c">Fail</td><td class="c">NA</td></tr>${items}</table>
  <table><tr><td>Parameter</td><td>Set Point</td><td>Measured</td><td>Tolerance</td><td>Status</td></tr>${params}</table>
  <table><tr><td class="b">Remarks:</td></tr><tr><td class="remarks">${esc(pm.remarks)}</td></tr></table>
  <table class="sign"><tr class="bold"><td></td><td>Name</td><td>Signature</td><td>Date</td></tr>
    <tr class="tall"><td>Service By:</td><td>${esc(name)}</td><td>${sigImg}</td><td>${sig ? esc(formatDate(sgDate(sig.signedAt))) : ''}</td></tr></table>
  <div class="foot">${esc(c.formRevision)}</div>
</section>`;
}

// Asia GMP "Drying Oven Maintenance Checklist" (DOK55 form), titled for the equipment type.
function ovenSheet(pm, items, name, sigImg, sig) {
  const { checklist: c, equipment: eq, customer, fields } = pm;
  return `<section class="sheet">
  <div class="head"><img src="${esc(company.logoPath)}" alt="Asia GMP"><div>6 Ubi Road 1, #06-13 Wintech Centre, S(408726)<br>Tel: +65 6742 4912 Email: Customercare@asiagmp.com.sg</div></div>
  <h1 style="margin-top:30px">${esc(c.title)}</h1>
  <div class="refno">Service Reference No.: <span class="v">${esc(fields.serviceRefNo)}</span></div>
  <table class="bold fields">
    <tr><td colspan="2">Customer: <span class="v">${esc(customer.name)}</span></td></tr>
    <tr><td colspan="2">Address: <span class="v">${esc(customer.address)}</span></td></tr>
    <tr><td>Contact Person: <span class="v">${esc(fields.contactPerson)}</span></td><td>Contact Number: <span class="v">${esc(fields.contactNumber)}</span></td></tr>
    <tr><td>Manufacturer: <span class="v">${esc(eq.manufacturer)}</span></td><td>Model: <span class="v">${esc(eq.model)}</span></td></tr>
    <tr><td>Serial Number: <span class="v">${esc(eq.serialNo)}</span></td><td>Equipment ID: <span class="v">${esc(eq.tag)}</span></td></tr>
  </table>
  <table class="items" style="margin-top:16px"><tr class="bold"><td>No.</td><td>Service(s) Description</td><td class="c">Pass</td><td class="c">Fail</td><td class="c">NA</td></tr>${items}</table>
  <div class="spacer-tall"></div>
  <table><tr><td class="b">Remarks:</td></tr><tr><td class="remarks">${esc(pm.remarks)}</td></tr></table>
  <table class="sign"><tr class="bold"><td></td><td>Name</td><td>Signature</td><td>Date</td></tr>
    <tr class="tall"><td>Service By:</td><td>${esc(name)}</td><td>${sigImg}</td><td>${sig ? esc(formatDate(sgDate(sig.signedAt))) : ''}</td></tr></table>
  <div class="foot">${esc(c.formRevision)}</div>
</section>`;
}
