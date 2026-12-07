import { windowFromMarkers, windowFromStart, findStableStart, moveStartToPass, calculatePoint } from '@agmp/calc-engine';
import { getAdapter, dateFromFilename } from '../import/adapters/index.js';
import { badRequest } from '../../lib/errors.js';

/** Text encoding of each instrument's export, as seen in the real files. */
const ENCODING = { 'accumac-txt': 'latin1', 'testo440-csv': 'utf8' };

/**
 * Parse a data file with the adapter of its reference instrument.
 * Throws a 400 error if the file cannot be read at all.
 */
export function parseFile(reference, buffer, recordingDate) {
  const adapter = getAdapter(reference.importFormat);
  const text = buffer.toString(ENCODING[reference.importFormat] ?? 'utf8');
  try {
    return adapter.parse(text, { recordingDate, dateFormat: reference.dateFormat });
  } catch (err) {
    throw badRequest(`Could not read the file as ${adapter.label}: ${err.message}`);
  }
}

/**
 * Keep only the temperature channel used for this reference instrument.
 * One °C channel: use it. Several: the reference must say which.
 */
function pickChannel(parsed, reference) {
  const issues = [];
  let channel;
  if (reference.channel) {
    channel = parsed.channels.find((c) => c.label === reference.channel)?.label;
    if (!channel) {
      issues.push({ code: 'channel_not_found', severity: 'error', message: `Channel "${reference.channel}" set on the reference instrument is not in the file. Channels found: ${parsed.channels.map((c) => c.label).join(', ')}.` });
    }
  } else {
    const celsius = parsed.channels.filter((c) => c.unit === '°C');
    channel = celsius[0]?.label;
    if (celsius.length > 1) {
      issues.push({ code: 'channel_ambiguous', severity: 'warning', message: `The file has several °C channels (${celsius.map((c) => c.label).join(', ')}). Using "${channel}". Set the channel on the reference instrument to choose.` });
    }
    if (!channel) {
      issues.push({ code: 'no_celsius_channel', severity: 'error', message: 'No °C channel found in the file.' });
    }
  }
  return { channel: channel ?? null, readings: parsed.readings.filter((r) => r.channel === channel), issues };
}

/**
 * All readings of a set point's data (file or manual), for its temperature channel,
 * plus the import issues and a window suggested by the engineer's notes in the file.
 */
export async function loadSetPointReadings(store, job, setPoint, reference) {
  const { data } = setPoint;
  if (!data) return null;

  let parsed;
  if (data.kind === 'file') {
    const buffer = await store.readJobFile(job.id, data.storedName);
    parsed = parseFile(reference, buffer, data.recordingDate);
  } else {
    parsed = getAdapter('manual').parse(data.rows, { recordingDate: data.recordingDate, channel: 'manual' });
  }

  const picked = data.kind === 'file' ? pickChannel(parsed, reference) : { channel: 'manual', readings: parsed.readings, issues: [] };
  const markers = windowFromMarkers(picked.readings);
  const nameCheck = data.kind === 'file' && !getAdapter(reference.importFormat).needsRecordingDate
    ? checkDateAgainstFilename(data.originalName, picked.readings, reference)
    : [];

  return {
    format: parsed.format,
    instrument: parsed.instrument,
    channels: parsed.channels,
    channel: picked.channel,
    readings: picked.readings,
    suggestedWindow: markers.window,
    issues: [...parsed.issues, ...picked.issues, ...markers.issues, ...nameCheck],
  };
}

/**
 * Files that carry their own dates (testo) can be misread if the day/month order
 * setting is wrong: 04/10/2026 is either 10 Apr or 4 Oct, and both look valid.
 * When the file name starts with a date, it must match a date found in the file.
 */
function checkDateAgainstFilename(originalName, readings, reference) {
  const nameDate = dateFromFilename(originalName);
  if (!nameDate) return [];
  const fileDates = new Set(readings.filter((r) => r.timestamp).map((r) => r.timestamp.slice(0, 10)));
  if (fileDates.size === 0 || fileDates.has(nameDate)) return [];
  return [{
    code: 'date_differs_from_filename',
    severity: 'warning',
    message: `The file name says ${nameDate} but the dates read from the file are ${[...fileDates].sort().join(', ')}. Check the day/month order set on the reference instrument (now ${reference.dateFormat === 'DD-MM-YY' ? 'day first' : 'month first'}).`,
  }];
}

/** Recording duration of a job in seconds: its 3 h / 4 h choice, or the profile default. */
export function recordingSeconds(job, profile) {
  return job.recordingHours ? job.recordingHours * 3600 : profile.recording.durationSeconds;
}

/**
 * The window for a chosen start: the end is the reading closest to start + the job's duration.
 * Returns { window, issues } (window null if the recording is too short).
 */
export function windowForStart(job, profile, readings, start) {
  return windowFromStart(readings, start, recordingSeconds(job, profile), profile.recording.intervalSeconds);
}

/**
 * The start the application suggests for a set point's window (the default, user decision):
 * the point where the readings have stabilised (end of the warm-up). If a reading in that
 * 3/4-hour window is outside tolerance and starting a little later avoids it, the start moves
 * later (any 3/4-hour stretch of stable readings is acceptable). If a reading is outside
 * tolerance whatever the start, the stable point is kept and the result shows it.
 * The engineer's "(start)" note in the file is only used when no stable point is found;
 * otherwise it is offered as an option. The engineer can always choose another start.
 *
 * Returns { stable, note, start, source, movedFrom, issues }:
 *   stable     the stabilised point (or null)
 *   note       the "(start)" note in the file (or null)
 *   start      the suggested start (or null when nothing fits: the engineer chooses)
 *   source     'stable' | 'moved' | 'marker' | null
 *   movedFrom  the stable point, when source is 'moved'
 */
export function autoStart(job, profile, setPoint, loaded) {
  const durationSeconds = recordingSeconds(job, profile);
  const intervalSeconds = profile.recording.intervalSeconds;
  const found = findStableStart(loaded.readings, { durationSeconds, intervalSeconds });
  const note = loaded.suggestedWindow?.start ?? null;
  const base = { stable: found.start, note, movedFrom: null, issues: [] };

  if (!found.start) {
    return note
      ? { ...base, start: note, source: 'marker' }
      : { ...base, start: null, source: null, issues: found.issues };
  }
  const moved = moveStartToPass(loaded.readings, {
    from: found.start, setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, durationSeconds, intervalSeconds,
  });
  return moved.moved
    ? { ...base, start: moved.start, source: 'moved', movedFrom: found.start }
    : { ...base, start: found.start, source: 'stable' };
}

/**
 * Set a set point's window from the suggested start (used when data is added or replaced).
 * windowSource records where the start came from: 'marker', 'stable', 'moved' or 'engineer'.
 */
export function applyAutoWindow(job, profile, setPoint, loaded) {
  const auto = autoStart(job, profile, setPoint, loaded);
  const found = auto.start ? windowForStart(job, profile, loaded.readings, auto.start) : { window: null };
  setPoint.window = found.window;
  setPoint.windowSource = found.window ? auto.source : null;
}

/** Results of one set point. Not stored: always recalculated from the original data. */
export function setPointResults(profile, setPoint, loaded, durationSeconds = profile.recording.durationSeconds) {
  const base = { setPointId: setPoint.id, setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, unit: profile.unit };
  if (!loaded) return { ...base, ready: false, reason: 'No data yet: upload a file or enter readings.' };
  if (!setPoint.window) return { ...base, ready: false, reason: 'Choose where the recording window starts.', importIssues: loaded.issues };

  const result = calculatePoint(loaded.readings, {
    window: setPoint.window,
    setpoint: setPoint.setpoint,
    tolerance: setPoint.tolerance,
    decimals: profile.reportDecimals,
    expectedIntervalSeconds: profile.recording.intervalSeconds,
    requiredDurationSeconds: durationSeconds,
  });
  return { ...base, ready: true, importIssues: loaded.issues, ...result };
}
