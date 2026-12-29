/** An error with an HTTP status, shown to the user as { error: message }. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (message) => new HttpError(400, message);
export const notFound = (message) => new HttpError(404, message);
export const forbidden = (message) => new HttpError(403, message);

/** Express error handler: known errors become JSON; unknown ones are logged. */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: `Upload failed: ${err.message}` });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' });
  }
  console.error(err);
  // The database connection dropped or timed out (Neon waking up, network hiccup): 503 tells the
  // page it may simply try again, which it does once by itself for page loads.
  if (isDatabaseHiccup(err)) {
    return res.status(503).json({ error: 'The database did not answer in time. Please try again.' });
  }
  return res.status(500).json({ error: 'Unexpected server error. See the server log.' });
}

const HICCUP_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', '57P01', '57P03', '08000', '08003', '08006']);
function isDatabaseHiccup(err) {
  if (HICCUP_CODES.has(err?.code)) return true;
  return /Connection terminated|timeout exceeded when trying to connect|Query read timeout|connection timeout/i.test(String(err?.message ?? ''));
}
