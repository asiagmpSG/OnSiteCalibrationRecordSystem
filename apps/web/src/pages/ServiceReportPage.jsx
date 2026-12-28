import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { fromDom, toDom, photoNode, tableNode, paragraphNode, syncColumns } from '../service-report/content-dom.js';
import { SHEET, layoutPages } from '../service-report/pages.js';
import { PlusIcon, FileIcon, ArrowLeftIcon } from '../components/icons.jsx';

/**
 * Service report of a job, edited straight on the page in the Word layout (user decisions, 28 Dec 2026;
 * layout from SR251229P / SR260722ZX). The app writes the first draft from the job; after that
 * everything is the engineer's: header cells, Service No., the Service Details / Comments box (text,
 * bold / italic / underline, photos, tables), Job complete and the date. Saves by itself. The engineer
 * signs with their password; "Approved by" stays empty for the customer. Print / PDF prints the page.
 * Pages show as separate A4 sheets; the details box is closed at the end of each sheet and carries on
 * under "Service Details / Comments (continued):". Photos are dragged to move and resized by their
 * corners; table columns and rows are resized by dragging their lines.
 */

// Header lines as on the Asia GMP service report.
const COMPANY_LINES = [
  '6 Ubi Road 1 #06-13 Wintech Centre Singapore 408726',
  'Office: +65 6742 4912 Tech Support: +65 8885 7925',
];
const COMPANY_EMAIL = 'customercare@asiagmp.com.sg';

const ROWS = [
  ['organization', 'Customer Organization:'],
  ['customerName', 'Customer Name:'],
  ['address', 'Customer Address:'],
  ['servicedBy', 'Serviced By:'],
  ['serviceDate', 'Service Date:'],
  ['jobNo', 'Job No.:'],
  ['quotationNo', 'Quotation No.:'],
  ['poNo', 'Customer PO No.:'],
];
const SAVE_DELAY = 1200;
const MIN_PHOTO = 15; // % of the box
const MIN_COL = 24; // px
const EDGE = 5; // px from a table line that starts a resize

export default function ServiceReportPage({ jobId }) {
  const [job, setJob] = useState(null);
  const [me, setMe] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [jobComplete, setJobComplete] = useState(true);
  const [photo, setPhoto] = useState(null); // selected photo element
  const [cell, setCell] = useState(null); // table cell holding the cursor
  const [signing, setSigning] = useState(false);
  const [password, setPassword] = useState('');
  const [layout, setLayout] = useState({ pages: 1, segments: [], headH: 28 });
  const [boxFocus, setBoxFocus] = useState(false);
  const [drop, setDrop] = useState(null); // where a dragged photo will land
  const [photoPct, setPhotoPct] = useState(null); // size shown while resizing a photo
  const [, setTick] = useState(0); // redraws the handles while dragging

  const paperRef = useRef(null);
  const boxRef = useRef(null);
  const fieldRefs = useRef({});
  const rangeRef = useRef(null); // last cursor position inside the box
  const timerRef = useRef(null);
  const fileRef = useRef(null);
  const jobCompleteRef = useRef(true);
  const stageRef = useRef(null);
  const headRef = useRef(null);
  const afterRef = useRef(null);
  const zoomRef = useRef(1);
  const rafRef = useRef(0);
  const hoverRef = useRef(null); // table line under the mouse
  const printRef = useRef(null);

  const signed = Boolean(report?.signature);
  const imageSrc = useCallback((id) => api.servicePhotoUrl(jobId, id), [jobId]);

  // Load the job, who is logged in, and the report (saved, or the first draft from the job).
  useEffect(() => {
    Promise.all([api.getJob(jobId), api.me(), api.getServiceReport(jobId)])
      .then(([j, user, r]) => { setJob(j); setMe(user); setReport(r); setJobComplete(r.jobComplete); jobCompleteRef.current = r.jobComplete; })
      .catch((e) => setError(e.message));
  }, [jobId]);

  // Fill the page once the report is loaded (the page content is then left to the browser while editing).
  const loadedFor = useRef(null);
  useEffect(() => {
    if (!report || !boxRef.current || loadedFor.current === report) return;
    loadedFor.current = report;
    toDom(boxRef.current, report.details, imageSrc);
    for (const [key, el] of Object.entries(fieldRefs.current)) if (el) el.textContent = report.fields[key] ?? '';
    relayout();
  }, [report, imageSrc]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Sheets ----

  function doLayout() {
    const paper = paperRef.current;
    if (!paper || !boxRef.current || !headRef.current || !afterRef.current || paper.hidden) return;
    const next = layoutPages({ paper, box: boxRef.current, head: headRef.current, after: afterRef.current, zoom: zoomRef.current });
    setLayout((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }
  function relayout() {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => doLayout());
  }

  // Phones: the whole sheet is scaled down to fit the screen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const fit = () => {
      const z = Math.min(1, stage.clientWidth / SHEET.width) || 1;
      zoomRef.current = z;
      if (paperRef.current) paperRef.current.style.zoom = String(z);
      relayout();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    fit();
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Printing: each sheet is copied onto its own A4 page exactly as it shows on screen
  // (the browser's own page breaks would not keep the pushed-down items in place).
  function buildPrint() {
    const paper = paperRef.current;
    const host = printRef.current;
    if (!paper || !host) return;
    const sheets = paper.querySelectorAll('.sr-sheet').length || 1;
    host.replaceChildren();
    for (let k = 0; k < sheets; k += 1) {
      const page = document.createElement('div');
      page.className = 'sr-print-page';
      const copy = paper.cloneNode(true);
      copy.removeAttribute('hidden');
      copy.style.zoom = '1';
      copy.style.top = `${-k * SHEET.height}px`;
      copy.querySelectorAll('.no-print, .sr-gapband').forEach((n) => n.remove());
      copy.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
      page.appendChild(copy);
      host.appendChild(page);
    }
  }
  useEffect(() => {
    const before = () => buildPrint();
    const afterPrint = () => printRef.current?.replaceChildren();
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', afterPrint);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', afterPrint); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Things that change the height of Job complete / signatures.
  useEffect(() => { relayout(); }, [report, signing, jobComplete]); // eslint-disable-line react-hooks/exhaustive-deps

  // Photos change height when they finish loading.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onLoad = (e) => { if (e.target.tagName === 'IMG') relayout(); };
    box.addEventListener('load', onLoad, true);
    return () => box.removeEventListener('load', onLoad, true);
  }, [report]); // eslint-disable-line react-hooks/exhaustive-deps

  const collect = () => ({
    fields: Object.fromEntries(Object.entries(fieldRefs.current).map(([k, el]) => [k, el ? el.innerText.replace(/\s+/g, ' ').trim() : ''])),
    details: fromDom(boxRef.current),
    jobComplete: jobCompleteRef.current,
  });

  const save = useCallback(async () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (!boxRef.current) return;
    setStatus('Saving…');
    try {
      const saved = await api.saveServiceReport(jobId, collect());
      loadedFor.current = saved; // keep what is on the page; don't redraw it
      setReport(saved);
      setStatus('Saved');
      setError('');
    } catch (e) {
      setStatus('Not saved');
      setError(e.message);
    }
  }, [jobId]);

  const changed = () => {
    relayout();
    if (signed) return;
    setStatus('Unsaved changes');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, SAVE_DELAY);
  };

  // Save before leaving the page; warn if that can't happen in time.
  useEffect(() => {
    const warn = (e) => { if (timerRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); if (timerRef.current) save(); };
  }, [save]);

  // Remember the cursor inside the box (photos and tables go there) and which table cell holds it.
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      if (!sel.rangeCount || !boxRef.current) return;
      const range = sel.getRangeAt(0);
      if (!boxRef.current.contains(range.startContainer)) { setCell(null); return; }
      rangeRef.current = range.cloneRange();
      const node = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
      const td = node?.closest('td, th');
      setCell(td && boxRef.current.contains(td) && td.closest('table.sr-table') ? td : null);
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  // ---- Editing helpers ----

  /** The top-level item of the box holding the cursor (new photos and tables go after it). */
  function currentBlock() {
    const box = boxRef.current;
    let node = rangeRef.current?.startContainer;
    if (!node || !box.contains(node)) return box.lastChild;
    while (node && node.parentNode !== box) node = node.parentNode;
    return node ?? box.lastChild;
  }
  function insertAfterCursor(node) {
    const box = boxRef.current;
    const after = currentBlock();
    // An empty line where the cursor is gets replaced by the new item.
    if (after && after.tagName === 'P' && after.textContent.trim() === '') box.replaceChild(node, after);
    else if (after && after.nextSibling) box.insertBefore(node, after.nextSibling);
    else box.appendChild(node);
    // Always a line after it to carry on typing.
    if (!node.nextSibling || node.nextSibling.tagName !== 'P') box.insertBefore(paragraphNode(), node.nextSibling);
    const range = document.createRange();
    range.setStart(node.nextSibling, 0);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    changed();
  }

  const format = (command) => (e) => {
    e.preventDefault(); // keep the selection in the page
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(command);
    changed();
  };

  async function addPhoto(file) {
    if (!file) return;
    setStatus('Adding photo…');
    try {
      const { id } = await api.addServicePhoto(jobId, file);
      insertAfterCursor(photoNode(id, imageSrc(id)));
    } catch (e) {
      setError(e.message);
      setStatus('');
    }
  }

  function addTable() {
    insertAfterCursor(tableNode([[[], [], []], [[], [], []]]));
  }

  function removePhoto() {
    photo.remove();
    setPhoto(null);
    changed();
  }

  function tableAction(action) {
    const table = cell.closest('table');
    const tr = cell.parentElement;
    const col = [...tr.children].indexOf(cell);
    const rows = [...table.querySelectorAll('tr')];
    const widths = [...table.querySelectorAll('col')].map((c) => parseFloat(c.style.width));
    const emptyCell = () => { const td = document.createElement('td'); td.appendChild(document.createElement('br')); return td; };
    if (action === 'addRow') {
      const row = document.createElement('tr');
      for (let i = 0; i < tr.children.length; i += 1) row.appendChild(emptyCell());
      tr.after(row);
    } else if (action === 'addCol') {
      rows.forEach((r) => { const c = r.children[col]; c ? c.after(emptyCell()) : r.appendChild(emptyCell()); });
      // The new column takes half the width of the one it was added next to.
      if (widths[col]) { widths.splice(col + 1, 0, widths[col] / 2); widths[col] /= 2; }
      syncColumns(table, widths);
    } else if (action === 'delRow') {
      if (rows.length === 1) table.remove(); else tr.remove();
      setCell(null);
    } else if (action === 'delCol') {
      if (tr.children.length === 1) table.remove();
      else {
        rows.forEach((r) => r.children[col]?.remove());
        // Its width goes to the column next to it.
        if (widths.length > 1 && widths[col]) { const w = widths.splice(col, 1)[0]; widths[Math.min(col, widths.length - 1)] += w; }
        syncColumns(table, widths);
      }
      setCell(null);
    } else if (action === 'remove') {
      table.remove();
      setCell(null);
    }
    if (boxRef.current.childNodes.length === 0) boxRef.current.appendChild(paragraphNode());
    changed();
  }

  // ---- Dragging: photos and table lines ----

  /** Position and size of an element inside the page, in the page's own px (not scaled). */
  function rel(el) {
    const p = paperRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const z = zoomRef.current;
    return { x: (r.left - p.left) / z, y: (r.top - p.top) / z, w: r.width / z, h: r.height / z };
  }
  /** Width the box gives to photos (inside its padding). */
  function boxInner() {
    const cs = getComputedStyle(boxRef.current);
    return rel(boxRef.current).w - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  }
  /** Follows the mouse / finger until it is let go. */
  function follow(onMove, onUp) {
    const move = (e) => onMove(e);
    const up = (e) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      onUp?.(e);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // Corner handles: drag to resize the selected photo (it keeps its shape; 15% to the full width).
  function startPhotoResize(e, corner) {
    if (!photo) return;
    e.preventDefault();
    e.stopPropagation();
    const img = photo.querySelector('img');
    const startX = e.clientX;
    const startW = rel(img).w;
    const inner = boxInner();
    const sign = corner.includes('e') ? 1 : -1;
    follow((ev) => {
      const w = Math.min(inner, Math.max((inner * MIN_PHOTO) / 100, startW + (sign * (ev.clientX - startX)) / zoomRef.current));
      const pct = Math.round((w / inner) * 1000) / 10;
      photo.style.width = `${pct}%`;
      setPhotoPct(Math.round(pct));
      setTick((t) => t + 1);
    }, () => {
      setPhotoPct(null);
      changed();
    });
  }

  // Photo: press and drag to move it between the lines (a green line shows where it lands).
  function startPhotoMove(e, fig) {
    e.preventDefault();
    const box = boxRef.current;
    const sx = e.clientX;
    const sy = e.clientY;
    let moving = false;
    let target = null;
    const where = (ev) => {
      const p = paperRef.current.getBoundingClientRect();
      const py = (ev.clientY - p.top) / zoomRef.current;
      const items = [...box.children].filter((c) => c !== fig);
      const before = items.find((c) => { const r = rel(c); return r.y + r.h / 2 > py; }) ?? null;
      const last = items[items.length - 1];
      const lineY = before ? rel(before).y - 4 : last ? rel(last).y + rel(last).h + 2 : rel(box).y;
      return { before, y: lineY };
    };
    follow((ev) => {
      if (!moving && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      moving = true;
      target = where(ev);
      const b = rel(box);
      setDrop({ y: target.y, x: b.x + 10, w: b.w - 20 });
    }, () => {
      setDrop(null);
      if (!moving || !target) return;
      box.insertBefore(fig, target.before);
      // Always a line after a photo to carry on typing.
      if (!fig.nextSibling || fig.nextSibling.tagName !== 'P') box.insertBefore(paragraphNode(), fig.nextSibling);
      setPhoto(fig);
      changed();
    });
  }

  // Table lines: the cursor changes near a line between columns or under a row.
  function tableLineAt(e) {
    const td = e.target.closest?.('td');
    const table = td?.closest('table.sr-table');
    if (!td || !table || !boxRef.current.contains(table)) return null;
    const r = td.getBoundingClientRect();
    const tr = td.parentElement;
    const i = [...tr.children].indexOf(td);
    const cols = tr.children.length;
    if (r.right - e.clientX <= EDGE && i < cols - 1) return { kind: 'col', table, i };
    if (e.clientX - r.left <= EDGE && i > 0) return { kind: 'col', table, i: i - 1 };
    if (r.bottom - e.clientY <= EDGE) return { kind: 'row', table, tr };
    return null;
  }
  function onBoxPointerMove(e) {
    if (!editable || e.buttons) return;
    const line = tableLineAt(e);
    if (hoverRef.current && hoverRef.current.table !== line?.table) hoverRef.current.table.style.cursor = '';
    hoverRef.current = line;
    if (line) line.table.style.cursor = line.kind === 'col' ? 'col-resize' : 'row-resize';
  }
  function onBoxPointerDown(e) {
    if (!editable || e.button !== 0) return;
    const img = e.target.closest?.('figure.sr-photo > img');
    if (img) { startPhotoMove(e, img.parentElement); return; }
    const line = e.pointerType === 'mouse' ? tableLineAt(e) : null;
    if (!line) return;
    e.preventDefault();
    const z = zoomRef.current;
    if (line.kind === 'col') {
      const cols = [...line.table.querySelectorAll('col')];
      const tw = rel(line.table).w;
      const start = cols.map((c) => (parseFloat(c.style.width) / 100) * tw);
      const sx = e.clientX;
      const pair = start[line.i] + start[line.i + 1];
      follow((ev) => {
        const a = Math.min(pair - MIN_COL, Math.max(MIN_COL, start[line.i] + (ev.clientX - sx) / z));
        cols[line.i].style.width = `${(a / tw) * 100}%`;
        cols[line.i + 1].style.width = `${((pair - a) / tw) * 100}%`;
        setTick((t) => t + 1);
      }, () => changed());
    } else {
      const startH = rel(line.tr).h;
      const sy = e.clientY;
      follow((ev) => {
        // The row never gets shorter than its text (the table keeps it at least that tall).
        line.tr.style.height = `${Math.max(16, Math.round(startH + (ev.clientY - sy) / z))}px`;
        setTick((t) => t + 1);
      }, () => changed());
    }
  }
  function onBoxMouseDown(e) {
    // Don't put the cursor in a cell when grabbing a table line or a photo.
    if (hoverRef.current || e.target.closest?.('figure.sr-photo > img')) e.preventDefault();
  }

  // Clicking a photo selects it; clicking elsewhere drops the selection.
  function onBoxClick(e) {
    const fig = e.target.closest?.('figure.sr-photo');
    setPhoto(fig && !e.target.closest('figcaption') ? fig : null);
  }

  // Only plain text comes in on paste (no outside formatting, scripts or pictures).
  function onPaste(e) {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  function onKeyDown(e) {
    // Enter in a one-line header cell or a caption just moves on.
    if (e.key === 'Enter' && (e.target.dataset?.oneLine === 'true' || e.target.tagName === 'FIGCAPTION')) {
      e.preventDefault();
      e.target.blur();
    }
  }

  function toggleComplete(value) {
    if (signed) return;
    setJobComplete(value);
    jobCompleteRef.current = value;
    changed();
  }

  async function sign(e) {
    e.preventDefault();
    if (timerRef.current) await save();
    try {
      const r = await api.signServiceReport(jobId, password);
      loadedFor.current = r;
      setReport(r);
      setSigning(false);
      setPassword('');
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }
  async function unsign() {
    try {
      const r = await api.unsignServiceReport(jobId);
      loadedFor.current = r;
      setReport(r);
    } catch (err) {
      setError(err.message);
    }
  }

  // Where the selected photo / table is, for its handles and buttons.
  const editable = report && !signed;
  const photoImg = photo && boxRef.current?.contains(photo) && paperRef.current ? photo.querySelector('img') : null;
  const photoBox = photoImg ? rel(photoImg) : null;
  const table = cell?.closest('table');
  const tableBox = table && boxRef.current?.contains(table) && paperRef.current ? rel(table) : null;
  const pitch = SHEET.height;
  const field = (key, oneLine = true) => (
    <span
      ref={(el) => { fieldRefs.current[key] = el; }}
      className="sr-field"
      contentEditable={editable ? 'true' : 'false'}
      suppressContentEditableWarning
      data-one-line={oneLine ? 'true' : 'false'}
      onInput={changed}
      onBlur={() => timerRef.current && save()}
    />
  );
  const isEngineer = me && job && me.employeeId && me.employeeId === job.engineerId;

  return (
    <div className="sr-page">
      <div className="crumbs no-print"><a href="#/jobs">Jobs</a> / <a href={`#/jobs/${jobId}/report`}>{job ? `${job.equipment.name}${job.equipment.tag ? ` ${job.equipment.tag}` : ''}` : 'Job'}</a> / Service report</div>
      <div className="page-head no-print">
        <h1>Service report</h1>
        <span className="spacer" />
        <a className="button with-icon" href={`#/jobs/${jobId}/report`}><ArrowLeftIcon /> Back to the job</a>
      </div>

      <div className="sr-toolbar no-print">
        <button type="button" className="sr-tool" title="Bold (selected text)" disabled={!editable} onMouseDown={format('bold')}><b>B</b></button>
        <button type="button" className="sr-tool" title="Italic (selected text)" disabled={!editable} onMouseDown={format('italic')}><i>I</i></button>
        <button type="button" className="sr-tool" title="Underline (selected text)" disabled={!editable} onMouseDown={format('underline')}><u>U</u></button>
        <span className="sr-sep" />
        <button type="button" className="add with-icon" disabled={!editable} onMouseDown={(e) => e.preventDefault()} onClick={() => fileRef.current?.click()}><PlusIcon /> Photo</button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { addPhoto(e.target.files[0]); e.target.value = ''; }} />
        <button type="button" className="add with-icon" disabled={!editable} onMouseDown={(e) => e.preventDefault()} onClick={addTable}><PlusIcon /> Table</button>
        <span className="spacer" />
        <span className="muted small">{signed ? 'Signed: remove the signature to edit' : status}</span>
        <button type="button" className="with-icon" onClick={async () => { if (timerRef.current) await save(); setPhoto(null); setCell(null); setTimeout(() => { buildPrint(); window.print(); }, 50); }}><FileIcon /> Print / PDF</button>
      </div>
      <ErrorBox message={error} />
      {!report && !error && <p className="muted">Loading…</p>}

      <div className="sr-stage" ref={stageRef}>
      <div
        className={`sr-paper${editable ? ' editing' : ''}${boxFocus && editable ? ' focus' : ''}`}
        ref={paperRef}
        hidden={!report}
        style={{ height: layout.pages * pitch }}
      >
        {/* The A4 sheets, behind the content. */}
        {Array.from({ length: layout.pages }, (_, p) => (
          <div key={p} className="sr-sheet" style={{ top: p * pitch, height: SHEET.height }}>
            <div className="sr-pageno">Page {p + 1} of {layout.pages}</div>
          </div>
        ))}
        {/* The grey gap between sheets on screen (over the empty margins; not printed). */}
        {Array.from({ length: layout.pages - 1 }, (_, p) => (
          <div key={p} className="sr-gapband" style={{ top: (p + 1) * pitch - 11 }} />
        ))}
        {/* The Service Details / Comments box, closed at the end of each sheet. */}
        {layout.segments.map((seg, i) => (
          <div key={i} className="sr-seg" style={{ top: seg.top, height: Math.max(0, seg.bottom - seg.top), left: SHEET.side, right: SHEET.side }}>
            {seg.continued && <div className="sr-seg-head" style={{ height: layout.headH }}>Service Details / Comments (continued):</div>}
            <div className="sr-seg-fill" style={{ top: layout.headH + 4 }} />
          </div>
        ))}

        <div className="sr-flow" style={{ padding: `${SHEET.top}px ${SHEET.side}px 0` }} onKeyDown={onKeyDown}>
          <div className="sr-head">
            <img src="/api/assets/agmp-logo.png" alt="Asia GMP" />
            <div>{COMPANY_LINES.map((l) => <div key={l}>{l}</div>)}<div>Email: <u className="sr-mail">{COMPANY_EMAIL}</u></div></div>
          </div>
          <div className="sr-titlerow">
            <b>Service No.: {field('serviceNo')}</b>
            <h1>Service Report</h1>
          </div>
          <table className="sr-grid sr-info">
            <tbody>
              {ROWS.map(([key, label]) => <tr key={key}><th>{label}</th><td>{field(key)}</td></tr>)}
            </tbody>
          </table>

          <div className="sr-box">
            <div className="sr-box-head" ref={headRef}>Service Details / Comments:</div>
            <div
              ref={boxRef}
              className="sr-details"
              contentEditable={editable ? 'true' : 'false'}
              suppressContentEditableWarning
              onInput={changed}
              onPaste={onPaste}
              onClick={onBoxClick}
              onPointerMove={onBoxPointerMove}
              onPointerDown={onBoxPointerDown}
              onMouseDown={onBoxMouseDown}
              onFocus={() => { setBoxFocus(true); document.execCommand('defaultParagraphSeparator', false, 'p'); }}
              onBlur={() => { setBoxFocus(false); if (timerRef.current) save(); }}
            />
          </div>

          <div className="sr-after" ref={afterRef}>
            <div className="sr-complete">
              <b>Job complete: <button type="button" className={`sr-yn${jobComplete ? ' on' : ''}`} disabled={!editable} onClick={() => toggleComplete(true)}>Yes</button> / <button type="button" className={`sr-yn${!jobComplete ? ' on' : ''}`} disabled={!editable} onClick={() => toggleComplete(false)}>No</button></b>
            </div>

            <table className="sr-grid sr-sign">
              <tbody>
                <tr>
                  <td>
                    <b>Serviced by:</b>
                    <div className="sr-sigbox">
                      {signed && <img src={`/api/employees/${encodeURIComponent(report.signature.employeeId)}/signatures/${encodeURIComponent(report.signature.storedName)}`} alt="Signature" />}
                      {!signed && isEngineer && !signing && <button type="button" className="sr-signbtn no-print" onClick={() => setSigning(true)}>Click to sign</button>}
                      {!signed && !isEngineer && report && <span className="muted small no-print">Waiting for {report.fields.servicedBy || 'the engineer'} to sign</span>}
                      {signing && (
                        <form className="sign-form no-print" onSubmit={sign}>
                          <input type="password" autoFocus placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password to sign" />
                          <button type="submit" className="primary small">Sign</button>
                          <button type="button" className="small" onClick={() => { setSigning(false); setPassword(''); }}>Cancel</button>
                        </form>
                      )}
                    </div>
                    <div>{signed ? report.signature.name : report?.fields.servicedBy}</div>
                    {signed && <button type="button" className="small no-print" onClick={unsign}>Remove signature</button>}
                  </td>
                  <td><b>Approved by:</b></td>
                </tr>
                <tr>
                  <td><b>Date: {field('date')}</b></td>
                  <td><b>Date:</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {photoBox && editable && (
          <>
            <div className="sr-photo-frame no-print" style={{ top: photoBox.y, left: photoBox.x, width: photoBox.w, height: photoBox.h }}>
              {['nw', 'ne', 'sw', 'se'].map((c) => (
                <span key={c} className={`sr-handle ${c}`} onPointerDown={(e) => startPhotoResize(e, c)} title="Drag to resize" />
              ))}
              {photoPct !== null && <span className="sr-size-tip">{photoPct}% of the box width</span>}
            </div>
            <div className="sr-float no-print" style={{ top: photoBox.y + 8, left: photoBox.x + 8 }} onMouseDown={(e) => e.preventDefault()}>
              <button type="button" onClick={removePhoto}>Remove</button>
            </div>
          </>
        )}
        {tableBox && editable && (
          <div className="sr-float no-print" style={{ top: tableBox.y - 38, left: tableBox.x }} onMouseDown={(e) => e.preventDefault()}>
            <button type="button" onClick={() => tableAction('addRow')}>+ Row</button>
            <button type="button" onClick={() => tableAction('addCol')}>+ Column</button>
            <button type="button" onClick={() => tableAction('delRow')}>− Row</button>
            <button type="button" onClick={() => tableAction('delCol')}>− Column</button>
            <button type="button" onClick={() => tableAction('remove')}>Remove table</button>
          </div>
        )}
        {drop && <div className="sr-drop no-print" style={{ top: drop.y, left: drop.x, width: drop.w }} />}
      </div>
      </div>
      <div className="sr-print" ref={printRef} />
    </div>
  );
}
