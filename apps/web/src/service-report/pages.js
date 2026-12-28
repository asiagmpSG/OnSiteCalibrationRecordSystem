/**
 * Service report pages, as on Word: separate A4 sheets on screen, the same sheets when printed.
 *
 * The page content flows as one piece (so typing, photos and tables work as usual). This works out
 * where each A4 sheet ends and pushes down any line, photo or table that would cross the end of a
 * sheet, to the top of the next sheet, under "Service Details / Comments (continued):". It returns
 * the boxes to draw: one closed box per sheet the "Service Details / Comments" box is on.
 * Job complete and the signatures move to the next sheet together if they don't fit.
 *
 * Sizes are CSS px (A4 = 794 x 1123 at 96 px per inch). Sheets follow each other with no gap, so the
 * screen and the printout are the same; the grey gap seen on screen is painted over the empty margins.
 */
export const SHEET = { width: 794, height: 1122, top: 40, bottom: 60, side: 52 };

/**
 * paper: the page (sheets are drawn from its top). box: the editable details box.
 * head: the "Service Details / Comments:" heading. after: Job complete + signatures.
 * zoom: how much the page is scaled on screen (phones).
 */
export function layoutPages({ paper, box, head, after, zoom = 1 }) {
  const pitch = SHEET.height;
  const base = paper.getBoundingClientRect().top;
  const y = (el) => (el.getBoundingClientRect().top - base) / zoom;
  const h = (el) => el.getBoundingClientRect().height / zoom;
  const pageOf = (top) => Math.max(0, Math.floor(top / pitch));
  const contentTop = (p) => p * pitch + SHEET.top;
  const contentBottom = (p) => p * pitch + SHEET.height - SHEET.bottom;
  const usable = SHEET.height - SHEET.top - SHEET.bottom;

  // Start from the natural layout.
  const blocks = [...box.children];
  for (const el of blocks) el.style.marginTop = '';
  after.style.marginTop = '';

  const headH = h(head);
  const padTop = parseFloat(getComputedStyle(box).paddingTop) || 0;
  const padBottom = parseFloat(getComputedStyle(box).paddingBottom) || 0;
  const firstPage = pageOf(y(head));
  // Where content may start on a sheet the box continues onto (under the repeated heading).
  const startOn = (p) => contentTop(p) + headH + padTop;

  const moveTo = (el, target) => {
    // Margins next to each other overlap, so check where it landed and correct once more.
    for (let k = 0; k < 3; k += 1) {
      const diff = target - y(el);
      if (Math.abs(diff) < 0.5) return;
      const margin = parseFloat(getComputedStyle(el).marginTop) || 0;
      el.style.marginTop = `${margin + diff}px`;
    }
  };

  for (const el of blocks) {
    const top = y(el);
    const height = h(el);
    const p = pageOf(top);
    if (p > firstPage && top < startOn(p) - 0.5) {
      // Landed in the top margin of a sheet (after something too tall to move): start under the heading.
      moveTo(el, startOn(p));
    } else if (top + height > contentBottom(p) + 0.5 && height <= usable - headH - padTop) {
      // Would cross the end of the sheet: the whole item goes to the next sheet.
      moveTo(el, startOn(p + 1));
    }
  }

  // The box on each sheet it is on, closed at the end of every sheet but the last.
  const boxTop = y(head);
  const boxBottom = y(box) + h(box);
  const lastPage = Math.max(firstPage, pageOf(boxBottom - padBottom - 1));
  const segments = [];
  for (let p = firstPage; p <= lastPage; p += 1) {
    segments.push({
      top: p === firstPage ? boxTop : contentTop(p),
      bottom: p === lastPage ? Math.min(boxBottom, contentBottom(p)) : contentBottom(p),
      continued: p !== firstPage,
    });
  }

  // Job complete + signatures stay together.
  const at = y(after);
  const ap = pageOf(at);
  if (ap > 0 && at < contentTop(ap) - 0.5) moveTo(after, contentTop(ap));
  else if (at + h(after) > contentBottom(ap) + 0.5) moveTo(after, contentTop(ap + 1));

  const pages = pageOf(y(after) + h(after) - 1) + 1;
  return { pages, segments, headH };
}
