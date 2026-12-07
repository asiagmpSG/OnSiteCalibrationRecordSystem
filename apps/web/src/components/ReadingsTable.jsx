import { formatDateTime } from '../format.js';

/**
 * All readings of a set point. The recording window is shaded, its first and last readings
 * are marked START and END, and readings outside ± tolerance are shown in red
 * (display only: the server decides the results). Click a reading to start the window there.
 */
export default function ReadingsTable({ readings, window, setpoint, tolerance, stable, onPick }) {
  const inWindow = (ts) => window && ts && ts >= window.start && ts <= window.end;
  const outside = (value) => value !== null && Math.abs(Number(value) - Number(setpoint)) > Number(tolerance);

  return (
    <div className="readings-scroll">
      <table className="readings">
        <thead>
          <tr><th>Window</th><th>Time</th><th>Reading (°C)</th><th>Note</th></tr>
        </thead>
        <tbody>
          {readings.map((r) => {
            const canPick = Boolean(onPick && r.timestamp && r.value !== null);
            const classes = [inWindow(r.timestamp) ? 'in-window' : '', canPick ? 'pickable' : ''].join(' ');
            return (
              <tr
                key={`${r.sourceRow}-${r.channel}`}
                className={classes}
                onClick={canPick ? () => onPick(r.timestamp) : undefined}
                title={canPick ? 'Start the window here' : undefined}
              >
                <td className="mark">
                  {window?.start === r.timestamp && <span className="badge start">START</span>}
                  {window?.end === r.timestamp && <span className="badge end">END</span>}
                </td>
                <td>{r.timestamp ? formatDateTime(r.timestamp) : <span className="bad">unreadable</span>}</td>
                <td className={outside(r.value) && inWindow(r.timestamp) ? 'bad' : ''}>{r.value ?? <span className="bad">{r.rawText || 'empty'}</span>}</td>
                <td className="muted small">
                  {[r.timestamp === stable ? 'stable point' : '', r.marker ? `(${r.marker}) note` : ''].filter(Boolean).join(' · ')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
