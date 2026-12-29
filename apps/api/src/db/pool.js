import pg from 'pg';

// DATE columns come back as plain 'YYYY-MM-DD' text (not a JavaScript Date in the server's time zone).
pg.types.setTypeParser(1082, (value) => value);

/**
 * Connection pool for the Postgres database (a Neon branch of the calibration lab database).
 * The address comes from DATABASE_URL: in apps/api/.env on the laptop, in Render's settings when hosted.
 */
export function createPool(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Put it in apps/api/.env (see .env.example).');
  }
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,                        // a page asks for several things at once
    idleTimeoutMillis: 30_000,      // close unused connections before Neon or the network drops them silently
    connectionTimeoutMillis: 15_000, // can't connect (e.g. Neon waking up too slowly): give an error, don't hang
    query_timeout: 30_000,          // a connection that died mid-way gives an error instead of loading forever
    keepAlive: true,
  });
  // A dropped idle connection (Neon sleeps when unused) must not stop the server.
  pool.on('error', (err) => console.error('Database connection error:', err.message));
  return pool;
}
