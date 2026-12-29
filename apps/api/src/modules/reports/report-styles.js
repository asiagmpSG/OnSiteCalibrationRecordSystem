/**
 * Styles for the report page. Each .sheet is exactly one A4 page.
 * On screen the sheets are shown as paper on a grey background;
 * when printed, only the sheets are printed, one per page.
 */
export const reportCss = `
@page { size: A4; margin: 0; }

* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

html, body { margin: 0; padding: 0; }

body {
  font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif;
  font-size: 11pt;
  color: #000;
  line-height: 1.35;
}

.sheet {
  width: 210mm;
  height: 296mm;
  padding: 12mm 20mm 10mm;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
  break-after: page;
}
.sheet:last-of-type { break-after: auto; }

.sheet-header { height: 16mm; flex: none; }
.sheet-header .logo { height: 12mm; }

.sheet-body { flex: 1; min-height: 0; padding-top: 4mm; }

.sheet-footer {
  flex: none;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  font-size: 7.5pt;
  color: #8a8a8a;
  padding-top: 3mm;
}
.sheet-footer .page-no { font-size: 8pt; }

h1 { font-size: 14pt; margin: 0 0 6mm; }
h2 { font-size: 11pt; margin: 6mm 0 2mm; text-decoration: underline; }
h3 { font-size: 11pt; margin: 4mm 0 1.5mm; }
p { margin: 0 0 3mm; text-align: justify; }

.report-no { margin: 0 0 1mm; }
.spacer { height: 5mm; }
.report-no b { display: inline-block; min-width: 24mm; }

table.fields { border-collapse: collapse; margin-bottom: 4mm; }
table.fields td { padding: 0.3mm 0; vertical-align: top; }
table.fields tr.gap td { height: 4mm; }
table.fields td.label { width: 42mm; }
table.fields td.colon { width: 6mm; }

table.grid { width: 100%; border-collapse: collapse; }
table.grid th, table.grid td { border: 0.6pt solid #000; padding: 1.2mm 2mm; text-align: center; vertical-align: middle; }
table.grid th { font-weight: normal; }

.results-table { margin-bottom: 3mm; font-size: 10pt; }
/* Water bath report (WBK72 template): bold column heads, readings tables per set point */
h2.plain { text-decoration: none; }
h3.bath-sp { margin: 5mm 0 1.5mm; font-weight: bold; }
table.bath { font-size: 10pt; margin-bottom: 2mm; }
table.bath th { font-weight: bold; padding: 1mm 1.5mm; }
table.bath td { padding: 0.9mm 1.5mm; }
/* Furnace report (MFJ46 template): one row per set point, then a Comments box */
table.furnace { font-size: 10pt; margin-bottom: 4mm; table-layout: fixed; width: 100%; }
table.furnace .nowrap { white-space: nowrap; }
table.furnace th { padding: 1mm 1.5mm; }
table.furnace td { padding: 1.5mm; }
.comments-box { border: 0.6pt solid #000; min-height: 45mm; padding: 2mm 3mm; margin-top: 4mm; font-size: 10pt; }
.comments-text { margin-top: 1.5mm; white-space: normal; }
.results-table th, .results-table td { padding: 0.6mm 2mm; }
.results-table .row-label { width: 26%; }

.data-block { margin-top: 6mm; }
table.data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11pt; }
table.data th, table.data td { border: 0.6pt solid #000; padding: 0.6mm 2mm; text-align: center; vertical-align: middle; }
table.data th { font-weight: normal; }
table.data th:nth-child(1), table.data td:nth-child(1) { width: 13%; }
table.data th:nth-child(2), table.data td:nth-child(2) { width: 50%; }
/* Summary table: separate, as wide as the Time + Reference columns (13% + 50% of the page width). */
table.data.summary { width: 63%; margin-top: 8mm; }
/* Vacuum oven readings pages (VOL98): no grid lines, boxed summary */
.vac-title { text-align: center; margin: 0 0 2mm; font-size: 11pt; }
table.vac-data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11pt; }
table.vac-data th, table.vac-data td { border: 0.6pt solid #000; padding: 0.6mm 2mm; text-align: center; vertical-align: middle; font-weight: normal; }
table.vac-data th:nth-child(1), table.vac-data td:nth-child(1) { width: 25%; }
table.vac-data th:nth-child(2), table.vac-data td:nth-child(2) { width: 25%; }
table.vac-summary { width: 50%; border-collapse: collapse; margin-top: 8mm; font-size: 11pt; }
table.vac-summary td { border: 0.6pt solid #000; padding: 0.4mm 2mm; }
table.vac-summary td:nth-child(2) { text-align: center; }
table.data.summary td:nth-child(1) { width: 20.6%; }
table.data.summary td:nth-child(2) { width: 79.4%; }
.hl { background: #ffff00; }

.cover { height: 100%; display: flex; flex-direction: column; }
.cover-bottom { margin-top: auto; padding-bottom: 6mm; }
.signatures { display: flex; justify-content: space-between; }
.signatures .who { width: 45%; }
.signatures .name { text-decoration: underline; }
.sign-off { margin-top: 6mm; }
/* Signature space above each name: same height signed or not, so the layout never moves. */
.sig-slot { position: relative; height: 16mm; display: flex; align-items: flex-end; }
.sig-slot .sig { max-height: 15mm; max-width: 60mm; object-fit: contain; }
.sign-off .sig-slot { width: 70mm; }
.sign-off .name { text-decoration: underline; }

.enquiries { margin-top: 12mm; font-size: 10pt; }

.cert { display: block; max-width: 100%; max-height: 240mm; margin: 0 auto; object-fit: contain; }

/* Screen only: toolbar and warnings */
.screen-only { font-family: "Segoe UI", Arial, sans-serif; }
.toolbar {
  position: sticky; top: 0; z-index: 1;
  background: #1f2937; color: #fff;
  padding: 10px 20px;
  display: flex; gap: 16px; align-items: center; flex-wrap: wrap;
}
.toolbar button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
.toolbar .tip { font-size: 13px; opacity: 0.85; }
.warnings { max-width: 210mm; margin: 12px auto 0; background: #fff7ed; border: 1px solid #f59e0b; padding: 10px 16px; font-size: 13px; }
.warnings h4 { margin: 0 0 6px; }
.warnings ul { margin: 0; padding-left: 18px; }
.no-warnings { max-width: 210mm; margin: 12px auto 0; background: #ecfdf5; border: 1px solid #10b981; padding: 8px 16px; font-size: 13px; }

.sign-box {
  width: 46mm; height: 15mm; box-sizing: border-box;
  display: flex; align-items: center; gap: 10px; padding: 0 12px;
  border: 1.5px dashed #0f8a3c; border-radius: 8px; background: #f0fdf4; color: #0b6b2e;
  font-family: "Segoe UI", Arial, sans-serif; font-size: 12px; line-height: 1.25; text-align: left; cursor: pointer;
}
.sign-box svg { flex: none; }
.sign-text { display: flex; flex-direction: column; min-width: 0; }
.sign-text b { font-weight: 600; font-size: 12.5px; }
.sign-text span { font-size: 11px; color: #166534; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sign-box:hover { background: #dcfce7; border-style: solid; }
.sign-box.off { border-color: #9ca3af; background: #f9fafb; color: #4b5563; cursor: default; font-size: 11px; width: 60mm; }
.sign-form { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; width: 66mm; font: 12px/1.3 sans-serif; }
.sign-form input { flex: 1 1 30mm; min-width: 0; padding: 4px 6px; border: 1px solid #16a34a; border-radius: 4px; font: inherit; }
.sign-form button { padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 4px; background: #fff; font: inherit; cursor: pointer; }
.sign-form button[type=submit] { background: #0f8a3c; border-color: #0f8a3c; color: #fff; }
.sign-msg { flex-basis: 100%; color: #b91c1c; }
.sig-remove { position: absolute; right: 0; top: 0; font-size: 11px; background: none; border: 0; color: #b91c1c; text-decoration: underline; cursor: pointer; padding: 0; white-space: nowrap; }

@media screen {
  body { background: #d1d5db; }
  .sheet { margin: 12px auto; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3); }
}

@media print {
  .screen-only { display: none !important; }
}
`;
