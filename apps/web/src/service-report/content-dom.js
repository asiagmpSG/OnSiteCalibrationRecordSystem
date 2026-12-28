/**
 * Service report "Service Details / Comments": page content (editable in the browser) <-> plain data.
 * The data is what the server saves (see apps/api/src/modules/service-reports/content.js):
 *   { type: 'p', runs: [{ t, b, i, u }] } | { type: 'img', id, width, caption } | { type: 'table', rows: [[runs]], widths?, heights? }
 * width = % of the box (corner-dragged); widths = % per column; heights = px per row (null = as tall as the text).
 * Only text, bold / italic / underline, our own photos and tables survive the round trip:
 * anything else pasted or typed is reduced to its text.
 */

const BLOCK = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE']);

/** Runs of one piece of inline content, split into lines at <br> and block elements. */
function linesOf(node) {
  const lines = [[]];
  const newLine = () => { if (lines[lines.length - 1].length > 0) lines.push([]); };
  const walk = (n, style) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n.nodeValue.replace(/[\r\n]+/g, ' ');
      if (t) lines[lines.length - 1].push({ t, ...style });
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const tag = n.tagName;
    if (tag === 'BR') {
      // A <br> that ends a block is the browser's placeholder, not an extra line.
      const parent = n.parentNode;
      if (!n.nextSibling && (parent === node || BLOCK.has(parent?.tagName))) return;
      lines.push([]);
      return;
    }
    if (tag === 'FIGURE' || tag === 'TABLE' || tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE') return;
    const s = { ...style };
    const css = n.style ?? {};
    if (tag === 'B' || tag === 'STRONG' || Number(css.fontWeight) >= 600 || css.fontWeight === 'bold') s.b = true;
    if (tag === 'I' || tag === 'EM' || css.fontStyle === 'italic') s.i = true;
    if (tag === 'U' || String(css.textDecoration ?? '').includes('underline') || String(css.textDecorationLine ?? '').includes('underline')) s.u = true;
    const block = BLOCK.has(tag);
    if (block) newLine();
    for (const child of n.childNodes) walk(child, s);
    if (block) newLine();
  };
  for (const child of node.childNodes) walk(child, {});
  return lines.map(merge);
}

/** Joins neighbouring runs with the same style. */
function merge(runs) {
  const out = [];
  for (const r of runs) {
    const run = { t: r.t };
    if (r.b) run.b = true;
    if (r.i) run.i = true;
    if (r.u) run.u = true;
    const last = out[out.length - 1];
    if (last && !!last.b === !!run.b && !!last.i === !!run.i && !!last.u === !!run.u) last.t += run.t;
    else out.push(run);
  }
  return out;
}

const oneLine = (el) => linesOf(el).flatMap((line, i) => (i > 0 && line.length ? [{ t: ' ' }, ...line] : line));

/** The box's page content -> list of items. */
export function fromDom(box) {
  const blocks = [];
  let loose = null; // text typed straight into the box, outside a paragraph
  const flushLoose = () => {
    if (loose) linesOf(loose).forEach((runs) => blocks.push({ type: 'p', runs }));
    loose = null;
  };
  for (const child of [...box.childNodes]) {
    if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'FIGURE' && child.dataset.id) {
      flushLoose();
      const width = parseFloat(child.style.width) || 50;
      const caption = child.querySelector('figcaption');
      blocks.push({ type: 'img', id: child.dataset.id, width: Math.round(width * 10) / 10, caption: caption ? oneLine(caption) : [] });
    } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'TABLE') {
      flushLoose();
      const trs = [...child.querySelectorAll('tr')];
      const rows = trs.map((tr) => [...tr.children].map((cell) => oneLine(cell)));
      if (rows.length && rows.some((r) => r.length)) {
        const table = { type: 'table', rows };
        const widths = [...child.querySelectorAll('col')].map((c) => parseFloat(c.style.width));
        if (widths.length && widths.every((n) => n > 0)) table.widths = widths;
        const heights = trs.map((tr) => parseFloat(tr.style.height) || null);
        if (heights.some((n) => n)) table.heights = heights;
        blocks.push(table);
      }
    } else if (child.nodeType === Node.ELEMENT_NODE && BLOCK.has(child.tagName)) {
      flushLoose();
      // A paragraph may hold a pasted table or photo deeper down: keep only its text.
      linesOf(child).forEach((runs) => blocks.push({ type: 'p', runs }));
    } else {
      if (!loose) loose = document.createElement('span');
      loose.appendChild(child.cloneNode(true));
    }
  }
  flushLoose();
  // Drop blank lines at the end (keep one so the box isn't empty).
  while (blocks.length > 1 && blocks[blocks.length - 1].type === 'p' && blocks[blocks.length - 1].runs.length === 0) blocks.pop();
  return blocks;
}

function runsToNodes(runs, parent) {
  for (const r of runs) {
    let node = document.createTextNode(r.t);
    if (r.u) { const u = document.createElement('u'); u.appendChild(node); node = u; }
    if (r.i) { const i = document.createElement('i'); i.appendChild(node); node = i; }
    if (r.b) { const b = document.createElement('b'); b.appendChild(node); node = b; }
    parent.appendChild(node);
  }
  if (runs.length === 0) parent.appendChild(document.createElement('br'));
}

const OLD_SIZES = { small: 25, half: 50, full: 100 };

export function photoNode(id, src, width = 50, caption = []) {
  const fig = document.createElement('figure');
  fig.className = 'sr-photo';
  fig.style.width = `${width}%`;
  fig.contentEditable = 'false';
  fig.dataset.id = id;
  const img = document.createElement('img');
  img.src = src;
  img.alt = 'Photo';
  img.draggable = false;
  const cap = document.createElement('figcaption');
  cap.contentEditable = 'true';
  cap.dataset.placeholder = 'Caption (optional)';
  runsToNodes(caption, cap);
  if (caption.length === 0) cap.innerHTML = '';
  fig.append(img, cap);
  return fig;
}

/** Makes the table's column widths match its number of columns (equal widths when they don't). */
export function syncColumns(table, widths) {
  const cols = Math.max(1, ...[...table.querySelectorAll('tr')].map((tr) => tr.children.length));
  let group = table.querySelector('colgroup');
  if (!group) { group = document.createElement('colgroup'); table.prepend(group); }
  const now = widths ?? [...group.children].map((c) => parseFloat(c.style.width));
  const ok = now.length === cols && now.every((n) => n > 0);
  const sum = ok ? now.reduce((a, b) => a + b, 0) : 0;
  group.replaceChildren(...Array.from({ length: cols }, (_, i) => {
    const col = document.createElement('col');
    col.style.width = `${ok ? (now[i] / sum) * 100 : 100 / cols}%`;
    return col;
  }));
}

export function tableNode(rows, widths, heights) {
  const table = document.createElement('table');
  table.className = 'sr-table';
  const tbody = document.createElement('tbody');
  rows.forEach((row, r) => {
    const tr = document.createElement('tr');
    if (heights?.[r]) tr.style.height = `${heights[r]}px`;
    for (const cell of row) {
      const td = document.createElement('td');
      runsToNodes(cell, td);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  syncColumns(table, widths);
  return table;
}

export function paragraphNode(runs = []) {
  const p = document.createElement('p');
  runsToNodes(runs, p);
  return p;
}

/** List of items -> the box's page content. */
export function toDom(box, blocks, imageSrc) {
  box.replaceChildren();
  for (const block of blocks) {
    if (block.type === 'img') box.appendChild(photoNode(block.id, imageSrc(block.id), block.width ?? OLD_SIZES[block.size] ?? 50, block.caption));
    else if (block.type === 'table') box.appendChild(tableNode(block.rows, block.widths, block.heights));
    else box.appendChild(paragraphNode(block.runs));
  }
  if (!box.lastChild || box.lastChild.tagName !== 'P') box.appendChild(paragraphNode());
}
