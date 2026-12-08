import { formatDateTime } from '../format.js';

/**
 * All readings of a set point, read-only. The recording window is shaded and its first and
 * last readings are marked START and END; readings in the window outside ± tolerance are red
 * (display only: the server decides the results). The note column only appears when the
 * file itself has notes, e.g. AccuMac (start) / (end).
 */
export default function ReadingsTable({ readings, window, setpoint, tolerance }) {
  const inWindow = (ts) => window && ts && ts >= window.start && ts <= window.end;
  const outside = (value) => value !== null && Math.abs(Number(value) - Number(setpoint)) > Number(tolerance);
  const hasNotes = readings.some((r) => r.marker);

  return (
    <div className="readings-scroll">
      <table className="readings">
        <thead>
          <tr><th>Window</th><th>Time</th><th>Reading (°C)</th>{hasNotes && <th>Note in file</th>}</tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <tr key={`${r.sourceRow}-${r.channel}`} className={inWindow(r.timestamp) ? 'in-window' : ''}>
              <td className="mark">
                {window?.start === r.timestamp && <span className="badge start">START</span>}
                {window?.end === r.timestamp && <span className="badge end">END</span>}
              </td>
              <td>{r.timestamp ? formatDateTime(r.timestamp) : <span className="bad">unreadable</span>}</td>
              <td className={outside(r.value) && inWindow(r.timestamp) ? 'bad' : ''}>{r.value ?? <span className="bad">{r.rawText || 'empty'}</span>}</td>
              {hasNotes && <td className="muted small">{r.marker ? `(${r.marker})` : ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
