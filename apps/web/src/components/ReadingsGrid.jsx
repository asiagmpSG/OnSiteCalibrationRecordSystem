import { useEffect, useRef, useState } from 'react';
import { PlusIcon, TrashIcon, ClearIcon, ClockIcon } from './icons.jsx';

/*
 * Spreadsheet-style entry of readings: one row per reading, Time and Reading columns.
 *  - Enter / ↓ moves down a column; at the last row Enter adds a row.
 *  - A new row's time is the previous time + the recording interval (10 min by default).
 *  - Paste from Excel: two columns (time, reading) or one column fill down from the cell.
 *  - "Seconds" shows times as hh:mm:ss instead of hh:mm.
 * Checks here only mark cells that cannot be read; the server checks everything again.
 */

const TIME = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i;
const NUMBER = /^[+-]?\d+(\.\d+)?$/;

/** "9:05", "09:05:30", "1:05:30 PM" -> "09:05:00" / "09:05:30" / "13:05:30"; null if not a time. */
function normaliseTime(text) {
  const m = TIME.exec(text.trim());
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3] ?? 0);
  const ampm = m[4]?.toLowerCase();
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
  }
  if (h > 23 || min > 59 || s > 59) return null;
  return [h, min, s].map((n) => String(n).padStart(2, '0')).join(':');
}

const show = (hms, seconds) => (seconds ? hms : hms.slice(0, 5));

function addSeconds(hms, add) {
  const [h, m, s] = hms.split(':').map(Number);
  const t = (((h * 3600 + m * 60 + s + add) % 86400) + 86400) % 86400;
  return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

const emptyRow = () => ({ time: '', value: '' });
const isBlank = (r) => r.time.trim() === '' && r.value.trim() === '';

export default function ReadingsGrid({ initialRows, initialDate, intervalSeconds = 600, hasData, onSave }) {
  const startRows = initialRows?.length ? initialRows.map((r) => ({ time: r.time, value: r.value })) : [emptyRow()];
  const [rows, setRows] = useState(startRows);
  const [seconds, setSeconds] = useState(() => startRows.some((r) => {
    const t = normaliseTime(r.time);
    return t && !t.endsWith(':00');
  }));
  const [date, setDate] = useState(initialDate ?? '');
  const [busy, setBusy] = useState(false);
  const cells = useRef({});
  const [focus, setFocus] = useState(null);

  useEffect(() => {
    if (!focus) return;
    cells.current[`${focus.row}-${focus.col}`]?.focus();
    setFocus(null);
  }, [focus]);

  const timeOk = (r) => r.time.trim() === '' ? isBlank(r) : normaliseTime(r.time) !== null;
  const valueOk = (r) => r.value.trim() === '' ? isBlank(r) : NUMBER.test(r.value.trim());
  const filled = rows.filter((r) => !isBlank(r));
  const allOk = filled.length > 0 && rows.every((r) => timeOk(r) && valueOk(r));
  // Seconds can only be hidden when every time is on the minute, so nothing is lost.
  const canHideSeconds = rows.every((r) => {
    const t = normaliseTime(r.time);
    return !t || t.endsWith(':00');
  });

  function setCell(index, field, text) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, [field]: text } : r)));
  }

  /** A new row: time = last valid time + interval. */
  function nextRow(rs) {
    const last = [...rs].reverse().map((r) => normaliseTime(r.time)).find(Boolean);
    return { time: last ? show(addSeconds(last, intervalSeconds), seconds) : '', value: '' };
  }

  function addRow() {
    setRows((rs) => [...rs, nextRow(rs)]);
    setFocus({ row: rows.length, col: 1 });
  }

  function removeRow(index) {
    setRows((rs) => (rs.length === 1 ? [emptyRow()] : rs.filter((_, i) => i !== index)));
  }

  function clearAll() {
    if (window.confirm('Clear all typed readings?')) setRows([emptyRow()]);
  }

  function toggleSeconds() {
    const next = !seconds;
    setSeconds(next);
    setRows((rs) => rs.map((r) => {
      const t = normaliseTime(r.time);
      return t ? { ...r, time: show(t, next) } : r;
    }));
  }

  function tidyTime(index) {
    const t = normaliseTime(rows[index].time);
    if (t) setCell(index, 'time', show(t, seconds));
  }

  function onKeyDown(e, index, col) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (index === rows.length - 1) {
        if (isBlank(rows[index])) return;
        setRows((rs) => [...rs, nextRow(rs)]);
      }
      setFocus({ row: index + 1, col });
    } else if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      setFocus({ row: index - 1, col });
    }
  }

  /** Paste several cells from Excel: fills down from this cell, adding rows as needed. */
  function onPaste(e, index, col) {
    const text = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(text.trim())) return; // a single value: normal paste
    e.preventDefault();
    const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
    setRows((rs) => {
      const out = [...rs];
      lines.forEach((line, i) => {
        const parts = line.split('\t').map((p) => p.trim());
        const at = index + i;
        const row = { ...(out[at] ?? emptyRow()) };
        if (col === 0 && parts.length >= 2) {
          const t = normaliseTime(parts[0]);
          row.time = t ? show(t, seconds || !t.endsWith(':00')) : parts[0];
          row.value = parts[1];
        } else if (col === 0) {
          const t = normaliseTime(parts[0]);
          row.time = t ? show(t, seconds || !t.endsWith(':00')) : parts[0];
        } else {
          row.value = parts[0];
        }
        out[at] = row;
      });
      return out;
    });
    if (lines.some((l) => /:\d{2}:\d{2}/.test(l) && !/:\d{2}:00\b/.test(l))) setSeconds(true);
  }

  async function save() {
    setBusy(true);
    await onSave(date, filled.map((r) => ({ time: normaliseTime(r.time), value: r.value.trim() })));
    setBusy(false);
  }

  const firstTime = filled.map((r) => normaliseTime(r.time)).find(Boolean);
  const lastTime = [...filled].reverse().map((r) => normaliseTime(r.time)).find(Boolean);

  return (
    <div className="grid-entry">
      <div className="grid-toolbar">
        <label className="inline-label">
          First reading on
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <span className="spacer" />
        <button
          type="button"
          className={`icon-toggle ${seconds ? 'on' : ''}`}
          onClick={toggleSeconds}
          disabled={seconds && !canHideSeconds}
          title={seconds && !canHideSeconds ? 'Some times have seconds, so they stay visible' : seconds ? 'Hide seconds' : 'Show seconds'}
        >
          <ClockIcon /> Seconds
        </button>
        <button type="button" className="icon" onClick={clearAll} title="Clear all rows"><ClearIcon /></button>
      </div>

      <div className="grid-scroll">
        <table className="sheet-grid">
          <thead>
            <tr><th className="rownum">#</th><th>Time</th><th>Reading (°C)</th><th className="act" /></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="rownum">{i + 1}</td>
                <td className={timeOk(r) ? '' : 'bad-cell'}>
                  <input
                    ref={(el) => { cells.current[`${i}-0`] = el; }}
                    value={r.time}
                    placeholder={seconds ? 'hh:mm:ss' : 'hh:mm'}
                    onChange={(e) => setCell(i, 'time', e.target.value)}
                    onBlur={() => tidyTime(i)}
                    onKeyDown={(e) => onKeyDown(e, i, 0)}
                    onPaste={(e) => onPaste(e, i, 0)}
                    inputMode="numeric"
                  />
                </td>
                <td className={valueOk(r) ? '' : 'bad-cell'}>
                  <input
                    ref={(el) => { cells.current[`${i}-1`] = el; }}
                    value={r.value}
                    onChange={(e) => setCell(i, 'value', e.target.value)}
                    onKeyDown={(e) => onKeyDown(e, i, 1)}
                    onPaste={(e) => onPaste(e, i, 1)}
                    inputMode="decimal"
                  />
                </td>
                <td className="act">
                  <button type="button" className="icon row-delete" onClick={() => removeRow(i)} title="Delete row"><TrashIcon /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid-footer">
        <button type="button" className="icon" onClick={addRow} title={`Add row (+${intervalSeconds / 60} min)`}><PlusIcon /></button>
        <span className="muted small">
          {filled.length} reading{filled.length === 1 ? '' : 's'}
          {firstTime && lastTime ? ` · ${show(firstTime, seconds)} → ${show(lastTime, seconds)}` : ''}
          {' '}· Enter adds a row, paste from Excel works
        </span>
        <span className="spacer" />
        <button type="button" className="primary" disabled={!date || !allOk || busy} onClick={save}>
          {busy ? 'Saving…' : hasData ? 'Replace data' : 'Save readings'}
        </button>
      </div>
    </div>
  );
}
