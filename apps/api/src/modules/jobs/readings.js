import { compareWithDisplay, compareDisplayAndReference, windowFromMarkers, windowFromStart, findMostStableWindow, calculatePoint } from '@agmp/calc-engine';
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
 * The start of a set point's recording window, chosen by the app (user decisions, 8 Dec 2026):
 * the most stable 3 (or 4) hours of all the readings, preferring windows where every reading is
 * within tolerance; the earliest of the about-equally stable windows (calc-engine
 * findMostStableWindow). The engineer's "(start)" note in a file is only used when no window fits.
 *
 * Returns { stable, note, start, source, movedFrom, issues }:
 *   stable     the most stable window's start (or null)
 *   note       the "(start)" note in the file (or null)
 *   start      the start used (or null when nothing fits)
 *   source     'stable' | 'marker' | null
 *   movedFrom  always null (kept for older screens)
 */
export function autoStart(job, profile, setPoint, loaded) {
  const found = findMostStableWindow(loaded.readings, {
    setpoint: setPoint.setpoint,
    tolerance: setPoint.tolerance,
    durationSeconds: recordingSeconds(job, profile),
    intervalSeconds: profile.recording.intervalSeconds,
  });
  const note = loaded.suggestedWindow?.start ?? null;
  const base = { stable: found.start, note, movedFrom: null, issues: [] };
  if (found.start) return { ...base, start: found.start, source: 'stable' };
  return note ? { ...base, start: note, source: 'marker' } : { ...base, start: null, source: null, issues: found.issues };
}

/**
 * Set a set point's window from the suggested start (used when data is added or replaced).
 * windowSource records where the start came from: 'stable' or 'marker' ('moved' / 'engineer' on older jobs).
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

/**
 * Results of one set point of a display-vs-reference test (water baths): the readings as typed,
 * deviation = difference between reference and display (no sign) per row, and pass only when every row is within ± tolerance.
 * Not stored: always worked out again from the typed readings.
 */
export function displayResults(profile, setPoint) {
  const base = { setPointId: setPoint.id, setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, unit: profile.unit, method: 'display' };
  if (setPoint.data?.kind !== 'pairs') return { ...base, ready: false, reason: 'No readings yet: enter the reference and display readings.' };
  const result = compareWithDisplay(setPoint.data.rows, setPoint.tolerance);
  if (!result.complete) return { ...base, ready: false, reason: 'Not all readings are entered yet.', ...result };
  return { ...base, ready: true, ...result };
}

/** The empty reading rows of a display-vs-reference set point (0, 5, 10, 15 minutes). */
export function emptyPairs(profile) {
  return profile.display.minutes.map((minute) => ({ minute, reference: '', display: '' }));
}

/**
 * One display (a) + thermocouple (b) pair per set point (furnaces). a − b keeps its sign;
 * Pass only when a and b are each within set point ± tolerance and a − b is within ± tolerance.
 */
export function singleResults(profile, setPoint) {
  const base = { setPointId: setPoint.id, setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, unit: profile.unit, method: 'single' };
  if (setPoint.data?.kind !== 'single') return { ...base, ready: false, reason: 'No readings yet: enter the display and thermocouple readings.' };
  const result = compareDisplayAndReference([{ setPoint: setPoint.setpoint, display: setPoint.data.display, reference: setPoint.data.reference }], setPoint.tolerance);
  const row = result.rows[0];
  if (!result.complete) return { ...base, ready: false, reason: 'Not all readings are entered yet.', row, issues: result.issues };
  return { ...base, ready: true, row, issues: result.issues };
}
