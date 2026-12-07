export { ENGINE_VERSION } from './version.js';
export { Dec, isNumericString, normaliseNumber, decimalPlacesOf, roundTo } from './decimal.js';
export { isLocalTimestamp, isLocalDate, toSeconds, addDays, formatDuration } from './time.js';
export { selectWindow, windowFromMarkers, windowFromStart } from './window.js';
export { findStableStart, moveStartToPass } from './stable-start.js';
export { summarise, sourceResolution } from './statistics.js';
export { deviationsFromSetpoint, largestDeviation, countOutsideTolerance } from './deviation.js';
export { checkReadings } from './quality.js';
export { calculatePoint } from './calculate-point.js';
