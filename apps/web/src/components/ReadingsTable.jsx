import { formatDateTime } from '../format.js';

/** All readings of a set point; rows inside the recording window are shaded. */
export default function ReadingsTable({ readings, window }) {
  const inWindow = (ts) => window && ts && ts >= window.start && ts <= window.end;

  return (
    <div className="readings-scroll">
      <table className="readings">
        <thead>
          <tr><th>Row</th><th>Time</th><th>Reading (°C)</th><th>Note in file</th></tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <tr key={`${r.sourceRow}-${r.channel}`} className={inWindow(r.timestamp) ? 'in-window' : ''}>
              <td className="muted">{r.sourceRow}</td>
              <td>{r.timestamp ? formatDateTime(r.timestamp) : <span className="bad">unreadable</span>}</td>
              <td>{r.value ?? <span className="bad">{r.rawText || 'empty'}</span>}</td>
              <td>{r.marker ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
